import {
  extractTraceHeaders,
  injectTraceHeaders,
  type ExtractedContext,
  type HeaderCarrier,
} from '../context/propagation.js';
import type { TraceContext } from '../context/trace-context.js';
import type { EventStatus, NodeKind } from '../contracts/event.js';

export interface TraceEventInput {
  source: string;
  status: EventStatus;
  target?: string;
  kind?: NodeKind;
  durationMs?: number;
  meta?: Record<string, unknown>;
  context?: TraceContext;
  parentSpanId?: string;
  correlationId?: string;
  causationId?: string;
}

export interface FrameflowClient {
  emitEvent(input: TraceEventInput): void;
  trace<T>(name: string, fn: (ctx: TraceContext | undefined) => T): T;
  flush(): Promise<void>;
  shutdown(): Promise<void>;
  inject(carrier?: HeaderCarrier, context?: TraceContext): HeaderCarrier;
  extract(headers?: HeaderCarrier | null): ExtractedContext;
}

export class NoopFrameflowClient implements FrameflowClient {
  public emitEvent(_input: TraceEventInput): void {}

  public trace<T>(_name: string, fn: (ctx: TraceContext | undefined) => T): T {
    return fn(undefined);
  }

  public async flush(): Promise<void> {}

  public async shutdown(): Promise<void> {}

  public inject(carrier: HeaderCarrier = {}, context?: TraceContext): HeaderCarrier {
    return injectTraceHeaders(carrier, context);
  }

  public extract(headers?: HeaderCarrier | null): ExtractedContext {
    return extractTraceHeaders(headers);
  }
}
