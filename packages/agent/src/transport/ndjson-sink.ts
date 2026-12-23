import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { RingBuffer } from '../buffer/ring-buffer.js';
import type { EventTransport, TransportStats } from './transport.js';

export interface NdjsonTransportOptions<T> {
  buffer: RingBuffer<T>;
  outputPath: string;
  flushIntervalMs?: number;
  maxBatchSize?: number;
}

export class NdjsonTransport<T> implements EventTransport<T> {
  private readonly buffer: RingBuffer<T>;
  private readonly outputPath: string;
  private readonly flushIntervalMs: number;
  private readonly maxBatchSize: number;

  private writtenCount = 0;
  private failedBatches = 0;
  private activeFlush: Promise<void> | undefined;
  private isClosed = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private dirEnsured = false;

  constructor(options: NdjsonTransportOptions<T>) {
    this.buffer = options.buffer;
    this.outputPath = options.outputPath;
    this.flushIntervalMs = options.flushIntervalMs ?? 1000;
    this.maxBatchSize = options.maxBatchSize ?? 100;

    if (this.flushIntervalMs > 0) {
      this.startTimer();
    }
  }

  private startTimer(): void {
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);

    this.timer.unref();
  }

  public async sendBatch(events: T[]): Promise<void> {
    if (events.length === 0) return;

    try {
      if (!this.dirEnsured) {
        await mkdir(dirname(this.outputPath), { recursive: true });
      }

      const payload = events.map(event => JSON.stringify(event)).join('\n') + '\n';
      await appendFile(this.outputPath, payload, 'utf8');

      this.dirEnsured = true;
      this.writtenCount += events.length;
    } catch {
      this.failedBatches++;
    }
  }

  public async flush(): Promise<void> {
    if (this.activeFlush) {
      return this.activeFlush;
    }

    if (this.buffer.isEmpty()) {
      return Promise.resolve();
    }

    this.activeFlush = this.drainLoop().finally(() => {
      this.activeFlush = undefined;
    });

    return this.activeFlush;
  }

  private async drainLoop(): Promise<void> {
    while (!this.buffer.isEmpty()) {
      const batch = this.buffer.drain(this.maxBatchSize);
      if (batch.length === 0) break;
      await this.sendBatch(batch);
    }
  }

  public async close(): Promise<void> {
    if (this.isClosed) {
      await this.activeFlush;
      return;
    }

    this.isClosed = true;

    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }

    if (this.activeFlush) {
      await this.activeFlush;
    }

    await this.flush();
  }

  public getStats(): TransportStats {
    return {
      writtenCount: this.writtenCount,
      failedBatches: this.failedBatches,
    };
  }
}
