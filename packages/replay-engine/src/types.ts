import type { NodeKind, TraceEvent } from '@eduardoss45/frameflow-agent';

export type ReplayStatus = 'idle' | 'active' | 'retry' | 'error' | 'timeout' | 'done';

export interface NodeVisualState {
  id: string;
  kind?: NodeKind;
  status: ReplayStatus;
  activeCount: number;
  totalEvents: number;
  lastStatus?: TraceEvent['status'];
}

export interface EdgeVisualState {
  id: string;
  source: string;
  target: string;
  inFlight: boolean;
  inFlightCount: number;
  lastStatus?: TraceEvent['status'];
}

export interface NormalizedEvent {
  raw: TraceEvent;
  tsNs: bigint;
}

export interface ReplayTimeline {
  events: readonly NormalizedEvent[];
  minNs: bigint;
  maxNs: bigint;
}

export interface ReplayFrame {
  atNs: bigint;
  nodes: ReadonlyMap<string, NodeVisualState>;
  edges: ReadonlyMap<string, EdgeVisualState>;
  activeSpans: ReadonlySet<string>;
  lastEvent?: TraceEvent;
}
