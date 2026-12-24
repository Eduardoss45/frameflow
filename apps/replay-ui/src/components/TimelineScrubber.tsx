import { useMemo, useState, type FormEvent } from 'react';
import type { ReplayTimeline, TimelineBounds } from '@eduardoss45/frameflow-replay-engine';
import type { Messages } from '../lib/i18n.js';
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
  messages: Messages;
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
  messages,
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
  const [jumpErrorKey, setJumpErrorKey] = useState<'empty' | 'ns' | 'ms' | null>(null);
  const t = messages.scrubber;

  const disabled = timeline === null || timeline.events.length === 0;
  const sliderValue = useMemo(
    () => nsToSliderValue(currentNs, bounds.minNs, bounds.durationNs, SLIDER_RESOLUTION),
    [currentNs, bounds.minNs, bounds.durationNs]
  );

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

    const trimmed = jumpValue.trim();
    if (trimmed.length === 0) {
      setJumpErrorKey('empty');
      return;
    }

    const result = parseJumpTargetNs(jumpValue, jumpMode, bounds.minNs, bounds.maxNs);
    if (!result.ok) {
      setJumpErrorKey(jumpMode === 'ns' ? 'ns' : 'ms');
      return;
    }

    setJumpErrorKey(null);
    onSeekNs(result.ns);
  };

  const jumpErrorMessage =
    jumpErrorKey === 'empty'
      ? t.jumpErrorEmpty
      : jumpErrorKey === 'ns'
        ? t.jumpErrorNs
        : jumpErrorKey === 'ms'
          ? t.jumpErrorMs
          : null;

  return (
    <footer className="scrubber" aria-label={t.regionLabel}>
      <div className="scrubber-top-row">
        <div className="playback-controls">
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={() => onSeekNs(bounds.minNs)}
            title={t.jumpStart}
            aria-label={t.jumpStart}
          >
            |&lt;
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={onStepPrev}
            title={t.stepPrev}
            aria-label={t.stepPrev}
          >
            &lt;
          </button>
          <button
            type="button"
            className={`btn btn-play${isPlaying ? ' is-playing' : ''}`}
            disabled={disabled}
            onClick={onTogglePlay}
            title={t.playPauseTitle}
          >
            {isPlaying ? t.pause : t.play}
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={onStepNext}
            title={t.stepNext}
            aria-label={t.stepNext}
          >
            &gt;
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={disabled}
            onClick={() => onSeekNs(bounds.maxNs)}
            title={t.jumpEnd}
            aria-label={t.jumpEnd}
          >
            &gt;|
          </button>
        </div>

        <div className="speed-controls" role="group" aria-label={t.speedGroupLabel}>
          <span className="muted small">{t.speedLabel}</span>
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
            aria-label={t.jumpUnitLabel}
            onChange={(event) => {
              setJumpMode(event.target.value === 'ns' ? 'ns' : 'ms');
              setJumpErrorKey(null);
            }}
            disabled={disabled}
          >
            <option value="ms">{t.msUnit}</option>
            <option value="ns">{t.nsExactOption}</option>
          </select>
          <input
            type="text"
            className="jump-input"
            placeholder={jumpMode === 'ms' ? t.jumpPlaceholderMs : t.jumpPlaceholderNs}
            value={jumpValue}
            onChange={(event) => {
              setJumpValue(event.target.value);
              if (jumpErrorKey) setJumpErrorKey(null);
            }}
            disabled={disabled}
            aria-label={t.jumpInputLabel}
          />
          <button type="submit" className="btn btn-chip" disabled={disabled}>
            {t.jumpSubmit}
          </button>
          {jumpErrorMessage && <span className="jump-error">{jumpErrorMessage}</span>}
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
          aria-label={t.sliderLabel}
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
          <span className="muted">
            {' '}
            / {disabled ? '0.000 ms' : formatNanosecondsDelta(bounds.durationNs)}
          </span>
        </span>
        <span className="raw-ns muted" title={t.rawNsTitle}>
          currentNs: {currentNs.toString()}n · minNs: {bounds.minNs.toString()}n · maxNs:{' '}
          {bounds.maxNs.toString()}n · durationNs: {bounds.durationNs.toString()}n
        </span>
      </div>
    </footer>
  );
}
