import type { TraceEvent } from '@eduardoss45/frameflow-agent';
import { normalizeEvents } from './timeline.js';
import type {
  EdgeVisualState,
  NodeVisualState,
  ReplayFrame,
  ReplayStatus,
  ReplayTimeline,
} from './types.js';

interface SpanOrigin {
  source: string;
  target?: string;
}

const TERMINAL_STATUSES = new Set<TraceEvent['status']>(['SUCCESS', 'ERROR', 'TIMEOUT']);

function isTraceEventArray(
  input: ReplayTimeline | readonly TraceEvent[]
): input is readonly TraceEvent[] {
  return Array.isArray(input);
}

function deriveNodeStatus(
  activeCount: number,
  hasActiveRetry: boolean,
  lastStatus?: TraceEvent['status']
): ReplayStatus {
  if (activeCount > 0) {
    return hasActiveRetry ? 'retry' : 'active';
  }

  switch (lastStatus) {
    case 'ERROR':
      return 'error';
    case 'TIMEOUT':
      return 'timeout';
    case 'SUCCESS':
      return 'done';
    case 'RETRY':
      return 'retry';
    default:
      return 'idle';
  }
}

export function computeStateAt(
  input: ReplayTimeline | readonly TraceEvent[],
  tNs: bigint
): ReplayFrame {
  const timeline: ReplayTimeline = isTraceEventArray(input) ? normalizeEvents(input) : input;

  const nodes = new Map<string, NodeVisualState>();
  const edges = new Map<string, EdgeVisualState>();
  const spanOrigins = new Map<string, SpanOrigin>();
  const activeRetriesByNode = new Map<string, Set<string>>();
  let lastEvent: TraceEvent | undefined;

  const ensureNode = (id: string, kind?: TraceEvent['kind']): NodeVisualState => {
    let node = nodes.get(id);
    if (!node) {
      node = {
        id,
        status: 'idle',
        activeCount: 0,
        totalEvents: 0,
        ...(kind !== undefined ? { kind } : {}),
      };
      nodes.set(id, node);
    } else if (kind !== undefined && node.kind === undefined) {
      node.kind = kind;
    }
    return node;
  };

  const ensureEdge = (source: string, target: string): EdgeVisualState => {
    const id = `${source}->${target}`;
    let edge = edges.get(id);
    if (!edge) {
      edge = {
        id,
        source,
        target,
        inFlight: false,
        inFlightCount: 0,
      };
      edges.set(id, edge);
    }
    return edge;
  };

  const refreshNodeStatus = (nodeId: string): void => {
    const node = nodes.get(nodeId);
    if (!node) return;
    const hasRetry = (activeRetriesByNode.get(nodeId)?.size ?? 0) > 0;
    node.status = deriveNodeStatus(node.activeCount, hasRetry, node.lastStatus);
  };

  for (const item of timeline.events) {
    if (item.tsNs > tNs) {
      break;
    }

    const event = item.raw;
    lastEvent = event;

    const sourceNode = ensureNode(event.source, event.kind);
    sourceNode.totalEvents++;
    sourceNode.lastStatus = event.status;

    if (event.target !== undefined) {
      const edge = ensureEdge(event.source, event.target);
      edge.lastStatus = event.status;
      ensureNode(event.target);
    }

    if (event.status === 'START') {
      if (!spanOrigins.has(event.spanId)) {
        spanOrigins.set(event.spanId, {
          source: event.source,
          ...(event.target !== undefined ? { target: event.target } : {}),
        });

        sourceNode.activeCount++;

        if (event.target !== undefined) {
          const edge = ensureEdge(event.source, event.target);
          edge.inFlightCount++;
          edge.inFlight = edge.inFlightCount > 0;
        }
      }
      refreshNodeStatus(event.source);
    } else if (event.status === 'RETRY') {
      let retries = activeRetriesByNode.get(event.source);
      if (!retries) {
        retries = new Set<string>();
        activeRetriesByNode.set(event.source, retries);
      }
      retries.add(event.spanId);
      refreshNodeStatus(event.source);
    } else if (TERMINAL_STATUSES.has(event.status)) {
      const origin = spanOrigins.get(event.spanId);
      if (origin) {
        spanOrigins.delete(event.spanId);

        const originNode = ensureNode(origin.source);
        originNode.activeCount = Math.max(0, originNode.activeCount - 1);
        activeRetriesByNode.get(origin.source)?.delete(event.spanId);
        refreshNodeStatus(origin.source);

        if (origin.target !== undefined) {
          const originEdge = ensureEdge(origin.source, origin.target);
          originEdge.inFlightCount = Math.max(0, originEdge.inFlightCount - 1);
          originEdge.inFlight = originEdge.inFlightCount > 0;
        }
      }

      activeRetriesByNode.get(event.source)?.delete(event.spanId);
      refreshNodeStatus(event.source);
    } else {
      refreshNodeStatus(event.source);
    }
  }

  return {
    atNs: tNs,
    nodes,
    edges,
    activeSpans: new Set(spanOrigins.keys()),
    ...(lastEvent !== undefined ? { lastEvent } : {}),
  };
}
