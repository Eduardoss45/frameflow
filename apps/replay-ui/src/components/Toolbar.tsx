import { useRef, type ChangeEvent } from 'react';
import {
  formatParseError,
  type Locale,
  type Messages,
  type ParseErrorDescriptor,
  type ThemeId,
} from '../lib/i18n.js';
import type { TopologyConfig } from '../types.js';

interface ToolbarProps {
  messages: Messages;
  locale: Locale;
  theme: ThemeId;
  traceFileName: string | null;
  eventCount: number;
  topology: TopologyConfig | null;
  topologyFileName: string | null;
  ghostCount: number;
  traceFatalError: ParseErrorDescriptor | null;
  parseErrors: readonly ParseErrorDescriptor[];
  topologyError: ParseErrorDescriptor | null;
  onSetLocale: (locale: Locale) => void;
  onSetTheme: (theme: ThemeId) => void;
  onLoadTraceFile: (file: File) => void;
  onLoadTopologyFile: (file: File) => void;
  onLoadExampleTopology: () => void;
  onClearTopology: () => void;
}

export function Toolbar({
  messages,
  locale,
  theme,
  traceFileName,
  eventCount,
  topology,
  topologyFileName,
  ghostCount,
  traceFatalError,
  parseErrors,
  topologyError,
  onSetLocale,
  onSetTheme,
  onLoadTraceFile,
  onLoadTopologyFile,
  onLoadExampleTopology,
  onClearTopology,
}: ToolbarProps) {
  const traceInputRef = useRef<HTMLInputElement>(null);
  const topologyInputRef = useRef<HTMLInputElement>(null);
  const t = messages.toolbar;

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

  const hasAlerts = traceFatalError !== null || topologyError !== null || parseErrors.length > 0;

  return (
    <header className="toolbar">
      <div className="toolbar-main">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          <span className="brand-title">Frameflow</span>
          <span className="brand-tag">{messages.appTag}</span>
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
              {t.loadTrace}
            </button>
            <span className="file-pill" title={traceFileName ?? t.noTrace}>
              {traceFileName ? (
                <>
                  <strong>{traceFileName}</strong>
                  <span className="muted"> {t.eventsCount(eventCount)}</span>
                </>
              ) : (
                <span className="muted">{t.noTrace}</span>
              )}
            </span>
          </div>

          <div className="toolbar-divider" aria-hidden="true" />

          <div className="control-group">
            <input
              ref={topologyInputRef}
              type="file"
              accept=".json,.jsonl,.ndjson,application/json,text/plain"
              className="sr-only"
              onChange={handleTopologyChange}
            />
            <button
              type="button"
              className="btn"
              onClick={() => topologyInputRef.current?.click()}
            >
              {t.loadTopology}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onLoadExampleTopology}
              title={t.loadExampleTitle}
            >
              {t.loadExample}
            </button>
            {topology && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClearTopology}
                title={t.clearTopologyTitle}
              >
                {t.clearTopology}
              </button>
            )}
            <span className="file-pill" title={topologyFileName ?? t.noTopologyTitle}>
              {topology ? (
                <>
                  <strong>{topologyFileName ?? 'topology.json'}</strong>
                  <span className="muted">
                    {' '}
                    {t.topologySummary(topology.version, topology.nodes.length, ghostCount)}
                  </span>
                </>
              ) : (
                <span className="muted">
                  {t.noTopology}
                  {t.ghostSuffix(ghostCount)}
                </span>
              )}
            </span>
          </div>

          <div className="toolbar-divider" aria-hidden="true" />

          <div className="control-group">
            <select
              className="toolbar-select"
              value={theme}
              aria-label={t.themeLabel}
              title={t.themeLabel}
              onChange={(event) =>
                onSetTheme(
                  event.target.value === 'frameflow-classic'
                    ? 'frameflow-classic'
                    : 'github-dark-colorblind'
                )
              }
            >
              <option value="github-dark-colorblind">{t.themeColorblind}</option>
              <option value="frameflow-classic">{t.themeClassic}</option>
            </select>

            <div className="segmented" role="group" aria-label={t.languageLabel}>
              <button
                type="button"
                className={`segmented-btn${locale === 'pt-BR' ? ' is-active' : ''}`}
                aria-pressed={locale === 'pt-BR'}
                onClick={() => onSetLocale('pt-BR')}
              >
                PT-BR
              </button>
              <button
                type="button"
                className={`segmented-btn${locale === 'en' ? ' is-active' : ''}`}
                aria-pressed={locale === 'en'}
                onClick={() => onSetLocale('en')}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </div>

      {hasAlerts && (
        <div className="toolbar-alerts" role="alert">
          {traceFatalError && (
            <div className="alert-item alert-error">
              {formatParseError(traceFatalError, locale)}
            </div>
          )}
          {topologyError && (
            <div className="alert-item alert-error">
              {formatParseError(topologyError, locale)}
            </div>
          )}
          {parseErrors.length > 0 && parseErrors[0] && (
            <div className="alert-item alert-warn">
              {t.ignoredLines(
                parseErrors.length,
                formatParseError(parseErrors[0], locale),
                parseErrors.length - 1
              )}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
