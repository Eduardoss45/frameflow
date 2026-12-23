import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  correlationId?: string;
  causationId?: string;
}

const storage = new AsyncLocalStorage<TraceContext>();

function generateId(bytes: number): string {
  return randomBytes(bytes).toString('hex');
}

export function getCurrentContext(): TraceContext | undefined {
  return storage.getStore();
}

export function runWithContext<T>(context: TraceContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function createChildContext(
  parent?: TraceContext,
  options?: { causationId?: string }
): TraceContext {
  const base = parent ?? getCurrentContext();

  if (!base) {
    const rootSpanId = generateId(8);
    return {
      traceId: generateId(16),
      spanId: rootSpanId,
      ...(options?.causationId !== undefined ? { causationId: options.causationId } : {}),
    };
  }

  return {
    traceId: base.traceId,
    spanId: generateId(8),
    parentSpanId: base.spanId,
    ...(base.correlationId !== undefined ? { correlationId: base.correlationId } : {}),
    ...(options?.causationId !== undefined ? { causationId: options.causationId } : {}),
  };
}
