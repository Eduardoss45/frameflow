import type { EventStatus, NodeKind, TraceEvent } from '@eduardoss45/frameflow-agent';
import type { ParsedJsonlResult, ParsedTopologyResult, TopologyNode } from '../types.js';
import type { ParseErrorDescriptor } from './i18n.js';

const VALID_STATUSES = new Set<EventStatus>(['START', 'SUCCESS', 'RETRY', 'ERROR', 'TIMEOUT']);

const VALID_KINDS = new Set<NodeKind>([
  'service',
  'gateway',
  'queue',
  'topic',
  'db',
  'cache',
  'lock',
  'dlq',
  'store',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isValidBigIntString(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) return false;
  try {
    BigInt(value);
    return true;
  } catch {
    return false;
  }
}

function isTopologyShape(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value['version'] === 'number' &&
    Array.isArray(value['nodes'])
  );
}

function looksLikeNdjson(text: string): boolean {
  const nonEmpty = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (nonEmpty.length < 2) return false;

  let jsonObjects = 0;
  for (const line of nonEmpty.slice(0, 5)) {
    try {
      const parsed: unknown = JSON.parse(line);
      if (isRecord(parsed)) {
        jsonObjects++;
      }
    } catch {
      return false;
    }
  }
  return jsonObjects >= 2;
}

export function parseJsonlEvents(text: string): ParsedJsonlResult {
  const trimmed = text.trim();
  const nonEmptyLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  // Detect multi-line JSON (such as topology.json) mistakenly loaded in the .jsonl picker
  if (nonEmptyLines.length > 1 && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
    try {
      const wholeParsed: unknown = JSON.parse(trimmed);
      const fatalError: ParseErrorDescriptor = isTopologyShape(wholeParsed)
        ? { code: 'jsonl_looks_like_topology' }
        : { code: 'jsonl_looks_like_multiline_json' };
      return { events: [], errors: [], fatalError, lineCount: nonEmptyLines.length };
    } catch {
      // Not a single valid JSON document — proceed with line-by-line NDJSON parsing
    }
  }

  const lines = text.split(/\r?\n/);
  const events: TraceEvent[] = [];
  const errors: ParseErrorDescriptor[] = [];
  let nonEmptyCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? '';
    if (line.length === 0) continue;
    nonEmptyCount++;
    const lineNumber = i + 1;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'JSON inválido';
      errors.push({ code: 'jsonl_line_invalid_json', line: lineNumber, detail });
      continue;
    }

    if (!isRecord(parsed)) {
      errors.push({ code: 'jsonl_line_not_object', line: lineNumber });
      continue;
    }

    // Single-line topology JSON dropped into the .jsonl loader
    if (nonEmptyLines.length === 1 && isTopologyShape(parsed)) {
      return {
        events: [],
        errors: [],
        fatalError: { code: 'jsonl_looks_like_topology' },
        lineCount: 1,
      };
    }

    const {
      producerId,
      seq,
      traceId,
      spanId,
      parentSpanId,
      causationId,
      correlationId,
      source,
      target,
      kind,
      status,
      wallTimeMs,
      timestampNs,
      durationMs,
      meta,
    } = parsed;

    if (!isNonEmptyString(producerId)) {
      errors.push({ code: 'jsonl_line_invalid_field', line: lineNumber, field: 'producerId' });
      continue;
    }
    if (typeof seq !== 'number' || !Number.isFinite(seq)) {
      errors.push({ code: 'jsonl_line_invalid_field', line: lineNumber, field: 'seq' });
      continue;
    }
    if (!isNonEmptyString(traceId)) {
      errors.push({ code: 'jsonl_line_invalid_field', line: lineNumber, field: 'traceId' });
      continue;
    }
    if (!isNonEmptyString(spanId)) {
      errors.push({ code: 'jsonl_line_invalid_field', line: lineNumber, field: 'spanId' });
      continue;
    }
    if (!isNonEmptyString(source)) {
      errors.push({ code: 'jsonl_line_invalid_field', line: lineNumber, field: 'source' });
      continue;
    }
    if (typeof status !== 'string' || !VALID_STATUSES.has(status as EventStatus)) {
      errors.push({ code: 'jsonl_line_invalid_status', line: lineNumber, status: String(status) });
      continue;
    }
    if (typeof wallTimeMs !== 'number' || !Number.isFinite(wallTimeMs)) {
      errors.push({ code: 'jsonl_line_invalid_field', line: lineNumber, field: 'wallTimeMs' });
      continue;
    }
    if (!isValidBigIntString(timestampNs)) {
      errors.push({ code: 'jsonl_line_invalid_timestamp', line: lineNumber });
      continue;
    }

    const event: TraceEvent = {
      producerId,
      seq,
      traceId,
      spanId,
      source,
      status: status as EventStatus,
      wallTimeMs,
      timestampNs,
      ...(typeof parentSpanId === 'string' ? { parentSpanId } : {}),
      ...(typeof causationId === 'string' ? { causationId } : {}),
      ...(typeof correlationId === 'string' ? { correlationId } : {}),
      ...(typeof target === 'string' ? { target } : {}),
      ...(typeof kind === 'string' && VALID_KINDS.has(kind as NodeKind)
        ? { kind: kind as NodeKind }
        : {}),
      ...(typeof durationMs === 'number' && Number.isFinite(durationMs) ? { durationMs } : {}),
      ...(isRecord(meta) ? { meta } : {}),
    };

    events.push(event);
  }

  return { events, errors, fatalError: null, lineCount: nonEmptyCount };
}

export function parseTopologyJson(text: string): ParsedTopologyResult {
  if (looksLikeNdjson(text)) {
    return { topology: null, error: { code: 'topology_looks_like_ndjson' } };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'JSON inválido';
    return { topology: null, error: { code: 'topology_invalid_json', detail } };
  }

  if (Array.isArray(parsed)) {
    const looksLikeTraceArray =
      parsed.length > 0 &&
      isRecord(parsed[0]) &&
      typeof parsed[0]['timestampNs'] === 'string' &&
      typeof parsed[0]['spanId'] === 'string';
    return {
      topology: null,
      error: { code: looksLikeTraceArray ? 'topology_looks_like_ndjson' : 'topology_not_object' },
    };
  }

  if (!isRecord(parsed)) {
    return { topology: null, error: { code: 'topology_not_object' } };
  }

  // Single-line trace event mistakenly passed to the topology loader
  if (
    typeof parsed['timestampNs'] === 'string' &&
    typeof parsed['spanId'] === 'string' &&
    typeof parsed['producerId'] === 'string' &&
    !('nodes' in parsed)
  ) {
    return { topology: null, error: { code: 'topology_looks_like_ndjson' } };
  }

  const { version, nodes } = parsed;
  if (typeof version !== 'number' || !Number.isFinite(version)) {
    return { topology: null, error: { code: 'topology_invalid_version' } };
  }
  if (!Array.isArray(nodes)) {
    return { topology: null, error: { code: 'topology_invalid_nodes' } };
  }

  const validNodes: TopologyNode[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < nodes.length; i++) {
    const rawNode: unknown = nodes[i];
    if (!isRecord(rawNode)) {
      return { topology: null, error: { code: 'topology_node_not_object', index: i } };
    }
    const { id, label, kind, x, y } = rawNode;
    if (!isNonEmptyString(id)) {
      return { topology: null, error: { code: 'topology_node_invalid_id', index: i } };
    }
    if (seenIds.has(id)) {
      return { topology: null, error: { code: 'topology_node_duplicate_id', index: i, id } };
    }
    if (!isNonEmptyString(label)) {
      return { topology: null, error: { code: 'topology_node_invalid_label', index: i, id } };
    }
    if (typeof x !== 'number' || !Number.isFinite(x)) {
      return {
        topology: null,
        error: { code: 'topology_node_invalid_coord', index: i, id, axis: 'x' },
      };
    }
    if (typeof y !== 'number' || !Number.isFinite(y)) {
      return {
        topology: null,
        error: { code: 'topology_node_invalid_coord', index: i, id, axis: 'y' },
      };
    }

    seenIds.add(id);
    validNodes.push({
      id,
      label,
      x,
      y,
      ...(typeof kind === 'string' && VALID_KINDS.has(kind as NodeKind)
        ? { kind: kind as NodeKind }
        : {}),
    });
  }

  return {
    topology: { version, nodes: validNodes },
    error: null,
  };
}
