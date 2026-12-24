import type { TraceEvent } from '@eduardoss45/frameflow-agent';
import type { NormalizedEvent, ReplayTimeline } from './types.js';

export interface TimelineBounds {
  minNs: bigint;
  maxNs: bigint;
  durationNs: bigint;
}

export function normalizeEvents(events: readonly TraceEvent[]): ReplayTimeline {
  if (events.length === 0) {
    return {
      events: [],
      minNs: 0n,
      maxNs: 0n,
    };
  }

  const normalized: NormalizedEvent[] = events.map(raw => ({
    raw,
    tsNs: BigInt(raw.timestampNs),
  }));

  normalized.sort((a, b) => {
    if (a.tsNs !== b.tsNs) {
      return a.tsNs < b.tsNs ? -1 : 1;
    }

    if (a.raw.producerId !== b.raw.producerId) {
      return a.raw.producerId < b.raw.producerId ? -1 : 1;
    }

    return a.raw.seq - b.raw.seq;
  });

  const first = normalized[0]!;
  const last = normalized[normalized.length - 1]!;

  return {
    events: normalized,
    minNs: first.tsNs,
    maxNs: last.tsNs,
  };
}

export function getTimelineBounds(timeline: ReplayTimeline): TimelineBounds {
  const durationNs = timeline.maxNs >= timeline.minNs ? timeline.maxNs - timeline.minNs : 0n;

  return {
    minNs: timeline.minNs,
    maxNs: timeline.maxNs,
    durationNs,
  };
}
