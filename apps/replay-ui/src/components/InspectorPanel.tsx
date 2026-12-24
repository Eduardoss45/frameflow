import type { ReplayFrame } from '@eduardoss45/frameflow-replay-engine';
import type { Messages } from '../lib/i18n.js';
import type { Selection } from '../types.js';

interface InspectorPanelProps {
  messages: Messages;
  frame: ReplayFrame | null;
  selection: Selection;
  ghostNodeIds: ReadonlySet<string>;
}

function formatMetaValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function InspectorPanel({
  messages,
  frame,
  selection,
  ghostNodeIds,
}: InspectorPanelProps) {
  const t = messages.inspector;
  const f = t.fields;
  const statusLabels = messages.graph.status;

  const lastEvent = frame?.lastEvent;
  const activeSpans = frame ? Array.from(frame.activeSpans) : [];

  const selectedNode =
    selection?.type === 'node' && frame ? frame.nodes.get(selection.id) : undefined;
  const selectedEdge =
    selection?.type === 'edge' && frame ? frame.edges.get(selection.id) : undefined;

  const meta = lastEvent?.meta;
  const metaEntries = meta ? Object.entries(meta) : [];
  const isRetry = lastEvent?.status === 'RETRY';
  const retryAttempt = meta?.['attempt'];
  const retryBackoffMs = meta?.['backoffMs'];
  const retryJitterMs = meta?.['jitterMs'];

  return (
    <aside className="inspector" aria-label={t.regionLabel}>
      <div className="inspector-header">
        <h2>{t.title}</h2>
        {frame && (
          <span className="mono muted small">
            {t.summary(frame.nodes.size, frame.edges.size)}
          </span>
        )}
      </div>

      {selection?.type === 'node' && (
        <section className="inspector-card">
          <div className="card-title-row">
            <h3>{t.selectedNodeTitle}</h3>
            <div className="badge-row">
              {ghostNodeIds.has(selection.id) && (
                <span className="badge badge-ghost">{messages.graph.ghostBadge}</span>
              )}
              {selectedNode && (
                <span className={`badge badge-status-${selectedNode.status}`}>
                  {statusLabels[selectedNode.status]}
                </span>
              )}
            </div>
          </div>
          <dl className="kv-list">
            <dt>{f.id}</dt>
            <dd className="mono">{selection.id}</dd>
            {selectedNode ? (
              <>
                <dt>{f.kind}</dt>
                <dd className="mono">{selectedNode.kind ?? '—'}</dd>
                <dt>{f.activeCount}</dt>
                <dd className="mono">{selectedNode.activeCount}</dd>
                <dt>{f.totalEvents}</dt>
                <dd className="mono">{selectedNode.totalEvents}</dd>
                <dt>{f.lastStatus}</dt>
                <dd className="mono">{selectedNode.lastStatus ?? '—'}</dd>
              </>
            ) : (
              <>
                <dt>{f.state}</dt>
                <dd className="muted">{t.noEventsForNode}</dd>
              </>
            )}
          </dl>
        </section>
      )}

      {selection?.type === 'edge' && selectedEdge && (
        <section className="inspector-card">
          <div className="card-title-row">
            <h3>{t.selectedEdgeTitle}</h3>
            <span className={`badge ${selectedEdge.inFlight ? 'badge-inflight' : 'badge-neutral'}`}>
              {selectedEdge.inFlight ? t.inFlightLabel : t.idleEdgeLabel}
            </span>
          </div>
          <dl className="kv-list">
            <dt>{f.id}</dt>
            <dd className="mono">{selectedEdge.id}</dd>
            <dt>{f.source}</dt>
            <dd className="mono">{selectedEdge.source}</dd>
            <dt>{f.target}</dt>
            <dd className="mono">{selectedEdge.target}</dd>
            <dt>{f.inFlightCount}</dt>
            <dd className="mono">{selectedEdge.inFlightCount}</dd>
            <dt>{f.lastStatus}</dt>
            <dd className="mono">{selectedEdge.lastStatus ?? '—'}</dd>
          </dl>
        </section>
      )}

      <section className="inspector-card">
        <div className="card-title-row">
          <h3>{t.lastEventTitle}</h3>
          {lastEvent && (
            <span className={`badge badge-status-${lastEvent.status.toLowerCase()}`}>
              {lastEvent.status}
            </span>
          )}
        </div>

        {!lastEvent ? (
          <p className="muted small">{t.noEventAtInstant}</p>
        ) : (
          <dl className="kv-list">
            <dt>{f.source}</dt>
            <dd className="mono">{lastEvent.source}</dd>
            {lastEvent.target !== undefined && (
              <>
                <dt>{f.target}</dt>
                <dd className="mono">{lastEvent.target}</dd>
              </>
            )}
            {lastEvent.kind !== undefined && (
              <>
                <dt>{f.kind}</dt>
                <dd className="mono">{lastEvent.kind}</dd>
              </>
            )}
            <dt>{f.spanId}</dt>
            <dd className="mono break">{lastEvent.spanId}</dd>
            {lastEvent.parentSpanId !== undefined && (
              <>
                <dt>{f.parentSpanId}</dt>
                <dd className="mono break">{lastEvent.parentSpanId}</dd>
              </>
            )}
            <dt>{f.traceId}</dt>
            <dd className="mono break">{lastEvent.traceId}</dd>
            {lastEvent.causationId !== undefined && (
              <>
                <dt>{f.causationId}</dt>
                <dd className="mono break">{lastEvent.causationId}</dd>
              </>
            )}
            {lastEvent.correlationId !== undefined && (
              <>
                <dt>{f.correlationId}</dt>
                <dd className="mono break">{lastEvent.correlationId}</dd>
              </>
            )}
            <dt>{f.producerId}</dt>
            <dd className="mono break">{lastEvent.producerId}</dd>
            <dt>{f.seq}</dt>
            <dd className="mono">{lastEvent.seq}</dd>
            <dt>{f.timestampNs}</dt>
            <dd className="mono break">{lastEvent.timestampNs}</dd>
            <dt>{f.wallTimeMs}</dt>
            <dd className="mono">{lastEvent.wallTimeMs}</dd>
            {lastEvent.durationMs !== undefined && (
              <>
                <dt>{f.durationMs}</dt>
                <dd className="mono">{lastEvent.durationMs} ms</dd>
              </>
            )}
          </dl>
        )}
      </section>

      <section className="inspector-card">
        <div className="card-title-row">
          <h3>{t.metaTitle}</h3>
          {isRetry && <span className="badge badge-status-retry">RETRY</span>}
        </div>

        {isRetry && (retryAttempt !== undefined || retryBackoffMs !== undefined) && (
          <div className="retry-highlight">
            <div className="retry-highlight-title">{t.retryDetailsTitle}</div>
            <div className="retry-metrics">
              <div className="retry-metric">
                <span className="retry-metric-label">{f.attempt}</span>
                <span className="retry-metric-value mono">
                  {retryAttempt !== undefined ? formatMetaValue(retryAttempt) : '—'}
                </span>
              </div>
              <div className="retry-metric">
                <span className="retry-metric-label">{f.backoffMs}</span>
                <span className="retry-metric-value mono">
                  {retryBackoffMs !== undefined ? `${formatMetaValue(retryBackoffMs)} ms` : '—'}
                </span>
              </div>
              {retryJitterMs !== undefined && (
                <div className="retry-metric">
                  <span className="retry-metric-label">{f.jitterMs}</span>
                  <span className="retry-metric-value mono">
                    {`${formatMetaValue(retryJitterMs)} ms`}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {metaEntries.length === 0 ? (
          <p className="muted small">{t.noMeta}</p>
        ) : (
          <dl className="kv-list">
            {metaEntries.map(([key, value]) => {
              const highlight =
                isRetry && (key === 'attempt' || key === 'backoffMs' || key === 'jitterMs');
              return (
                <div key={key} className={`kv-row${highlight ? ' is-highlighted' : ''}`}>
                  <dt>{key}</dt>
                  <dd className="mono break pre-wrap">{formatMetaValue(value)}</dd>
                </div>
              );
            })}
          </dl>
        )}
      </section>

      <section className="inspector-card">
        <div className="card-title-row">
          <h3>{t.activeSpansTitle}</h3>
          <span className="badge badge-neutral mono">{activeSpans.length}</span>
        </div>

        {activeSpans.length === 0 ? (
          <p className="muted small">{t.noActiveSpans}</p>
        ) : (
          <ul className="span-list">
            {activeSpans.map((spanId) => (
              <li key={spanId} className="span-item mono break">
                {spanId}
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
