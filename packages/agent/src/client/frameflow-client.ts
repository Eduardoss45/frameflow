import { randomUUID } from 'node:crypto';
import { RingBuffer } from '../buffer/ring-buffer.js';
import {
  extractTraceHeaders,
  injectTraceHeaders,
  type ExtractedContext,
  type HeaderCarrier,
} from '../context/propagation.js';
import {
  createChildContext,
  getCurrentContext,
  runWithContext,
  type TraceContext,
} from '../context/trace-context.js';
import type { AgentConfig, DropPolicy } from '../contracts/config.js';
import { UnsupportedDropPolicyError } from '../contracts/errors.js';
import type { TraceEvent } from '../contracts/event.js';
import { NdjsonTransport } from '../transport/ndjson-sink.js';
import {
  NoopFrameflowClient,
  type FrameflowClient,
  type TraceEventInput,
} from './noop-client.js';

export const DEFAULT_MAX_ERROR_MESSAGE_LENGTH = 512;
const TRUNCATION_SUFFIX = '... [truncated]';

export type ErrorSanitizer = (error: unknown) => string | undefined;

export interface FrameflowConfig extends AgentConfig {
  maxBatchSize: number;
  captureErrorMessage?: boolean | undefined;
  maxErrorMessageLength?: number | undefined;
  sanitizeError?: ErrorSanitizer | undefined;
}

function normalizeMaxErrorMessageLength(value: number | undefined): number {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }
  return DEFAULT_MAX_ERROR_MESSAGE_LENGTH;
}

function truncateString(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  if (maxLength <= TRUNCATION_SUFFIX.length) {
    return value.slice(0, maxLength);
  }
  return value.slice(0, maxLength - TRUNCATION_SUFFIX.length) + TRUNCATION_SUFFIX;
}

function safeReadErrorMessage(error: unknown): string | undefined {
  try {
    if (error instanceof Error) {
      return typeof error.message === 'string' ? error.message : String(error.message);
    }
    return String(error);
  } catch {
    return '[Unserializable error]';
  }
}

function safeReadErrorName(error: unknown): string | undefined {
  try {
    if (error instanceof Error && typeof error.name === 'string') {
      return error.name;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  );
}

export function resolveConfigFromEnv(env: NodeJS.ProcessEnv = process.env): FrameflowConfig {
  const enabled = env.FRAMEFLOW_ENABLED === 'true' || env.FRAMEFLOW_ENABLED === '1';
  const outputPath = env.FRAMEFLOW_OUT ?? './frameflow-traces.jsonl';

  const parsedFlush = Number(env.FRAMEFLOW_FLUSH_MS);
  const flushIntervalMs = Number.isFinite(parsedFlush) && parsedFlush > 0 ? parsedFlush : 1000;

  const parsedCapacity = Number(env.FRAMEFLOW_BUFFER_CAPACITY);
  const bufferCapacity =
    Number.isInteger(parsedCapacity) && parsedCapacity > 0 ? parsedCapacity : 1024;

  const rawDropPolicy = env.FRAMEFLOW_DROP_POLICY;
  let dropPolicy: DropPolicy = 'drop-oldest';
  if (rawDropPolicy !== undefined) {
    if (rawDropPolicy !== 'drop-oldest' && rawDropPolicy !== 'drop-newest') {
      throw new UnsupportedDropPolicyError(rawDropPolicy);
    }
    dropPolicy = rawDropPolicy;
  }

  const parsedBatch = Number(env.FRAMEFLOW_BATCH_SIZE);
  const maxBatchSize = Number.isInteger(parsedBatch) && parsedBatch > 0 ? parsedBatch : 100;

  return {
    enabled,
    outputPath,
    flushIntervalMs,
    bufferCapacity,
    dropPolicy,
    maxBatchSize,
    producerId: env.FRAMEFLOW_PRODUCER_ID ?? randomUUID(),
  };
}

export class ActiveFrameflowClient implements FrameflowClient {
  private readonly buffer: RingBuffer<TraceEvent>;
  private readonly transport: NdjsonTransport<TraceEvent>;
  private readonly producerId: string;
  private readonly captureErrorMessage: boolean;
  private readonly maxErrorMessageLength: number;
  private readonly sanitizeError: ErrorSanitizer | undefined;
  private seq = 0;
  private isShutdown = false;

  constructor(config: FrameflowConfig) {
    this.producerId = config.producerId;
    this.captureErrorMessage = config.captureErrorMessage ?? true;
    this.maxErrorMessageLength = normalizeMaxErrorMessageLength(config.maxErrorMessageLength);
    this.sanitizeError = config.sanitizeError;
    this.buffer = new RingBuffer<TraceEvent>(config.bufferCapacity, config.dropPolicy);
    this.transport = new NdjsonTransport<TraceEvent>({
      buffer: this.buffer,
      outputPath: config.outputPath,
      flushIntervalMs: config.flushIntervalMs,
      maxBatchSize: config.maxBatchSize,
    });
  }

  public emitEvent(input: TraceEventInput): void {
    try {
      if (this.isShutdown) return;

      const activeContext = input.context ?? getCurrentContext() ?? createChildContext();
      const parentSpanId = input.parentSpanId ?? activeContext.parentSpanId;
      const correlationId = input.correlationId ?? activeContext.correlationId;
      const causationId = input.causationId ?? activeContext.causationId;
      const nextSeq = this.seq + 1;

      const event: TraceEvent = {
        producerId: this.producerId,
        seq: nextSeq,
        timestampNs: process.hrtime.bigint().toString(),
        wallTimeMs: Date.now(),
        traceId: activeContext.traceId,
        spanId: activeContext.spanId,
        source: input.source,
        status: input.status,
        ...(input.target !== undefined ? { target: input.target } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
        ...(input.meta !== undefined ? { meta: input.meta } : {}),
        ...(parentSpanId !== undefined ? { parentSpanId } : {}),
        ...(correlationId !== undefined ? { correlationId } : {}),
        ...(causationId !== undefined ? { causationId } : {}),
      };

      this.buffer.push(event);
      this.seq = nextSeq;
    } catch {
      // Fail-safe: internal telemetry failures must never disrupt the host application.
    }
  }

  private buildErrorMeta(error: unknown): Record<string, unknown> | undefined {
    const meta: Record<string, unknown> = {};
    const errorName = safeReadErrorName(error);

    if (errorName !== undefined) {
      meta.errorName = truncateString(errorName, this.maxErrorMessageLength);
    }

    if (this.captureErrorMessage) {
      let rawMessage: string | undefined;

      if (this.sanitizeError !== undefined) {
        try {
          const sanitized = this.sanitizeError(error);
          if (typeof sanitized === 'string') {
            rawMessage = sanitized;
          }
        } catch {
          // Fail-safe: do not fall back to raw message if custom sanitizer fails.
          rawMessage = undefined;
        }
      } else {
        rawMessage = safeReadErrorMessage(error);
      }

      if (rawMessage !== undefined) {
        meta.errorMessage = truncateString(rawMessage, this.maxErrorMessageLength);
      }
    }

    return Object.keys(meta).length > 0 ? meta : undefined;
  }

  public trace<T>(name: string, fn: (ctx: TraceContext | undefined) => T): T {
    const childContext = createChildContext();

    return runWithContext(childContext, () => {
      const startNs = process.hrtime.bigint();
      const calcDurationMs = (): number => Number(process.hrtime.bigint() - startNs) / 1_000_000;

      const emitSuccess = (): void => {
        this.emitEvent({
          source: name,
          status: 'SUCCESS',
          durationMs: calcDurationMs(),
          context: childContext,
        });
      };

      const emitError = (error: unknown): void => {
        try {
          const meta = this.buildErrorMeta(error);

          this.emitEvent({
            source: name,
            status: 'ERROR',
            durationMs: calcDurationMs(),
            context: childContext,
            ...(meta !== undefined ? { meta } : {}),
          });
        } catch {
          // Fail-safe: never mask the original error thrown by the traced callback.
        }
      };

      try {
        const result = fn(childContext);

        if (isPromiseLike(result)) {
          return result.then(
            (value) => {
              emitSuccess();
              return value;
            },
            (error: unknown) => {
              emitError(error);
              throw error;
            }
          ) as T;
        }

        emitSuccess();
        return result;
      } catch (error: unknown) {
        emitError(error);
        throw error;
      }
    });
  }

  public async flush(): Promise<void> {
    await this.transport.flush();
  }

  public async shutdown(): Promise<void> {
    if (this.isShutdown) return;
    this.isShutdown = true;
    await this.transport.close();
  }

  public inject(carrier: HeaderCarrier = {}, context?: TraceContext): HeaderCarrier {
    return injectTraceHeaders(carrier, context);
  }

  public extract(headers?: HeaderCarrier | null): ExtractedContext {
    return extractTraceHeaders(headers);
  }
}

export function createFrameflowClient(overrides?: Partial<FrameflowConfig>): FrameflowClient {
  const envConfig = resolveConfigFromEnv();
  const config: FrameflowConfig = { ...envConfig, ...overrides };

  if (!config.enabled) {
    return new NoopFrameflowClient();
  }

  return new ActiveFrameflowClient(config);
}
