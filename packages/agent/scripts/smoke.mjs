import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ActiveFrameflowClient,
  NoopFrameflowClient,
  createFrameflowClient,
  resolveConfigFromEnv,
  runWithContext,
} from '../dist/index.js';

const tempDir = mkdtempSync(join(tmpdir(), 'frameflow-smoke-'));
const noopOut = join(tempDir, 'noop-traces.jsonl');
const activeOut = join(tempDir, 'active-traces.jsonl');

const savedEnv = {
  FRAMEFLOW_ENABLED: process.env.FRAMEFLOW_ENABLED,
  FRAMEFLOW_OUT: process.env.FRAMEFLOW_OUT,
  FRAMEFLOW_PRODUCER_ID: process.env.FRAMEFLOW_PRODUCER_ID,
  FRAMEFLOW_FLUSH_MS: process.env.FRAMEFLOW_FLUSH_MS,
};

function restoreEnv() {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

async function runNoopScenario() {
  process.env.FRAMEFLOW_ENABLED = '0';
  process.env.FRAMEFLOW_OUT = noopOut;
  process.env.FRAMEFLOW_PRODUCER_ID = 'smoke-noop';
  process.env.FRAMEFLOW_FLUSH_MS = '50';

  const config = resolveConfigFromEnv();
  assert.equal(config.enabled, false, 'Expected FRAMEFLOW_ENABLED=0 to disable tracing');

  const client = createFrameflowClient();
  assert.ok(client instanceof NoopFrameflowClient, 'Expected NoopFrameflowClient when disabled');

  const result = await client.trace('noop.parent', async (ctx) => {
    assert.equal(ctx, undefined, 'Expected undefined context in NoopFrameflowClient.trace');
    client.emitEvent({
      source: 'noop.parent',
      status: 'SUCCESS',
      meta: { skipped: true },
    });

    const headers = client.inject({ 'x-custom': '1' });
    const extracted = client.extract(headers);
    assert.deepEqual(extracted, {}, 'Expected empty extracted context without active trace');
    return 'ok';
  });

  assert.equal(result, 'ok');
  await client.shutdown();
  assert.equal(
    existsSync(noopOut),
    false,
    `Expected no output file to be created when FRAMEFLOW_ENABLED=0, found: ${noopOut}`
  );
}

async function runActiveScenario() {
  const producerId = 'smoke-producer';
  process.env.FRAMEFLOW_ENABLED = '1';
  process.env.FRAMEFLOW_OUT = activeOut;
  process.env.FRAMEFLOW_PRODUCER_ID = producerId;
  process.env.FRAMEFLOW_FLUSH_MS = '50';

  const config = resolveConfigFromEnv();
  assert.equal(config.enabled, true, 'Expected FRAMEFLOW_ENABLED=1 to enable tracing');

  const client = createFrameflowClient();
  assert.ok(client instanceof ActiveFrameflowClient, 'Expected ActiveFrameflowClient when enabled');

  let parentCtx;
  let childCtx;
  let remoteCtx;

  await client.trace('gateway.handleOrder', async (ctx) => {
    assert.ok(ctx, 'Expected active parent context');
    parentCtx = ctx;

    // Nested local child span
    await client.trace('order.validate', async (nestedCtx) => {
      assert.ok(nestedCtx, 'Expected active child context');
      childCtx = nestedCtx;
      assert.equal(childCtx.traceId, parentCtx.traceId, 'Child traceId must match parent');
      assert.equal(childCtx.parentSpanId, parentCtx.spanId, 'Child parentSpanId must match parent spanId');
    });

    // Simulate cross-service propagation via inject/extract + runWithContext
    const carrier = client.inject({}, parentCtx);
    assert.equal(carrier['x-trace-id'], parentCtx.traceId);
    assert.equal(carrier['x-span-id'], parentCtx.spanId);
    assert.ok(typeof carrier.traceparent === 'string', 'Expected W3C traceparent header');

    const extracted = client.extract(carrier);
    assert.equal(extracted.traceId, parentCtx.traceId, 'Extracted traceId must match parent');
    assert.equal(extracted.spanId, parentCtx.spanId, 'Extracted spanId must match parent');

    await runWithContext(
      {
        traceId: extracted.traceId,
        spanId: extracted.spanId,
        ...(extracted.correlationId !== undefined ? { correlationId: extracted.correlationId } : {}),
      },
      async () => {
        await client.trace('worker.processPayment', async (workerCtx) => {
          assert.ok(workerCtx, 'Expected active remote worker context');
          remoteCtx = workerCtx;
          assert.equal(remoteCtx.traceId, parentCtx.traceId, 'Remote traceId must match parent');
          assert.equal(remoteCtx.parentSpanId, parentCtx.spanId, 'Remote parentSpanId must match parent spanId');

          client.emitEvent({
            source: 'worker.processPayment',
            target: 'payment-api',
            kind: 'service',
            status: 'RETRY',
            meta: { attempt: 1, backoffMs: 50, cbState: 'CLOSED' },
          });
        });
      }
    );
  });

  await client.shutdown();
  assert.equal(existsSync(activeOut), true, `Expected NDJSON output file to exist at ${activeOut}`);

  const raw = readFileSync(activeOut, 'utf8');
  const lines = raw.split(/\r?\n/).filter((line) => line.length > 0);
  assert.ok(lines.length >= 4, `Expected at least 4 NDJSON lines, got ${lines.length}`);

  const events = lines.map((line, idx) => {
    try {
      return JSON.parse(line);
    } catch (error) {
      assert.fail(`Line ${idx + 1} is not valid JSON: ${error.message}\nContent: ${line}`);
    }
  });

  let prevTimestampNs = null;
  const seqByProducer = new Map();

  for (let i = 0; i < events.length; i++) {
    const event = events[i];

    assert.equal(typeof event.producerId, 'string', `Event ${i} missing producerId`);
    assert.equal(event.producerId, producerId, `Event ${i} unexpected producerId`);

    // Monotonic seq per producerId without gaps: 1, 2, 3...
    const expectedSeq = (seqByProducer.get(event.producerId) ?? 0) + 1;
    assert.equal(event.seq, expectedSeq, `Event ${i} expected seq ${expectedSeq}, got ${event.seq}`);
    seqByProducer.set(event.producerId, expectedSeq);

    // Strictly increasing BigInt timestampNs
    assert.equal(typeof event.timestampNs, 'string', `Event ${i} timestampNs must be a string`);
    const currentTimestampNs = BigInt(event.timestampNs);
    if (prevTimestampNs !== null) {
      assert.ok(
        currentTimestampNs > prevTimestampNs,
        `Event ${i} timestampNs (${currentTimestampNs}) must be strictly greater than previous (${prevTimestampNs})`
      );
    }
    prevTimestampNs = currentTimestampNs;

    // Valid positive wallTimeMs
    assert.equal(typeof event.wallTimeMs, 'number', `Event ${i} wallTimeMs must be a number`);
    assert.ok(
      Number.isFinite(event.wallTimeMs) && event.wallTimeMs > 0,
      `Event ${i} wallTimeMs must be positive and finite, got ${event.wallTimeMs}`
    );

    // Shared traceId across all spans/events
    assert.equal(event.traceId, parentCtx.traceId, `Event ${i} traceId must match parent traceId`);
  }

  const parentEvent = events.find((e) => e.source === 'gateway.handleOrder' && e.status === 'SUCCESS');
  const childEvent = events.find((e) => e.source === 'order.validate' && e.status === 'SUCCESS');
  const remoteEvent = events.find((e) => e.source === 'worker.processPayment' && e.status === 'SUCCESS');
  const retryEvent = events.find((e) => e.status === 'RETRY');

  assert.ok(parentEvent, 'Expected parent SUCCESS event');
  assert.ok(childEvent, 'Expected child SUCCESS event');
  assert.ok(remoteEvent, 'Expected remote worker SUCCESS event');
  assert.ok(retryEvent, 'Expected at least one RETRY event');

  assert.equal(parentEvent.spanId, parentCtx.spanId, 'Parent event spanId mismatch');
  assert.equal(childEvent.spanId, childCtx.spanId, 'Child event spanId mismatch');
  assert.equal(childEvent.parentSpanId, parentEvent.spanId, 'Child parentSpanId must equal parent spanId');
  assert.equal(remoteEvent.spanId, remoteCtx.spanId, 'Remote event spanId mismatch');
  assert.equal(remoteEvent.parentSpanId, parentEvent.spanId, 'Remote parentSpanId must equal parent spanId');
  assert.equal(retryEvent.spanId, remoteCtx.spanId, 'Retry event spanId must match worker spanId');
  assert.equal(retryEvent.parentSpanId, parentEvent.spanId, 'Retry parentSpanId must equal parent spanId');
  assert.ok(retryEvent.meta && typeof retryEvent.meta === 'object', 'Retry event must include meta object');
  assert.equal(retryEvent.meta.attempt, 1, 'Retry event meta.attempt mismatch');
  assert.equal(retryEvent.meta.backoffMs, 50, 'Retry event meta.backoffMs mismatch');

  console.log(
    `Smoke test passed: noop file omitted, ${events.length} NDJSON events validated (traceId=${parentCtx.traceId}).`
  );
}

try {
  await runNoopScenario();
  await runActiveScenario();
} finally {
  restoreEnv();
  rmSync(tempDir, { recursive: true, force: true });
}
