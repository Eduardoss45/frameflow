import type { EventStatus, NodeKind, TraceEvent } from '@eduardoss45/frameflow-agent';
import type { ParsedJsonlResult, ParsedTopologyResult, TopologyNode } from '../types.js';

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

export function parseJsonlEvents(text: string): ParsedJsonlResult {
  const lines = text.split(/\r?\n/);
  const events: TraceEvent[] = [];
  const errors: string[] = [];
  let nonEmptyLines = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? '';
    if (line.length === 0) continue;
    nonEmptyLines++;
    const lineNumber = i + 1;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'JSON inválido';
      errors.push(`Linha ${lineNumber}: ${msg}`);
      continue;
    }

    if (!isRecord(parsed)) {
      errors.push(`Linha ${lineNumber}: esperado um objeto JSON.`);
      continue;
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
      errors.push(`Linha ${lineNumber}: campo "producerId" ausente ou inválido.`);
      continue;
    }
    if (typeof seq !== 'number' || !Number.isFinite(seq)) {
      errors.push(`Linha ${lineNumber}: campo "seq" ausente ou inválido.`);
      continue;
    }
    if (!isNonEmptyString(traceId)) {
      errors.push(`Linha ${lineNumber}: campo "traceId" ausente ou inválido.`);
      continue;
    }
    if (!isNonEmptyString(spanId)) {
      errors.push(`Linha ${lineNumber}: campo "spanId" ausente ou inválido.`);
      continue;
    }
    if (!isNonEmptyString(source)) {
      errors.push(`Linha ${lineNumber}: campo "source" ausente ou inválido.`);
      continue;
    }
    if (typeof status !== 'string' || !VALID_STATUSES.has(status as EventStatus)) {
      errors.push(`Linha ${lineNumber}: campo "status" inválido (${String(status)}).`);
      continue;
    }
    if (typeof wallTimeMs !== 'number' || !Number.isFinite(wallTimeMs)) {
      errors.push(`Linha ${lineNumber}: campo "wallTimeMs" ausente ou inválido.`);
      continue;
    }
    if (!isValidBigIntString(timestampNs)) {
      errors.push(`Linha ${lineNumber}: campo "timestampNs" deve ser uma string BigInt válida.`);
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

  return { events, errors, lineCount: nonEmptyLines };
}

export function parseTopologyJson(text: string): ParsedTopologyResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'JSON inválido';
    return { topology: null, error: `Falha ao ler topology.json: ${msg}` };
  }

  if (!isRecord(parsed)) {
    return { topology: null, error: 'topology.json deve ser um objeto JSON.' };
  }

  const { version, nodes } = parsed;
  if (typeof version !== 'number' || !Number.isFinite(version)) {
    return { topology: null, error: 'Campo "version" numérico é obrigatório em topology.json.' };
  }
  if (!Array.isArray(nodes)) {
    return { topology: null, error: 'Campo "nodes" deve ser um array em topology.json.' };
  }

  const validNodes: TopologyNode[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < nodes.length; i++) {
    const rawNode: unknown = nodes[i];
    if (!isRecord(rawNode)) {
      return { topology: null, error: `nodes[${i}] deve ser um objeto.` };
    }
    const { id, label, kind, x, y } = rawNode;
    if (!isNonEmptyString(id)) {
      return { topology: null, error: `nodes[${i}].id inválido.` };
    }
    if (seenIds.has(id)) {
      return { topology: null, error: `nodes[${i}].id duplicado: "${id}".` };
    }
    if (!isNonEmptyString(label)) {
      return { topology: null, error: `nodes[${i}].label inválido para "${id}".` };
    }
    if (typeof x !== 'number' || !Number.isFinite(x)) {
      return { topology: null, error: `nodes[${i}].x inválido para "${id}".` };
    }
    if (typeof y !== 'number' || !Number.isFinite(y)) {
      return { topology: null, error: `nodes[${i}].y inválido para "${id}".` };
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
