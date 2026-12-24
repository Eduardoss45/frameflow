import type { NodeKind, TraceEvent } from '@eduardoss45/frameflow-agent';
import type { NodeVisualState } from '@eduardoss45/frameflow-replay-engine';

export interface TopologyNode {
  id: string;
  label: string;
  kind?: NodeKind;
  x: number;
  y: number;
}

export interface TopologyConfig {
  version: number;
  nodes: TopologyNode[];
}

export interface PositionedNode {
  id: string;
  label: string;
  kind?: NodeKind;
  x: number;
  y: number;
  isGhost: boolean;
  visual?: NodeVisualState;
}

export interface ParsedJsonlResult {
  events: TraceEvent[];
  errors: string[];
  lineCount: number;
}

export interface ParsedTopologyResult {
  topology: TopologyConfig | null;
  error: string | null;
}

export type Selection =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string }
  | null;
