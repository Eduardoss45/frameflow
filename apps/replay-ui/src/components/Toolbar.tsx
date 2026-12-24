import { useRef, type ChangeEvent } from 'react';
import type { TopologyConfig } from '../types.js';

interface ToolbarProps {
  traceFileName: string | null;
  eventCount: number;
  topology: TopologyConfig | null;
  topologyFileName: string | null;
  ghostCount: number;
  parseErrors: readonly string[];
  topologyError: string | null;
  onLoadTraceFile: (file: File) => void;
  onLoadTopologyFile: (file: File) => void;
  onLoadExampleTopology: () => void;
  onClearTopology: () => void;
}

export function Toolbar({
  traceFileName,
  eventCount,
  topology,
  topologyFileName,
  ghostCount,
  parseErrors,
  topologyError,
  onLoadTraceFile,
  onLoadTopologyFile,
  onLoadExampleTopology,
  onClearTopology,
}: ToolbarProps) {
  const traceInputRef = useRef<HTMLInputElement>(null);
  const topologyInputRef = useRef<HTMLInputElement>(null);

  const handleTraceChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onLoadTraceFile(file);
    }
    event.target.value = '';
  };

  const handleTopologyChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onLoadTopologyFile(file);
    }
    event.target.value = '';
  };

  return (
    <header className="toolbar">
      <div className="toolbar-main">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          <span className="brand-title">Frameflow</span>
          <span className="brand-tag">Replay UI</span>
        </div>

        <div className="toolbar-controls">
          <div className="control-group">
            <input
              ref={traceInputRef}
              type="file"
              accept=".jsonl,.ndjson,.json,text/plain"
              className="sr-only"
              onChange={handleTraceChange}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => traceInputRef.current?.click()}
            >
              Carregar .jsonl
            </button>
            <span className="file-pill" title={traceFileName ?? 'Nenhum arquivo carregado'}>
              {traceFileName ? (
                <>
                  <strong>{traceFileName}</strong>
                  <span className="muted"> ({eventCount} eventos)</span>
                </>
              ) : (
                <span className="muted">Sem trace</span>
              )}
            </span>
          </div>

          <div className="toolbar-divider" aria-hidden="true" />

          <div className="control-group">
            <input
              ref={topologyInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={handleTopologyChange}
            />
            <button
              type="button"
              className="btn"
              onClick={() => topologyInputRef.current?.click()}
            >
              Topologia .json
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onLoadExampleTopology}
              title="Carregar examples/frameflow.topology.json"
            >
              Exemplo
            </button>
            {topology && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClearTopology}
                title="Remover topologia para visualizar apenas nós fantasmas"
              >
                Limpar
              </button>
            )}
            <span className="file-pill" title={topologyFileName ?? 'Nenhuma topologia ativa'}>
              {topology ? (
                <>
                  <strong>{topologyFileName ?? 'topology.json'}</strong>
                  <span className="muted">
                    {' '}
                    (v{topology.version}, {topology.nodes.length} nós
                    {ghostCount > 0 ? `, ${ghostCount} ghost` : ''})
                  </span>
                </>
              ) : (
                <span className="muted">
                  Sem topologia{ghostCount > 0 ? ` (${ghostCount} ghost)` : ''}
                </span>
              )}
            </span>
          </div>
        </div>
      </div>

      {(parseErrors.length > 0 || topologyError) && (
        <div className="toolbar-alerts" role="alert">
          {topologyError && <div className="alert-item alert-error">{topologyError}</div>}
          {parseErrors.length > 0 && (
            <div className="alert-item alert-warn">
              {parseErrors.length} linha(s) ignorada(s) no .jsonl — {parseErrors[0]}
              {parseErrors.length > 1 ? ` (+${parseErrors.length - 1})` : ''}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
