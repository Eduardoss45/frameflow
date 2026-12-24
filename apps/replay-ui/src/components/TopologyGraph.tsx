import type { EdgeVisualState, ReplayFrame, ReplayStatus } from '@eduardoss45/frameflow-replay-engine';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  computeEdgeGeometry,
  type GraphLayout,
} from '../lib/layout.js';
import type { Selection } from '../types.js';

interface TopologyGraphProps {
  layout: GraphLayout;
  frame: ReplayFrame | null;
  hasTimeline: boolean;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}

const STATUS_LABELS: Record<ReplayStatus, string> = {
  idle: 'idle',
  active: 'active',
  retry: 'retry',
  error: 'error',
  timeout: 'timeout',
  done: 'done',
};

function getEdgeStyleKey(edge: EdgeVisualState): string {
  if (edge.inFlight) return 'inflight';
  switch (edge.lastStatus) {
    case 'ERROR':
      return 'error';
    case 'TIMEOUT':
      return 'timeout';
    case 'RETRY':
      return 'retry';
    case 'SUCCESS':
      return 'done';
    default:
      return 'idle';
  }
}

export function TopologyGraph({
  layout,
  frame,
  hasTimeline,
  selection,
  onSelect,
}: TopologyGraphProps) {
  const edges = frame ? Array.from(frame.edges.values()) : [];
  const edgeIdSet = new Set(edges.map((edge) => edge.id));

  const { viewBox } = layout;

  return (
    <section className="graph-panel" aria-label="Grafo de execução">
      <div className="graph-canvas" onClick={() => onSelect(null)}>
        {layout.nodes.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ◇
            </div>
            <h2>Carregue um arquivo .jsonl</h2>
            <p>
              Arraste um arquivo NDJSON gerado pelo <code>@eduardoss45/frameflow-agent</code> ou
              use o botão <strong>Carregar .jsonl</strong> acima.
            </p>
            <p className="empty-hint">
              Opcional: carregue <code>examples/frameflow.topology.json</code> pelo botão{' '}
              <strong>Exemplo</strong>. Nós ausentes na topologia aparecem como nós fantasmas.
            </p>
          </div>
        ) : (
          <svg
            className="graph-svg"
            viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="Topologia e estado dos nós no instante atual"
          >
            <defs>
              <pattern
                id="ff-grid"
                width="32"
                height="32"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 32 0 L 0 0 0 32"
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.08)"
                  strokeWidth="1"
                />
              </pattern>

              <marker
                id="arrow-idle"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
              </marker>
              <marker
                id="arrow-inflight"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
              </marker>
              <marker
                id="arrow-retry"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
              </marker>
              <marker
                id="arrow-error"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
              </marker>
              <marker
                id="arrow-timeout"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f97316" />
              </marker>
              <marker
                id="arrow-done"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#22c55e" />
              </marker>
            </defs>

            <rect
              x={viewBox.x}
              y={viewBox.y}
              width={viewBox.width}
              height={viewBox.height}
              fill="url(#ff-grid)"
            />

            {/* Edges */}
            <g className="edges-layer">
              {edges.map((edge) => {
                const source = layout.nodesById.get(edge.source);
                const target = layout.nodesById.get(edge.target);
                if (!source || !target) return null;

                const hasReciprocal =
                  edge.source !== edge.target && edgeIdSet.has(`${edge.target}->${edge.source}`);
                const geometry = computeEdgeGeometry(source, target, hasReciprocal);
                const styleKey = getEdgeStyleKey(edge);
                const isSelected = selection?.type === 'edge' && selection.id === edge.id;

                return (
                  <g
                    key={edge.id}
                    className={`edge-group edge-${styleKey}${isSelected ? ' is-selected' : ''}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect({ type: 'edge', id: edge.id });
                    }}
                  >
                    {/* Wider invisible hit target */}
                    <path d={geometry.d} className="edge-hit" />
                    <path
                      d={geometry.d}
                      className={`edge-path${edge.inFlight ? ' is-inflight' : ''}`}
                      markerEnd={`url(#arrow-${styleKey})`}
                    />
                    {edge.inFlightCount > 0 && (
                      <g transform={`translate(${geometry.labelX}, ${geometry.labelY})`}>
                        <rect x="-15" y="-10" width="30" height="20" rx="10" className="edge-badge-bg" />
                        <text textAnchor="middle" dominantBaseline="central" className="edge-badge-text">
                          {edge.inFlightCount}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Nodes */}
            <g className="nodes-layer">
              {layout.nodes.map((node) => {
                const status: ReplayStatus = node.visual?.status ?? 'idle';
                const activeCount = node.visual?.activeCount ?? 0;
                const totalEvents = node.visual?.totalEvents ?? 0;
                const isSelected = selection?.type === 'node' && selection.id === node.id;

                const classNames = [
                  'node-group',
                  `status-${status}`,
                  node.isGhost ? 'is-ghost' : '',
                  isSelected ? 'is-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <g
                    key={node.id}
                    className={classNames}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect({ type: 'node', id: node.id });
                    }}
                  >
                    <rect
                      width={NODE_WIDTH}
                      height={NODE_HEIGHT}
                      rx="10"
                      ry="10"
                      className="node-card"
                    />

                    {/* Top status indicator bar */}
                    <rect
                      x="0"
                      y="0"
                      width={NODE_WIDTH}
                      height="4"
                      rx="2"
                      className="node-accent"
                    />

                    {/* Ghost badge */}
                    {node.isGhost && (
                      <g transform={`translate(${NODE_WIDTH - 52}, -10)`}>
                        <rect width="48" height="17" rx="8.5" className="ghost-badge-bg" />
                        <text
                          x="24"
                          y="9"
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="ghost-badge-text"
                        >
                          GHOST
                        </text>
                      </g>
                    )}

                    {/* Node title */}
                    <text x="12" y="26" className="node-label">
                      {truncateLabel(node.label, 21)}
                    </text>

                    {/* Kind + status row */}
                    <text x="12" y="46" className="node-meta">
                      {node.kind ?? 'unknown'}
                      {node.label !== node.id ? ` · ${truncateLabel(node.id, 14)}` : ''}
                    </text>

                    {/* Bottom counters */}
                    <g transform="translate(12, 56)">
                      <circle cx="4" cy="5" r="3.5" className="node-status-dot" />
                      <text x="12" y="8.5" className="node-status-text">
                        {STATUS_LABELS[status]}
                      </text>
                    </g>

                    <text x={NODE_WIDTH - 12} y="64.5" textAnchor="end" className="node-counts">
                      {activeCount > 0 ? `act:${activeCount} ` : ''}ev:{totalEvents}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {!hasTimeline && layout.nodes.length > 0 && (
          <div className="canvas-overlay-hint">
            Topologia carregada. Carregue um arquivo <strong>.jsonl</strong> para iniciar o replay.
          </div>
        )}
      </div>

      <div className="graph-legend" aria-label="Legenda de estados">
        {(['idle', 'active', 'retry', 'error', 'timeout', 'done'] as const).map((status) => (
          <span key={status} className="legend-item">
            <span className={`legend-dot status-${status}`} />
            {status}
          </span>
        ))}
        <span className="legend-item">
          <span className="legend-swatch-ghost" />
          ghost
        </span>
        <span className="legend-item">
          <span className="legend-swatch-inflight" />
          inFlight
        </span>
      </div>
    </section>
  );
}

function truncateLabel(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}
