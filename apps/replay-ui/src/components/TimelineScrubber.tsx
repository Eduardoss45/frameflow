import { useMemo, useState, type FormEvent } from 'react';
import type { ReplayTimeline, TimelineBounds } from '@eduardoss45/frameflow-replay-engine';
import {
  PLAYBACK_SPEEDS,
  SLIDER_RESOLUTION,
  formatNanosecondsDelta,
  formatRelativeNs,
  nsToPercent,
  nsToSliderValue,
  parseJumpTargetNs,
  sliderValueToNs,
} from '../lib/time.js';

interface TimelineScrubberProps {
  timeline: ReplayTimeline | null;
  bounds: TimelineBounds;
  currentNs: bigint;
  isPlaying: boolean;
  speed: number;
  onTogglePlay: () => void;
  onSetSpeed: (speed: number) => void;
  onSeekNs: (targetNs: bigint) => void;
  onStepPrev: () => void;
  onStepNext: () => void;
}

const MAX_TICK_MARKERS = 160;

export function TimelineScrubber({
  timeline,
  bounds,
  currentNs,
  isPlaying,
  speed,
  onTogglePlay,
  onSetSpeed,
  onSeekNs,
  onStepPrev,
  onStepNext,
}: TimelineScrubberProps) {
  const [jumpValue, setJumpValue] = useState('');
  const [jumpMode, setJumpMode] = useState<'ms' | 'ns'>('ms');
  const [jumpError, setJumpError] = useState<string | null>(null);

  const disabled = timeline === null || timeline.events.length === 0;
  const sliderValue = useMemo(
    () => nsToSliderValue(currentNs, bounds.minNs, bounds.durationNs, SLIDER_RESOLUTION),
    [currentNs, bounds.minNs, bounds.durationNs]
  );

  // Event tick positions derived strictly through BigInt percentage math
  const tickMarkers = useMemo(() => {
    if (!timeline || timeline.events.length === 0 || bounds.durationNs <= 0n) {
      return [];
    }

    const total = timeline.events.length;
    const step = total > MAX_TICK_MARKERS ? Math.ceil(total / MAX_TICK_MARKERS) : 1;
    const markers: Array<{ key: string; pct: number; status: string }> = [];

    for (let i = 0; i < total; i += step) {
      const item = timeline.events[i];
      if (!item) continue;
      markers.push({
        key: `${item.raw.producerId}-${item.raw.seq}`,
        pct: nsToPercent(item.tsNs, bounds.minNs, bounds.durationNs),
        status: item.raw.status.toLowerCase(),
      });
    }
    return markers;
  }, [timeline, bounds.minNs, bounds.durationNs]);

  const handleJumpSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled) return;

    const result = parseJumpTargetNs(jumpValue, jumpMode, bounds.minNs, bounds.maxNs);
    if (!result.ok) {
      setJumpError(result.error);
      return;
    }

    setJumpError(null);
    onSeekNs(result.ns);
  };

  return (
    <footer className="scrubber" aria-label="Controles de timeline">
      <div className="scrubber-top-row">
        <div className="playback-controls">
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={() => onSeekNs(bounds.minNs)}
            title="Ir para o início"
            aria-label="Ir para o início"
          >
            |&lt;
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={onStepPrev}
            title="Evento anterior (←)"
            aria-label="Evento anterior"
          >
            &lt;
          </button>
          <button
            type="button"
            className={`btn btn-play${isPlaying ? ' is-playing' : ''}`}
            disabled={disabled}
            onClick={onTogglePlay}
            title="Play/Pause (Espaço)"
          >
            {isPlaying ? 'Pausar' : 'Reproduzir'}
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={onStepNext}
            title="Próximo evento (→)"
            aria-label="Próximo evento"
          >
            &gt;
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={() => onSeekNs(bounds.maxNs)}
            title="Ir para o fim"
            aria-label="Ir para o fim"
          >
            &gt;|
          </button>
        </div>

        <div className="speed-controls" role="group" aria-label="Velocidade de reprodução">
          <span className="muted small">Velocidade</span>
          {PLAYBACK_SPEEDS.map((option) => (
            <button
              key={option}
              type="button"
              className={`btn btn-chip${speed === option ? ' is-active' : ''}`}
              onClick={() => onSetSpeed(option)}
            >
              {option}x
            </button>
          ))}
        </div>

        <form className="jump-form" onSubmit={handleJumpSubmit}>
          <select
            className="jump-select"
            value={jumpMode}
            aria-label="Unidade de salto"
            onChange={(event) => {
              setJumpMode(event.target.value === 'ns' ? 'ns' : 'ms');
              setJumpError(null);
            }}
            disabled={disabled}
          >
            <option value="ms">+ms</option>
            <option value="ns">ns (exato)</option>
          </select>
          <input
            type="text"
            className="jump-input"
            placeholder={jumpMode === 'ms' ? 'ex.: 12.5' : 'timestampNs'}
            value={jumpValue}
            onChange={(event) => {
              setJumpValue(event.target.value);
              if (jumpError) setJumpError(null);
            }}
            disabled={disabled}
            aria-label="Saltar para instante"
          />
          <button type="submit" className="btn btn-chip" disabled={disabled}>
            Ir
          </button>
          {jumpError && <span className="jump-error">{jumpError}</span>}
        </form>
      </div>

      <div className="slider-wrap">
        <div className="tick-track" aria-hidden="true">
          {tickMarkers.map((marker) => (
            <span
              key={marker.key}
              className={`tick-mark tick-${marker.status}`}
              style={{ left: `${marker.pct}%` }}
            />
          ))}
        </div>
        <input
          type="range"
          className="timeline-slider"
          min={0}
          max={SLIDER_RESOLUTION}
          step={1}
          value={sliderValue}
          disabled={disabled || bounds.durationNs <= 0n}
          aria-label="Posição na timeline"
          onChange={(event) => {
            const nextVal = Number(event.target.value);
            onSeekNs(sliderValueToNs(nextVal, bounds.minNs, bounds.durationNs, SLIDER_RESOLUTION));
          }}
        />
      </div>

      <div className="time-readout mono">
        <span>
          <span className="muted">t = </span>
          <strong>{disabled ? '0.000 ms' : formatRelativeNs(currentNs, bounds.minNs)}</strong>
          <span className="muted"> / {disabled ? '0.000 ms' : formatNanosecondsDelta(bounds.durationNs)}</span>
        </span>
        <span className="raw-ns muted" title="Valores exatos em BigInt (nanossegundos)">
          currentNs: {currentNs.toString()}n · minNs: {bounds.minNs.toString()}n · maxNs:{' '}
          {bounds.maxNs.toString()}n · durationNs: {bounds.durationNs.toString()}n
        </span>
      </div>
    </footer>
  );
}
