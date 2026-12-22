export type EventStatus = 'START' | 'SUCCESS' | 'RETRY' | 'ERROR' | 'TIMEOUT';
export type NodeKind =
  | 'service'
  | 'gateway'
  | 'queue'
  | 'topic'
  | 'db'
  | 'cache'
  | 'lock'
  | 'dlq'
  | 'store';

export type TraceContextHeaders = {
  traceparent?: string;
  'x-trace-id': string;
  'x-span-id': string;
  'x-correlation-id'?: string;
};

export type TraceEvent = {
  producerId: string;
  seq: number;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  causationId?: string;
  correlationId?: string;
  source: string;
  target?: string;
  kind?: NodeKind;
  status: EventStatus;
  wallTimeMs: number;
  timestampNs: string;
  durationMs?: number;
  meta?: Record<string, unknown>;
};
