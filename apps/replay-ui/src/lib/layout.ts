import type { NodeVisualState } from '@eduardoss45/frameflow-replay-engine';
import type { PositionedNode, TopologyConfig } from '../types.js';

export const NODE_WIDTH = 176;
export const NODE_HEIGHT = 76;

const GHOST_COL_GAP = 228;
const GHOST_ROW_GAP = 122;
const GHOST_COLS = 4;
const DEFAULT_ORIGIN_X = 60;
const DEFAULT_ORIGIN_Y = 80;
const VIEWBOX_PADDING_X = 88;
const VIEWBOX_PADDING_Y = 76;

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GraphLayout {
  nodes: PositionedNode[];
  nodesById: ReadonlyMap<string, PositionedNode>;
  viewBox: ViewBox;
  ghostCount: number;
}

/**
 * Combines optional topology nodes with any runtime nodes found in ReplayFrame
 * (or timeline universe) and places unknown nodes deterministically as ghost nodes.
 */
export function computeGraphLayout(
  topology: TopologyConfig | null,
  stableNodeIds: readonly string[],
  frameNodes: ReadonlyMap<string, NodeVisualState>
): GraphLayout {
  const nodes: PositionedNode[] = [];
  const nodesById = new Map<string, PositionedNode>();
  const topologyIds = new Set<string>();

  let minTopoX = Number.POSITIVE_INFINITY;
  let maxTopoY = Number.NEGATIVE_INFINITY;

  if (topology) {
    for (const topoNode of topology.nodes) {
      topologyIds.add(topoNode.id);
      if (topoNode.x < minTopoX) minTopoX = topoNode.x;
      if (topoNode.y > maxTopoY) maxTopoY = topoNode.y;

      const visual = frameNodes.get(topoNode.id);
      const resolvedKind = topoNode.kind ?? visual?.kind;
      const positioned: PositionedNode = {
        id: topoNode.id,
        label: topoNode.label,
        x: topoNode.x,
        y: topoNode.y,
        isGhost: false,
        ...(resolvedKind !== undefined ? { kind: resolvedKind } : {}),
        ...(visual !== undefined ? { visual } : {}),
      };
      nodes.push(positioned);
      nodesById.set(positioned.id, positioned);
    }
  }

  // Deterministic ghost ID ordering: union of stable timeline IDs and current frame IDs
  const ghostIdSet = new Set<string>();
  for (const id of stableNodeIds) {
    if (!topologyIds.has(id)) ghostIdSet.add(id);
  }
  for (const id of frameNodes.keys()) {
    if (!topologyIds.has(id)) ghostIdSet.add(id);
  }

  const ghostIds = Array.from(ghostIdSet).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const startX = Number.isFinite(minTopoX) ? minTopoX : DEFAULT_ORIGIN_X;
  const startY = Number.isFinite(maxTopoY) ? maxTopoY + GHOST_ROW_GAP + 28 : DEFAULT_ORIGIN_Y;

  ghostIds.forEach((id, index) => {
    const col = index % GHOST_COLS;
    const row = Math.floor(index / GHOST_COLS);
    const visual = frameNodes.get(id);
    const positioned: PositionedNode = {
      id,
      label: id,
      x: startX + col * GHOST_COL_GAP,
      y: startY + row * GHOST_ROW_GAP,
      isGhost: true,
      ...(visual?.kind !== undefined ? { kind: visual.kind } : {}),
      ...(visual !== undefined ? { visual } : {}),
    };
    nodes.push(positioned);
    nodesById.set(id, positioned);
  });

  if (nodes.length === 0) {
    return {
      nodes: [],
      nodesById,
      viewBox: { x: 0, y: 0, width: 840, height: 420 },
      ghostCount: 0,
    };
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const node of nodes) {
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x + NODE_WIDTH > maxX) maxX = node.x + NODE_WIDTH;
    if (node.y + NODE_HEIGHT > maxY) maxY = node.y + NODE_HEIGHT;
  }

  const width = Math.max(640, maxX - minX + VIEWBOX_PADDING_X * 2);
  const height = Math.max(340, maxY - minY + VIEWBOX_PADDING_Y * 2);

  return {
    nodes,
    nodesById,
    viewBox: {
      x: minX - VIEWBOX_PADDING_X,
      y: minY - VIEWBOX_PADDING_Y,
      width,
      height,
    },
    ghostCount: ghostIds.length,
  };
}

export interface EdgeGeometry {
  d: string;
  labelX: number;
  labelY: number;
}

/**
 * Computes an SVG path connecting source and target nodes, curving reciprocal edges
 * and drawing a clean top arc for self-loops.
 */
export function computeEdgeGeometry(
  source: PositionedNode,
  target: PositionedNode,
  hasReciprocal: boolean
): EdgeGeometry {
  const sx = source.x + NODE_WIDTH / 2;
  const sy = source.y + NODE_HEIGHT / 2;
  const tx = target.x + NODE_WIDTH / 2;
  const ty = target.y + NODE_HEIGHT / 2;

  if (source.id === target.id) {
    const startX = source.x + NODE_WIDTH * 0.35;
    const endX = source.x + NODE_WIDTH * 0.65;
    const topY = source.y - 2;
    const loopY = source.y - 52;
    return {
      d: `M ${startX} ${topY} C ${startX - 24} ${loopY}, ${endX + 24} ${loopY}, ${endX} ${topY - 4}`,
      labelX: source.x + NODE_WIDTH / 2,
      labelY: loopY + 10,
    };
  }

  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;

  // Clip edge endpoints cleanly onto node borders
  const startClip = clipToNodeRect(dx, dy, NODE_WIDTH / 2, NODE_HEIGHT / 2);
  const endClip = clipToNodeRect(-dx, -dy, NODE_WIDTH / 2 + 5, NODE_HEIGHT / 2 + 5);

  const x1 = sx + startClip.x;
  const y1 = sy + startClip.y;
  const x2 = tx + endClip.x;
  const y2 = ty + endClip.y;

  const curveOffset = hasReciprocal ? 28 : 0;
  const cx = (x1 + x2) / 2 + nx * curveOffset;
  const cy = (y1 + y2) / 2 + ny * curveOffset;

  // Quadratic midpoint at t=0.5
  const labelX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const labelY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;

  if (curveOffset === 0) {
    return {
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      labelX,
      labelY,
    };
  }

  return {
    d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    labelX,
    labelY,
  };
}

function clipToNodeRect(
  dx: number,
  dy: number,
  halfW: number,
  halfH: number
): { x: number; y: number } {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX === 0 && absY === 0) return { x: 0, y: 0 };

  const scaleX = absX > 0 ? halfW / absX : Number.POSITIVE_INFINITY;
  const scaleY = absY > 0 ? halfH / absY : Number.POSITIVE_INFINITY;
  const scale = Math.min(scaleX, scaleY);

  return { x: dx * scale, y: dy * scale };
}
