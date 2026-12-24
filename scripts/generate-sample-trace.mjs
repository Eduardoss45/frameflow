import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createChildContext,
  createFrameflowClient,
  runWithContext,
} from '../packages/agent/dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

function resolveOutputPath(argv) {
  const outFlagIndex = argv.indexOf('--out');
  if (outFlagIndex !== -1 && argv[outFlagIndex + 1]) {
    return resolve(process.cwd(), argv[outFlagIndex + 1]);
  }
  const positional = argv.find((arg) => !arg.startsWith('-'));
  if (positional) {
    return resolve(process.cwd(), positional);
  }
  if (process.env.FRAMEFLOW_OUT) {
    return resolve(process.cwd(), process.env.FRAMEFLOW_OUT);
  }
  return resolve(repoRoot, 'examples/frameflow-order-flow.jsonl');
}

function sleep(ms) {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms);
  });
}

function elapsedMs(startNs) {
  return Number(process.hrtime.bigint() - startNs) / 1_000_000;
}

function loadTopologyNodeIds() {
  const topoPath = resolve(repoRoot, 'examples/frameflow.topology.json');
  if (!existsSync(topoPath)) return new Set();
  const parsed = JSON.parse(readFileSync(topoPath, 'utf8'));
  return new Set((parsed.nodes ?? []).map((node) => node.id));
}

async function generateTrace(outputPath) {
  mkdirSync(dirname(outputPath), { recursive: true });
  rmSync(outputPath, { force: true });

  const producerId = process.env.FRAMEFLOW_PRODUCER_ID ?? 'order-platform-sample';
  const correlationId = 'order-9042';

  const client = createFrameflowClient({
    enabled: true,
    outputPath,
    producerId,
    flushIntervalMs: 50,
    maxBatchSize: 100,
    bufferCapacity: 1024,
    dropPolicy: 'drop-oldest',
  });

  const gatewayCtx = createChildContext();
  gatewayCtx.correlationId = correlationId;

  await runWithContext(gatewayCtx, async () => {
    const gatewayStart = process.hrtime.bigint();
    client.emitEvent({
      source: 'api-gateway',
      target: 'order-service',
      kind: 'gateway',
      status: 'START',
      context: gatewayCtx,
      meta: { method: 'POST', path: '/orders', correlationId },
    });

    await sleep(12);

    // Propagate HTTP headers from api-gateway to order-service
    const gatewayHeaders = client.inject({ 'content-type': 'application/json' }, gatewayCtx);
    const extractedOrder = client.extract(gatewayHeaders);
    const orderBaseCtx = {
      traceId: extractedOrder.traceId,
      spanId: extractedOrder.spanId,
      ...(extractedOrder.correlationId !== undefined
        ? { correlationId: extractedOrder.correlationId }
        : {}),
    };

    await runWithContext(orderBaseCtx, async () => {
      const orderCtx = createChildContext(orderBaseCtx, { causationId: gatewayCtx.spanId });
      const orderStart = process.hrtime.bigint();

      client.emitEvent({
        source: 'order-service',
        kind: 'service',
        status: 'START',
        context: orderCtx,
        meta: { orderId: correlationId, sku: 'sku-42', amountCents: 14900 },
      });

      await sleep(10);

      // Parallel spans anchored on order-service (activeCount > 1)
      const cacheBranch = (async () => {
        const cacheCtx = createChildContext(orderCtx, { causationId: orderCtx.spanId });
        const cacheStart = process.hrtime.bigint();

        client.emitEvent({
          source: 'order-service',
          target: 'redis-cache',
          kind: 'service',
          status: 'START',
          context: cacheCtx,
          meta: { key: 'pricing:sku-42' },
        });

        const redisCtx = createChildContext(cacheCtx, { causationId: cacheCtx.spanId });
        client.emitEvent({
          source: 'redis-cache',
          kind: 'cache',
          status: 'START',
          context: redisCtx,
          meta: { key: 'pricing:sku-42' },
        });

        await sleep(22);

        client.emitEvent({
          source: 'redis-cache',
          kind: 'cache',
          status: 'SUCCESS',
          durationMs: elapsedMs(cacheStart),
          context: redisCtx,
          meta: { cacheHit: true, key: 'pricing:sku-42', ttlSeconds: 300 },
        });

        client.emitEvent({
          source: 'order-service',
          target: 'redis-cache',
          kind: 'service',
          status: 'SUCCESS',
          durationMs: elapsedMs(cacheStart),
          context: cacheCtx,
          meta: { cacheHit: true },
        });
      })();

      // Parallel branch to a ghost node (fraud-worker is NOT in examples/frameflow.topology.json)
      const fraudBranch = (async () => {
        const fraudCallCtx = createChildContext(orderCtx, { causationId: orderCtx.spanId });
        const fraudStart = process.hrtime.bigint();

        client.emitEvent({
          source: 'order-service',
          target: 'fraud-worker',
          kind: 'service',
          status: 'START',
          context: fraudCallCtx,
          meta: { check: 'risk-score', orderId: correlationId },
        });

        // Cross-boundary propagation via inject / extract / runWithContext
        const rpcHeaders = client.inject({ 'x-rpc-service': 'fraud-worker' }, fraudCallCtx);
        const extractedFraud = client.extract(rpcHeaders);

        await runWithContext(
          {
            traceId: extractedFraud.traceId,
            spanId: extractedFraud.spanId,
            ...(extractedFraud.correlationId !== undefined
              ? { correlationId: extractedFraud.correlationId }
              : {}),
          },
          async () => {
            const workerCtx = createChildContext(
              {
                traceId: extractedFraud.traceId,
                spanId: extractedFraud.spanId,
                ...(extractedFraud.correlationId !== undefined
                  ? { correlationId: extractedFraud.correlationId }
                  : {}),
              },
              { causationId: fraudCallCtx.spanId }
            );
            const workerStart = process.hrtime.bigint();

            client.emitEvent({
              source: 'fraud-worker',
              kind: 'service',
              status: 'START',
              context: workerCtx,
              meta: { model: 'fraud-v3', propagatedVia: 'traceparent' },
            });

            await sleep(16);

            // Simulated transient upstream timeout -> RETRY with attempt & backoffMs
            client.emitEvent({
              source: 'fraud-worker',
              kind: 'service',
              status: 'RETRY',
              context: workerCtx,
              meta: {
                attempt: 1,
                backoffMs: 40,
                jitterMs: 7,
                cbState: 'CLOSED',
                reason: 'scoring-backend-503',
              },
            });

            await sleep(40);

            client.emitEvent({
              source: 'fraud-worker',
              kind: 'service',
              status: 'SUCCESS',
              durationMs: elapsedMs(workerStart),
              context: workerCtx,
              meta: { riskScore: 0.12, approved: true, attempt: 2 },
            });
          }
        );

        client.emitEvent({
          source: 'order-service',
          target: 'fraud-worker',
          kind: 'service',
          status: 'SUCCESS',
          durationMs: elapsedMs(fraudStart),
          context: fraudCallCtx,
          meta: { approved: true },
        });
      })();

      // Third parallel branch: persist order in PostgreSQL
      const dbBranch = (async () => {
        const dbCtx = createChildContext(orderCtx, { causationId: orderCtx.spanId });
        const dbStart = process.hrtime.bigint();

        client.emitEvent({
          source: 'order-service',
          target: 'postgres-db',
          kind: 'service',
          status: 'START',
          context: dbCtx,
          meta: { operation: 'INSERT orders', poolActive: 3 },
        });

        const postgresCtx = createChildContext(dbCtx, { causationId: dbCtx.spanId });
        client.emitEvent({
          source: 'postgres-db',
          kind: 'db',
          status: 'START',
          context: postgresCtx,
          meta: { operation: 'INSERT orders', poolActive: 3 },
        });

        await sleep(30);

        client.emitEvent({
          source: 'postgres-db',
          kind: 'db',
          status: 'SUCCESS',
          durationMs: elapsedMs(dbStart),
          context: postgresCtx,
          meta: {
            rowsAffected: 1,
            poolWaitMs: 2.4,
            lockWaitMs: 0.9,
            table: 'orders',
          },
        });

        client.emitEvent({
          source: 'order-service',
          target: 'postgres-db',
          kind: 'service',
          status: 'SUCCESS',
          durationMs: elapsedMs(dbStart),
          context: dbCtx,
          meta: { committed: true },
        });
      })();

      await Promise.all([cacheBranch, fraudBranch, dbBranch]);

      // Publish payment command to queue with explicit inject/extract propagation
      const publishCtx = createChildContext(orderCtx, { causationId: orderCtx.spanId });
      const publishStart = process.hrtime.bigint();

      client.emitEvent({
        source: 'order-service',
        target: 'payment-queue',
        kind: 'service',
        status: 'START',
        context: publishCtx,
        meta: {
          topic: 'payments.requested',
          idempotencyKey: `idem-${correlationId}`,
          deduped: false,
        },
      });

      const messageHeaders = client.inject({ 'x-message-type': 'PaymentRequested' }, publishCtx);
      const extractedQueue = client.extract(messageHeaders);

      await sleep(14);

      await runWithContext(
        {
          traceId: extractedQueue.traceId,
          spanId: extractedQueue.spanId,
          ...(extractedQueue.correlationId !== undefined
            ? { correlationId: extractedQueue.correlationId }
            : {}),
        },
        async () => {
          const queueCtx = createChildContext(
            {
              traceId: extractedQueue.traceId,
              spanId: extractedQueue.spanId,
              ...(extractedQueue.correlationId !== undefined
                ? { correlationId: extractedQueue.correlationId }
                : {}),
            },
            { causationId: publishCtx.spanId }
          );
          const queueStart = process.hrtime.bigint();

          client.emitEvent({
            source: 'payment-queue',
            kind: 'queue',
            status: 'START',
            context: queueCtx,
            meta: { queue: 'payment-queue', partition: 1 },
          });

          await sleep(18);

          client.emitEvent({
            source: 'payment-queue',
            kind: 'queue',
            status: 'SUCCESS',
            durationMs: elapsedMs(queueStart),
            context: queueCtx,
            meta: { enqueued: true, idempotencyKey: `idem-${correlationId}` },
          });
        }
      );

      client.emitEvent({
        source: 'order-service',
        target: 'payment-queue',
        kind: 'service',
        status: 'SUCCESS',
        durationMs: elapsedMs(publishStart),
        context: publishCtx,
        meta: { published: true },
      });

      client.emitEvent({
        source: 'order-service',
        kind: 'service',
        status: 'SUCCESS',
        durationMs: elapsedMs(orderStart),
        context: orderCtx,
        meta: { orderId: correlationId, state: 'PAYMENT_QUEUED' },
      });
    });

    await sleep(8);

    client.emitEvent({
      source: 'api-gateway',
      target: 'order-service',
      kind: 'gateway',
      status: 'SUCCESS',
      durationMs: elapsedMs(gatewayStart),
      context: gatewayCtx,
      meta: { httpStatus: 202, orderId: correlationId },
    });
  });

  await client.flush();
  await client.shutdown();

  return { traceId: gatewayCtx.traceId, correlationId, producerId };
}

function validateTraceFile(filePath, topologyNodeIds) {
  const raw = readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) {
    throw new Error(`Arquivo vazio: ${filePath}`);
  }

  const events = lines.map((line, index) => {
    try {
      return JSON.parse(line);
    } catch (error) {
      throw new Error(`Linha ${index + 1} não é JSON válido: ${error.message}`);
    }
  });

  const validStatuses = new Set(['START', 'SUCCESS', 'RETRY', 'ERROR', 'TIMEOUT']);
  const lastSeqByProducer = new Map();
  let prevTsNs = null;

  const statusCounts = new Map();
  const nodeIds = new Set();
  const activeSpansByNode = new Map();
  const spanOrigin = new Map();
  let maxConcurrentAtNode = 0;
  let maxConcurrentNode = '';
  let retryWithMetaCount = 0;
  const traceIds = new Set();

  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    const lineNo = i + 1;

    if (typeof event.producerId !== 'string' || event.producerId.length === 0) {
      throw new Error(`Linha ${lineNo}: producerId inválido.`);
    }
    if (typeof event.seq !== 'number' || !Number.isInteger(event.seq)) {
      throw new Error(`Linha ${lineNo}: seq inválido.`);
    }
    const expectedSeq = (lastSeqByProducer.get(event.producerId) ?? 0) + 1;
    if (event.seq !== expectedSeq) {
      throw new Error(
        `Linha ${lineNo}: seq não monotônico para ${event.producerId} (esperado ${expectedSeq}, obtido ${event.seq}).`
      );
    }
    lastSeqByProducer.set(event.producerId, event.seq);

    if (typeof event.timestampNs !== 'string') {
      throw new Error(`Linha ${lineNo}: timestampNs deve ser string.`);
    }
    let tsNs;
    try {
      tsNs = BigInt(event.timestampNs);
    } catch {
      throw new Error(`Linha ${lineNo}: timestampNs não é BigInt válido (${event.timestampNs}).`);
    }
    if (prevTsNs !== null && tsNs < prevTsNs) {
      throw new Error(`Linha ${lineNo}: timestampNs regressivo (${tsNs} < ${prevTsNs}).`);
    }
    prevTsNs = tsNs;

    if (!validStatuses.has(event.status)) {
      throw new Error(`Linha ${lineNo}: status inválido (${event.status}).`);
    }
    if (typeof event.source !== 'string' || event.source.length === 0) {
      throw new Error(`Linha ${lineNo}: source inválido.`);
    }

    traceIds.add(event.traceId);
    nodeIds.add(event.source);
    if (typeof event.target === 'string') nodeIds.add(event.target);

    statusCounts.set(event.status, (statusCounts.get(event.status) ?? 0) + 1);

    if (event.status === 'START' && !spanOrigin.has(event.spanId)) {
      spanOrigin.set(event.spanId, event.source);
      const nextCount = (activeSpansByNode.get(event.source) ?? 0) + 1;
      activeSpansByNode.set(event.source, nextCount);
      if (nextCount > maxConcurrentAtNode) {
        maxConcurrentAtNode = nextCount;
        maxConcurrentNode = event.source;
      }
    } else if (
      (event.status === 'SUCCESS' || event.status === 'ERROR' || event.status === 'TIMEOUT') &&
      spanOrigin.has(event.spanId)
    ) {
      const originNode = spanOrigin.get(event.spanId);
      spanOrigin.delete(event.spanId);
      activeSpansByNode.set(originNode, Math.max(0, (activeSpansByNode.get(originNode) ?? 0) - 1));
    } else if (
      event.status === 'RETRY' &&
      event.meta &&
      typeof event.meta.attempt === 'number' &&
      typeof event.meta.backoffMs === 'number'
    ) {
      retryWithMetaCount++;
    }
  }

  const ghostNodes = Array.from(nodeIds).filter((id) => !topologyNodeIds.has(id)).sort();
  if (maxConcurrentAtNode <= 1) {
    throw new Error(`Esperava concorrência (activeCount > 1), mas máximo foi ${maxConcurrentAtNode}.`);
  }
  if (retryWithMetaCount < 1) {
    throw new Error('Esperava ao menos 1 evento RETRY com meta.attempt e meta.backoffMs.');
  }
  if (ghostNodes.length < 1) {
    throw new Error('Esperava ao menos 1 nó fantasma fora de examples/frameflow.topology.json.');
  }

  return {
    lineCount: lines.length,
    traceCount: traceIds.size,
    statusCounts: Object.fromEntries(statusCounts.entries()),
    nodes: Array.from(nodeIds).sort(),
    ghostNodes,
    maxConcurrentAtNode,
    maxConcurrentNode,
    retryWithMetaCount,
    remainingOpenSpans: spanOrigin.size,
    minNs: BigInt(events[0].timestampNs),
    maxNs: BigInt(events[events.length - 1].timestampNs),
  };
}

const outputPath = resolveOutputPath(process.argv.slice(2));
const topologyNodeIds = loadTopologyNodeIds();
const meta = await generateTrace(outputPath);
const summary = validateTraceFile(outputPath, topologyNodeIds);
const durationMs = Number(summary.maxNs - summary.minNs) / 1_000_000;

console.log(`Trace NDJSON gerado e validado: ${outputPath}`);
console.log(`  producerId: ${meta.producerId}`);
console.log(`  traceId:    ${meta.traceId} (traces únicos: ${summary.traceCount})`);
console.log(`  linhas:     ${summary.lineCount}`);
console.log(`  duração:    ${durationMs.toFixed(2)} ms (${(summary.maxNs - summary.minNs).toString()}n)`);
console.log(`  status:     ${JSON.stringify(summary.statusCounts)}`);
console.log(`  nós:        ${summary.nodes.join(', ')}`);
console.log(`  ghost:      ${summary.ghostNodes.join(', ')}`);
console.log(
  `  concorrência máx.: activeCount=${summary.maxConcurrentAtNode} em "${summary.maxConcurrentNode}"`
);
console.log(`  retries c/ meta:   ${summary.retryWithMetaCount}`);
console.log(`  spans abertos fim: ${summary.remainingOpenSpans}`);
