import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  ActiveFrameflowClient,
  DEFAULT_MAX_ERROR_MESSAGE_LENGTH,
  resolveConfigFromEnv,
} from '../dist/index.js';

function createTempOutput(prefix = 'frameflow-agent-test-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const outputPath = join(dir, 'traces.jsonl');
  return {
    dir,
    outputPath,
    cleanup() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function createClient(outputPath, overrides = {}) {
  return new ActiveFrameflowClient({
    enabled: true,
    outputPath,
    producerId: 'unit-test-producer',
    bufferCapacity: 64,
    dropPolicy: 'drop-oldest',
    flushIntervalMs: 0,
    maxBatchSize: 100,
    ...overrides,
  });
}

function readEvents(outputPath) {
  if (!existsSync(outputPath)) {
    return [];
  }
  const raw = readFileSync(outputPath, 'utf8');
  return raw
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line));
}

describe('ActiveFrameflowClient.emitEvent fail-safe', () => {
  it('never throws when buffer.push throws internally and does not advance seq', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath);

    try {
      const originalPush = client.buffer.push.bind(client.buffer);
      client.buffer.push = () => {
        throw new Error('simulated buffer failure');
      };

      assert.doesNotThrow(() => {
        client.emitEvent({ source: 'svc.a', status: 'START' });
      });

      // Restore working buffer and verify seq stayed contiguous (starts at 1)
      client.buffer.push = originalPush;
      client.emitEvent({ source: 'svc.a', status: 'SUCCESS' });

      await client.shutdown();
      const events = readEvents(tmp.outputPath);
      assert.equal(events.length, 1);
      assert.equal(events[0].seq, 1);
      assert.equal(events[0].status, 'SUCCESS');
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });

  it('never throws when input contains a throwing getter', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath);

    try {
      const poisonedInput = {
        source: 'svc.poison',
        status: 'START',
        get meta() {
          throw new Error('getter explosion');
        },
      };

      assert.doesNotThrow(() => {
        client.emitEvent(poisonedInput);
      });
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });

  it('never breaks traced application flow when buffer fails during trace()', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath);

    try {
      client.buffer.push = () => {
        throw new Error('simulated sink crash');
      };

      const syncValue = client.trace('op.sync', () => 42);
      assert.equal(syncValue, 42);

      const originalError = new Error('domain failure');
      await assert.rejects(
        () =>
          client.trace('op.async', async () => {
            throw originalError;
          }),
        (err) => err === originalError
      );
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });
});

describe('ActiveFrameflowClient.trace errorMessage safety', () => {
  it('truncates long error messages to the default maximum length and rethrows exact Error instance', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath);

    try {
      const longMessage = 'X'.repeat(DEFAULT_MAX_ERROR_MESSAGE_LENGTH + 200);
      const originalError = new TypeError(longMessage);

      let caught;
      try {
        client.trace('op.longError', () => {
          throw originalError;
        });
      } catch (err) {
        caught = err;
      }

      assert.equal(caught, originalError);
      await client.shutdown();

      const events = readEvents(tmp.outputPath);
      assert.equal(events.length, 1);
      assert.equal(events[0].status, 'ERROR');
      assert.equal(events[0].meta.errorName, 'TypeError');
      assert.equal(events[0].meta.errorMessage.length, DEFAULT_MAX_ERROR_MESSAGE_LENGTH);
      assert.ok(events[0].meta.errorMessage.endsWith('... [truncated]'));
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });

  it('respects custom maxErrorMessageLength including very small limits', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath, { maxErrorMessageLength: 10 });

    try {
      const originalError = new Error('abcdefghijklmnopqrstuvwxyz');
      assert.throws(
        () =>
          client.trace('op.smallLimit', () => {
            throw originalError;
          }),
        (err) => err === originalError
      );

      await client.shutdown();
      const events = readEvents(tmp.outputPath);
      assert.equal(events.length, 1);
      assert.equal(events[0].meta.errorMessage, 'abcdefghij');
      assert.equal(events[0].meta.errorMessage.length, 10);
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });

  it('omits errorMessage when captureErrorMessage is false while keeping errorName and original error', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath, { captureErrorMessage: false });

    try {
      const originalError = new RangeError('secret-token-12345');
      let caught;
      try {
        await client.trace('op.noMsg', async () => {
          throw originalError;
        });
      } catch (err) {
        caught = err;
      }

      assert.equal(caught, originalError);
      await client.shutdown();

      const events = readEvents(tmp.outputPath);
      assert.equal(events.length, 1);
      assert.equal(events[0].meta.errorName, 'RangeError');
      assert.equal('errorMessage' in events[0].meta, false);
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });

  it('applies custom sanitizeError hook and rethrows exact error instance', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath, {
      sanitizeError: (err) => {
        if (err instanceof Error) {
          return err.message.replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]');
        }
        return undefined;
      },
    });

    try {
      const originalError = new Error('Auth failed with Bearer super-secret-jwt');
      assert.throws(
        () =>
          client.trace('op.sanitized', () => {
            throw originalError;
          }),
        (err) => err === originalError
      );

      await client.shutdown();
      const events = readEvents(tmp.outputPath);
      assert.equal(events.length, 1);
      assert.equal(events[0].meta.errorMessage, 'Auth failed with Bearer [REDACTED]');
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });

  it('fails safe and does not leak raw message when sanitizeError throws', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath, {
      sanitizeError: () => {
        throw new Error('sanitizer bug');
      },
    });

    try {
      const originalError = new Error('password=ultra-secret');
      let caught;
      try {
        client.trace('op.sanitizerCrash', () => {
          throw originalError;
        });
      } catch (err) {
        caught = err;
      }

      assert.equal(caught, originalError);
      await client.shutdown();

      const events = readEvents(tmp.outputPath);
      assert.equal(events.length, 1);
      assert.equal(events[0].meta.errorName, 'Error');
      assert.equal('errorMessage' in events[0].meta, false);
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });

  it('handles non-Error and unserializable thrown values without replacing them', async () => {
    const tmp = createTempOutput();
    const client = createClient(tmp.outputPath);

    try {
      const unserializable = Object.create(null);
      let caught;
      try {
        client.trace('op.nullProto', () => {
          throw unserializable;
        });
      } catch (err) {
        caught = err;
      }

      assert.equal(caught, unserializable);
      await client.shutdown();

      const events = readEvents(tmp.outputPath);
      assert.equal(events.length, 1);
      assert.equal(events[0].status, 'ERROR');
      assert.equal(events[0].meta.errorMessage, '[Unserializable error]');
    } finally {
      await client.shutdown();
      tmp.cleanup();
    }
  });
});

describe('resolveConfigFromEnv', () => {
  it('parses FRAMEFLOW_BUFFER_CAPACITY and documented env vars accurately', () => {
    const config = resolveConfigFromEnv({
      FRAMEFLOW_ENABLED: 'true',
      FRAMEFLOW_OUT: './custom.jsonl',
      FRAMEFLOW_PRODUCER_ID: 'prod-1',
      FRAMEFLOW_BUFFER_CAPACITY: '2048',
      FRAMEFLOW_DROP_POLICY: 'drop-newest',
      FRAMEFLOW_FLUSH_MS: '250',
      FRAMEFLOW_BATCH_SIZE: '50',
    });

    assert.equal(config.enabled, true);
    assert.equal(config.outputPath, './custom.jsonl');
    assert.equal(config.producerId, 'prod-1');
    assert.equal(config.bufferCapacity, 2048);
    assert.equal(config.dropPolicy, 'drop-newest');
    assert.equal(config.flushIntervalMs, 250);
    assert.equal(config.maxBatchSize, 50);
  });

  it('uses expected defaults when env vars are unset', () => {
    const config = resolveConfigFromEnv({});
    assert.equal(config.enabled, false);
    assert.equal(config.outputPath, './frameflow-traces.jsonl');
    assert.equal(config.bufferCapacity, 1024);
    assert.equal(config.dropPolicy, 'drop-oldest');
    assert.equal(config.flushIntervalMs, 1000);
    assert.equal(config.maxBatchSize, 100);
    assert.equal(typeof config.producerId, 'string');
    assert.ok(config.producerId.length > 0);
  });
});
