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

export interface FrameflowConfig extends AgentConfig {
  maxBatchSize: number;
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
  private seq = 0;
  private isShutdown = false;

  constructor(config: FrameflowConfig) {
    this.producerId = config.producerId;
    this.buffer = new RingBuffer<TraceEvent>(config.bufferCapacity, config.dropPolicy);
    this.transport = new NdjsonTransport<TraceEvent>({
      buffer: this.buffer,
      outputPath: config.outputPath,
      flushIntervalMs: config.flushIntervalMs,
      maxBatchSize: config.maxBatchSize,
    });
  }

  public emitEvent(input: TraceEventInput): void {
    if (this.isShutdown) return;

    const activeContext = input.context ?? getCurrentContext() ?? createChildContext();
    const parentSpanId = input.parentSpanId ?? activeContext.parentSpanId;
    const correlationId = input.correlationId ?? activeContext.correlationId;
    const causationId = input.causationId ?? activeContext.causationId;

    const event: TraceEvent = {
      producerId: this.producerId,
      seq: ++this.seq,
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
        const meta: Record<string, unknown> =
          error instanceof Error
            ? { errorName: error.name, errorMessage: error.message }
            : { errorMessage: String(error) };

        this.emitEvent({
          source: name,
          status: 'ERROR',
          durationMs: calcDurationMs(),
          context: childContext,
          meta,
        });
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
