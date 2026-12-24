import type { ReplayFrame } from '@eduardoss45/frameflow-replay-engine';
import type { Selection } from '../types.js';

interface InspectorPanelProps {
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

export function InspectorPanel({ frame, selection, ghostNodeIds }: InspectorPanelProps) {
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
    <aside className="inspector" aria-label="Inspetor lateral">
      <div className="inspector-header">
        <h2>Inspetor</h2>
        {frame && (
          <span className="mono muted small">
            {frame.nodes.size} nós · {frame.edges.size} arestas
          </span>
        )}
      </div>

      {/* Selected node or edge detail */}
      {selection?.type === 'node' && (
        <section className="inspector-card">
          <div className="card-title-row">
            <h3>Nó selecionado</h3>
            <div className="badge-row">
              {ghostNodeIds.has(selection.id) && (
                <span className="badge badge-ghost">GHOST</span>
              )}
              {selectedNode && (
                <span className={`badge badge-status-${selectedNode.status}`}>
                  {selectedNode.status}
                </span>
              )}
            </div>
          </div>
          <dl className="kv-list">
            <dt>id</dt>
            <dd className="mono">{selection.id}</dd>
            {selectedNode ? (
              <>
                <dt>kind</dt>
                <dd className="mono">{selectedNode.kind ?? '—'}</dd>
                <dt>activeCount</dt>
                <dd className="mono">{selectedNode.activeCount}</dd>
                <dt>totalEvents</dt>
                <dd className="mono">{selectedNode.totalEvents}</dd>
                <dt>lastStatus</dt>
                <dd className="mono">{selectedNode.lastStatus ?? '—'}</dd>
              </>
            ) : (
              <>
                <dt>estado</dt>
                <dd className="muted">Sem eventos até este instante (idle).</dd>
              </>
            )}
          </dl>
        </section>
      )}

      {selection?.type === 'edge' && selectedEdge && (
        <section className="inspector-card">
          <div className="card-title-row">
            <h3>Aresta selecionada</h3>
            <span className={`badge ${selectedEdge.inFlight ? 'badge-inflight' : 'badge-neutral'}`}>
              {selectedEdge.inFlight ? 'inFlight' : 'idle'}
            </span>
          </div>
          <dl className="kv-list">
            <dt>id</dt>
            <dd className="mono">{selectedEdge.id}</dd>
            <dt>source</dt>
            <dd className="mono">{selectedEdge.source}</dd>
            <dt>target</dt>
            <dd className="mono">{selectedEdge.target}</dd>
            <dt>inFlightCount</dt>
            <dd className="mono">{selectedEdge.inFlightCount}</dd>
            <dt>lastStatus</dt>
            <dd className="mono">{selectedEdge.lastStatus ?? '—'}</dd>
          </dl>
        </section>
      )}

      {/* lastEvent */}
      <section className="inspector-card">
        <div className="card-title-row">
          <h3>lastEvent</h3>
          {lastEvent && (
            <span className={`badge badge-status-${lastEvent.status.toLowerCase()}`}>
              {lastEvent.status}
            </span>
          )}
        </div>

        {!lastEvent ? (
          <p className="muted small">Nenhum evento até o instante atual.</p>
        ) : (
          <dl className="kv-list">
            <dt>source</dt>
            <dd className="mono">{lastEvent.source}</dd>
            {lastEvent.target !== undefined && (
              <>
                <dt>target</dt>
                <dd className="mono">{lastEvent.target}</dd>
              </>
            )}
            {lastEvent.kind !== undefined && (
              <>
                <dt>kind</dt>
                <dd className="mono">{lastEvent.kind}</dd>
              </>
            )}
            <dt>spanId</dt>
            <dd className="mono break">{lastEvent.spanId}</dd>
            {lastEvent.parentSpanId !== undefined && (
              <>
                <dt>parentSpanId</dt>
                <dd className="mono break">{lastEvent.parentSpanId}</dd>
              </>
            )}
            <dt>traceId</dt>
            <dd className="mono break">{lastEvent.traceId}</dd>
            {lastEvent.causationId !== undefined && (
              <>
                <dt>causationId</dt>
                <dd className="mono break">{lastEvent.causationId}</dd>
              </>
            )}
            {lastEvent.correlationId !== undefined && (
              <>
                <dt>correlationId</dt>
                <dd className="mono break">{lastEvent.correlationId}</dd>
              </>
            )}
            <dt>producerId</dt>
            <dd className="mono break">{lastEvent.producerId}</dd>
            <dt>seq</dt>
            <dd className="mono">{lastEvent.seq}</dd>
            <dt>timestampNs</dt>
            <dd className="mono break">{lastEvent.timestampNs}</dd>
            <dt>wallTimeMs</dt>
            <dd className="mono">{lastEvent.wallTimeMs}</dd>
            {lastEvent.durationMs !== undefined && (
              <>
                <dt>durationMs</dt>
                <dd className="mono">{lastEvent.durationMs} ms</dd>
              </>
            )}
          </dl>
        )}
      </section>

      {/* meta (with highlighted retry fields) */}
      <section className="inspector-card">
        <div className="card-title-row">
          <h3>meta</h3>
          {isRetry && <span className="badge badge-status-retry">RETRY</span>}
        </div>

        {isRetry && (retryAttempt !== undefined || retryBackoffMs !== undefined) && (
          <div className="retry-highlight">
            <div className="retry-highlight-title">Detalhes de Retry</div>
            <div className="retry-metrics">
              <div className="retry-metric">
                <span className="retry-metric-label">attempt</span>
                <span className="retry-metric-value mono">
                  {retryAttempt !== undefined ? formatMetaValue(retryAttempt) : '—'}
                </span>
              </div>
              <div className="retry-metric">
                <span className="retry-metric-label">backoffMs</span>
                <span className="retry-metric-value mono">
                  {retryBackoffMs !== undefined ? `${formatMetaValue(retryBackoffMs)} ms` : '—'}
                </span>
              </div>
              {retryJitterMs !== undefined && (
                <div className="retry-metric">
                  <span className="retry-metric-label">jitterMs</span>
                  <span className="retry-metric-value mono">
                    {`${formatMetaValue(retryJitterMs)} ms`}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {metaEntries.length === 0 ? (
          <p className="muted small">Sem metadados no evento atual.</p>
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

      {/* activeSpans */}
      <section className="inspector-card">
        <div className="card-title-row">
          <h3>activeSpans</h3>
          <span className="badge badge-neutral mono">{activeSpans.length}</span>
        </div>

        {activeSpans.length === 0 ? (
          <p className="muted small">Nenhum span ativo neste instante.</p>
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
