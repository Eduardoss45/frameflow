import type { TraceEvent } from '@eduardoss45/frameflow-agent';
import { normalizeEvents } from './timeline.js';
import type {
  EdgeVisualState,
  NodeVisualState,
  ReplayFrame,
  ReplayStatus,
  ReplayTimeline,
} from './types.js';

const TERMINAL_STATUSES = new Set<TraceEvent['status']>(['SUCCESS', 'ERROR', 'TIMEOUT']);

function deriveNodeStatus(activeCount: number, lastStatus?: TraceEvent['status']): ReplayStatus {
  if (activeCount > 0) {
    return lastStatus === 'RETRY' ? 'retry' : 'active';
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
  const timeline: ReplayTimeline = 'events' in input ? input : normalizeEvents(input);

  const nodes = new Map<string, NodeVisualState>();
  const edges = new Map<string, EdgeVisualState>();
  const activeSpans = new Set<string>();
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
      edge = { id, source, target, inFlight: false, inFlightCount: 0 };
      edges.set(id, edge);
    }
    return edge;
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

    const edge = event.target ? ensureEdge(event.source, event.target) : undefined;
    if (edge) {
      edge.lastStatus = event.status;
      ensureNode(event.target!);
    }

    if (event.status === 'START') {
      if (!activeSpans.has(event.spanId)) {
        activeSpans.add(event.spanId);
        sourceNode.activeCount++;
        if (edge) {
          edge.inFlightCount++;
        }
      }
    } else if (TERMINAL_STATUSES.has(event.status)) {
      if (activeSpans.delete(event.spanId)) {
        sourceNode.activeCount = Math.max(0, sourceNode.activeCount - 1);
        if (edge) {
          edge.inFlightCount = Math.max(0, edge.inFlightCount - 1);
        }
      }
    }

    sourceNode.status = deriveNodeStatus(sourceNode.activeCount, sourceNode.lastStatus);
    if (edge) {
      edge.inFlight = edge.inFlightCount > 0;
    }
  }

  return {
    atNs: tNs,
    nodes,
    edges,
    activeSpans,
    ...(lastEvent !== undefined ? { lastEvent } : {}),
  };
}
