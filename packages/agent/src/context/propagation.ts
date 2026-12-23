import { getCurrentContext, type TraceContext } from './trace-context.js';

export const TRACE_ID_HEADER = 'x-trace-id';
export const SPAN_ID_HEADER = 'x-span-id';
export const CORRELATION_ID_HEADER = 'x-correlation-id';
export const TRACEPARENT_HEADER = 'traceparent';

export type HeaderValue = string | string[] | undefined;
export type HeaderCarrier = Record<string, HeaderValue>;

export interface ExtractedContext {
  traceId?: string;
  spanId?: string;
  correlationId?: string;
}

function normalizeHeaders(headers: HeaderCarrier): Record<string, string> {
  const normalized: Record<string, string> = {};

  for (const [key, value] of Object.entries(headers)) {
    const raw = Array.isArray(value) ? value[0] : value;
    if (typeof raw === 'string' && raw.trim().length > 0) {
      normalized[key.toLowerCase()] = raw.trim();
    }
  }

  return normalized;
}

function parseTraceparent(header: string):
  | {
      traceId: string;
      spanId: string;
    }
  | undefined {
  const match = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/i.exec(header);

  if (!match?.[1] || !match?.[2]) {
    return undefined;
  }

  const traceId = match[1].toLowerCase();
  const spanId = match[2].toLowerCase();

  if (/^0+$/.test(traceId) || /^0+$/.test(spanId)) {
    return undefined;
  }

  return { traceId, spanId };
}

export function extractTraceHeaders(headers?: HeaderCarrier | null): ExtractedContext {
  if (!headers || typeof headers !== 'object') {
    return {};
  }

  const normalized = normalizeHeaders(headers);
  const result: ExtractedContext = {};

  const traceparent = normalized[TRACEPARENT_HEADER];
  const parsedW3C = traceparent ? parseTraceparent(traceparent) : undefined;

  const traceId = parsedW3C?.traceId ?? normalized[TRACE_ID_HEADER];
  const spanId = parsedW3C?.spanId ?? normalized[SPAN_ID_HEADER];
  const correlationId = normalized[CORRELATION_ID_HEADER];

  if (traceId !== undefined) result.traceId = traceId;
  if (spanId !== undefined) result.spanId = spanId;
  if (correlationId !== undefined) result.correlationId = correlationId;

  return result;
}

function isValidW3CIds(traceId: string, spanId: string): boolean {
  const validTrace = /^[0-9a-f]{32}$/i.test(traceId) && !/^0+$/.test(traceId);
  const validSpan = /^[0-9a-f]{16}$/i.test(spanId) && !/^0+$/.test(spanId);
  return validTrace && validSpan;
}

export function injectTraceHeaders(
  carrier: HeaderCarrier = {},
  context?: TraceContext
): HeaderCarrier {
  const active = context ?? getCurrentContext();
  if (!active) {
    return Object.isFrozen(carrier) ? { ...carrier } : carrier;
  }

  const target: HeaderCarrier = Object.isFrozen(carrier) ? { ...carrier } : carrier;

  target[TRACE_ID_HEADER] = active.traceId;
  target[SPAN_ID_HEADER] = active.spanId;
  
  if (isValidW3CIds(active.traceId, active.spanId)) {
    target[TRACEPARENT_HEADER] =
      `00-${active.traceId.toLowerCase()}-${active.spanId.toLowerCase()}-01`;
  }

  if (active.correlationId !== undefined) {
    target[CORRELATION_ID_HEADER] = active.correlationId;
  }

  return target;
}
