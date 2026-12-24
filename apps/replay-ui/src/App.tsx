import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  computeStateAt,
  getTimelineBounds,
  normalizeEvents,
  type ReplayFrame,
  type ReplayTimeline,
} from '@eduardoss45/frameflow-replay-engine';
import exampleTopologyRaw from '../../../examples/frameflow.topology.json?raw';
import { InspectorPanel } from './components/InspectorPanel.js';
import { TimelineScrubber } from './components/TimelineScrubber.js';
import { Toolbar } from './components/Toolbar.js';
import { TopologyGraph } from './components/TopologyGraph.js';
import { computeGraphLayout } from './lib/layout.js';
import { parseJsonlEvents, parseTopologyJson } from './lib/parsers.js';
import { advanceNsByDeltaMs, clampNs } from './lib/time.js';
import type { Selection, TopologyConfig } from './types.js';

const EMPTY_NODES_MAP = new Map();

export function App() {
  const [timeline, setTimeline] = useState<ReplayTimeline | null>(null);
  const [traceFileName, setTraceFileName] = useState<string | null>(null);
  const [parseErrors, setParseErrors] = useState<string[]>([]);

  const [topology, setTopology] = useState<TopologyConfig | null>(null);
  const [topologyFileName, setTopologyFileName] = useState<string | null>(null);
  const [topologyError, setTopologyError] = useState<string | null>(null);

  const [currentNs, setCurrentNs] = useState<bigint>(0n);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(0.25);
  const [selection, setSelection] = useState<Selection>(null);
  const [isDragging, setIsDragging] = useState(false);

  const lastRafTsRef = useRef<number | null>(null);

  const bounds = useMemo(
    () =>
      timeline
        ? getTimelineBounds(timeline)
        : { minNs: 0n, maxNs: 0n, durationNs: 0n },
    [timeline]
  );

  // Pure ReplayEngine call — no duplicated reduction logic in UI
  const frame: ReplayFrame | null = useMemo(() => {
    if (!timeline) return null;
    return computeStateAt(timeline, currentNs);
  }, [timeline, currentNs]);

  // Stable sorted universe of all node IDs in the trace so ghost nodes never jump while scrubbing
  const stableNodeIds = useMemo(() => {
    if (!timeline) return [];
    const ids = new Set<string>();
    for (const item of timeline.events) {
      ids.add(item.raw.source);
      if (item.raw.target !== undefined) {
        ids.add(item.raw.target);
      }
    }
    return Array.from(ids);
  }, [timeline]);

  const layout = useMemo(
    () => computeGraphLayout(topology, stableNodeIds, frame?.nodes ?? EMPTY_NODES_MAP),
    [topology, stableNodeIds, frame]
  );

  const ghostNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of layout.nodes) {
      if (node.isGhost) ids.add(node.id);
    }
    return ids;
  }, [layout.nodes]);

  const loadTraceText = useCallback((text: string, name: string) => {
    const parsed = parseJsonlEvents(text);
    setParseErrors(parsed.errors);
    setTraceFileName(name);
    setIsPlaying(false);
    setSelection(null);

    if (parsed.events.length === 0) {
      setTimeline(null);
      setCurrentNs(0n);
      return;
    }

    const nextTimeline = normalizeEvents(parsed.events);
    const nextBounds = getTimelineBounds(nextTimeline);
    setTimeline(nextTimeline);
    setCurrentNs(nextBounds.minNs);
  }, []);

  const loadTopologyText = useCallback((text: string, name: string) => {
    const parsed = parseTopologyJson(text);
    if (parsed.error) {
      setTopologyError(parsed.error);
      return;
    }
    setTopologyError(null);
    setTopology(parsed.topology);
    setTopologyFileName(name);
  }, []);

  const handleLoadTraceFile = useCallback(
    (file: File) => {
      void file.text().then((text) => loadTraceText(text, file.name));
    },
    [loadTraceText]
  );

  const handleLoadTopologyFile = useCallback(
    (file: File) => {
      void file.text().then((text) => loadTopologyText(text, file.name));
    },
    [loadTopologyText]
  );

  const handleLoadExampleTopology = useCallback(() => {
    loadTopologyText(exampleTopologyRaw, 'examples/frameflow.topology.json');
  }, [loadTopologyText]);

  const handleClearTopology = useCallback(() => {
    setTopology(null);
    setTopologyFileName(null);
    setTopologyError(null);
  }, []);

  const handleSeekNs = useCallback(
    (targetNs: bigint) => {
      setCurrentNs(clampNs(targetNs, bounds.minNs, bounds.maxNs));
    },
    [bounds.minNs, bounds.maxNs]
  );

  const handleTogglePlay = useCallback(() => {
    if (!timeline || timeline.events.length === 0) return;
    setIsPlaying((prev) => {
      if (!prev && currentNs >= bounds.maxNs) {
        setCurrentNs(bounds.minNs);
      }
      return !prev;
    });
  }, [timeline, currentNs, bounds.minNs, bounds.maxNs]);

  const handleStepPrev = useCallback(() => {
    if (!timeline || timeline.events.length === 0) return;
    setIsPlaying(false);
    for (let i = timeline.events.length - 1; i >= 0; i--) {
      const item = timeline.events[i];
      if (item && item.tsNs < currentNs) {
        setCurrentNs(item.tsNs);
        return;
      }
    }
    setCurrentNs(bounds.minNs);
  }, [timeline, currentNs, bounds.minNs]);

  const handleStepNext = useCallback(() => {
    if (!timeline || timeline.events.length === 0) return;
    setIsPlaying(false);
    for (let i = 0; i < timeline.events.length; i++) {
      const item = timeline.events[i];
      if (item && item.tsNs > currentNs) {
        setCurrentNs(item.tsNs);
        return;
      }
    }
    setCurrentNs(bounds.maxNs);
  }, [timeline, currentNs, bounds.maxNs]);

  // Playback RAF loop with strict BigInt progression
  useEffect(() => {
    if (!isPlaying || !timeline || bounds.durationNs <= 0n) {
      lastRafTsRef.current = null;
      return;
    }

    let rafId = 0;

    const tick = (now: number) => {
      const prevNow = lastRafTsRef.current;
      lastRafTsRef.current = now;

      if (prevNow !== null) {
        const deltaMs = now - prevNow;
        setCurrentNs((prevNs) => {
          const nextNs = advanceNsByDeltaMs(prevNs, deltaMs, speed, bounds.minNs, bounds.maxNs);
          if (nextNs >= bounds.maxNs) {
            setIsPlaying(false);
          }
          return nextNs;
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      lastRafTsRef.current = null;
    };
  }, [isPlaying, timeline, speed, bounds.minNs, bounds.maxNs, bounds.durationNs]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        handleTogglePlay();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        handleStepPrev();
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        handleStepNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleStepPrev, handleStepNext]);

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget === event.target) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);

    const files = Array.from(event.dataTransfer.files);
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson')) {
        handleLoadTraceFile(file);
      } else if (lower.endsWith('.json')) {
        handleLoadTopologyFile(file);
      }
    }
  };

  return (
    <div
      className={`app-shell${isDragging ? ' is-dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <Toolbar
        traceFileName={traceFileName}
        eventCount={timeline?.events.length ?? 0}
        topology={topology}
        topologyFileName={topologyFileName}
        ghostCount={layout.ghostCount}
        parseErrors={parseErrors}
        topologyError={topologyError}
        onLoadTraceFile={handleLoadTraceFile}
        onLoadTopologyFile={handleLoadTopologyFile}
        onLoadExampleTopology={handleLoadExampleTopology}
        onClearTopology={handleClearTopology}
      />

      <main className="workspace">
        <TopologyGraph
          layout={layout}
          frame={frame}
          hasTimeline={timeline !== null && timeline.events.length > 0}
          selection={selection}
          onSelect={setSelection}
        />
        <InspectorPanel
          frame={frame}
          selection={selection}
          ghostNodeIds={ghostNodeIds}
        />
      </main>

      <TimelineScrubber
        timeline={timeline}
        bounds={bounds}
        currentNs={currentNs}
        isPlaying={isPlaying}
        speed={speed}
        onTogglePlay={handleTogglePlay}
        onSetSpeed={setSpeed}
        onSeekNs={handleSeekNs}
        onStepPrev={handleStepPrev}
        onStepNext={handleStepNext}
      />
    </div>
  );
}
