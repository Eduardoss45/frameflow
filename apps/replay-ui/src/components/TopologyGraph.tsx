import { useRef, type ChangeEvent } from 'react';
import type { EdgeVisualState, ReplayFrame, ReplayStatus } from '@eduardoss45/frameflow-replay-engine';
import type { Messages } from '../lib/i18n.js';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  computeEdgeGeometry,
  type GraphLayout,
} from '../lib/layout.js';
import type { Selection } from '../types.js';

interface TopologyGraphProps {
  messages: Messages;
  layout: GraphLayout;
  frame: ReplayFrame | null;
  hasTimeline: boolean;
  hasTopology: boolean;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onLoadTopologyFile: (file: File) => void;
  onLoadExampleTopology: () => void;
}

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
  messages,
  layout,
  frame,
  hasTimeline,
  hasTopology,
  selection,
  onSelect,
  onLoadTopologyFile,
  onLoadExampleTopology,
}: TopologyGraphProps) {
  const bannerTopologyInputRef = useRef<HTMLInputElement>(null);
  const edges = frame ? Array.from(frame.edges.values()) : [];
  const edgeIdSet = new Set(edges.map((edge) => edge.id));
  const { viewBox } = layout;
  const t = messages.graph;

  const handleBannerTopologyChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onLoadTopologyFile(file);
    }
    event.target.value = '';
  };

  const ghostBadgeWidth = t.ghostBadge.length > 5 ? 68 : 48;

  return (
    <section className="graph-panel" aria-label={t.regionLabel}>
      {hasTimeline && !hasTopology && (
        <div className="graph-warning-banner" role="status">
          <div className="graph-warning-copy">
            <strong>{t.noTopologyBannerTitle}</strong>
            <span>{t.noTopologyBannerBody}</span>
          </div>
          <div className="graph-warning-actions">
            <input
              ref={bannerTopologyInputRef}
              type="file"
              accept=".json,.jsonl,.ndjson,application/json,text/plain"
              className="sr-only"
              onChange={handleBannerTopologyChange}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => bannerTopologyInputRef.current?.click()}
            >
              {t.noTopologyBannerLoad}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onLoadExampleTopology}
            >
              {t.noTopologyBannerExample}
            </button>
          </div>
        </div>
      )}

      <div className="graph-canvas" onClick={() => onSelect(null)}>
        {layout.nodes.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ◇
            </div>
            <h2>{t.emptyTitle}</h2>
            <p>
              {t.emptyBodyPrefix}
              <code>@eduardoss45/frameflow-agent</code>
              {t.emptyBodyMiddle}
              <strong>{messages.toolbar.loadTrace}</strong>
              {t.emptyBodySuffix}
            </p>
            <p className="empty-hint">
              {t.emptyHintPrefix}
              <code>examples/frameflow.topology.json</code>
              {t.emptyHintMiddle}
              <strong>{messages.toolbar.loadExample}</strong>
              {t.emptyHintSuffix}
            </p>
          </div>
        ) : (
          <svg
            className="graph-svg"
            viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={t.svgLabel}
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
                  stroke="var(--grid-line)"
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--edge-idle)" />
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--status-active)" />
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--status-retry)" />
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--status-error)" />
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--status-timeout)" />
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--status-done)" />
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
                    <path d={geometry.d} className="edge-hit" />
                    <path
                      d={geometry.d}
                      className={`edge-path${edge.inFlight ? ' is-inflight' : ''}`}
                      markerEnd={`url(#arrow-${styleKey})`}
                    />
                    {edge.inFlightCount > 0 && (
                      <g transform={`translate(${geometry.labelX}, ${geometry.labelY})`}>
                        <rect
                          x="-15"
                          y="-10"
                          width="30"
                          height="20"
                          rx="10"
                          className="edge-badge-bg"
                        />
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

                    <rect
                      x="0"
                      y="0"
                      width={NODE_WIDTH}
                      height="4"
                      rx="2"
                      className="node-accent"
                    />

                    {node.isGhost && (
                      <g transform={`translate(${NODE_WIDTH - ghostBadgeWidth - 4}, -10)`}>
                        <rect
                          width={ghostBadgeWidth}
                          height="17"
                          rx="8.5"
                          className="ghost-badge-bg"
                        />
                        <text
                          x={ghostBadgeWidth / 2}
                          y="9"
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="ghost-badge-text"
                        >
                          {t.ghostBadge}
                        </text>
                      </g>
                    )}

                    <text x="12" y="26" className="node-label">
                      {truncateLabel(node.label, 21)}
                    </text>

                    <text x="12" y="46" className="node-meta">
                      {node.kind ?? t.unknownKind}
                      {node.label !== node.id ? ` · ${truncateLabel(node.id, 14)}` : ''}
                    </text>

                    <g transform="translate(12, 56)">
                      <circle cx="4" cy="5" r="3.5" className="node-status-dot" />
                      <text x="12" y="8.5" className="node-status-text">
                        {t.status[status]}
                      </text>
                    </g>

                    <text x={NODE_WIDTH - 12} y="64.5" textAnchor="end" className="node-counts">
                      {activeCount > 0 ? `${t.activeShort}:${activeCount} ` : ''}
                      {t.eventsShort}:{totalEvents}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {!hasTimeline && layout.nodes.length > 0 && (
          <div className="canvas-overlay-hint">
            {t.topologyLoadedHintPrefix}
            <strong>.jsonl</strong>
            {t.topologyLoadedHintSuffix}
          </div>
        )}
      </div>

      <div className="graph-legend" aria-label={t.legendLabel}>
        {(['idle', 'active', 'retry', 'error', 'timeout', 'done'] as const).map((status) => (
          <span key={status} className="legend-item">
            <span className={`legend-dot status-${status}`} />
            {t.status[status]}
          </span>
        ))}
        <span className="legend-item">
          <span className="legend-swatch-ghost" />
          {t.ghostLegend}
        </span>
        <span className="legend-item">
          <span className="legend-swatch-inflight" />
          {t.inFlightLegend}
        </span>
      </div>
    </section>
  );
}

function truncateLabel(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}
