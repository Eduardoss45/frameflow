export type { AgentConfig, DropPolicy } from './contracts/config.js';
export { InvalidBufferCapacityError, UnsupportedDropPolicyError } from './contracts/errors.js';
export type { EventStatus, NodeKind, TraceContextHeaders, TraceEvent } from './contracts/event.js';
export { RingBuffer } from './buffer/ring-buffer.js';
export { getCurrentContext, runWithContext, createChildContext } from './context/trace-context.js';
export type { TraceContext } from './context/trace-context.js';
export {
  TRACE_ID_HEADER,
  SPAN_ID_HEADER,
  CORRELATION_ID_HEADER,
  TRACEPARENT_HEADER,
  extractTraceHeaders,
  injectTraceHeaders,
} from './context/propagation.js';
export type { ExtractedContext, HeaderCarrier, HeaderValue } from './context/propagation.js';
export { NdjsonTransport } from './transport/ndjson-sink.js';
export type { NdjsonTransportOptions } from './transport/ndjson-sink.js';
export type { EventTransport, TransportStats } from './transport/transport.js';
export { NoopFrameflowClient } from './client/noop-client.js';
export type { FrameflowClient, TraceEventInput } from './client/noop-client.js';
export {
  ActiveFrameflowClient,
  DEFAULT_MAX_ERROR_MESSAGE_LENGTH,
  createFrameflowClient,
  resolveConfigFromEnv,
} from './client/frameflow-client.js';
export type { ErrorSanitizer, FrameflowConfig } from './client/frameflow-client.js';
