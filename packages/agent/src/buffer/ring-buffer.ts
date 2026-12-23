import type { DropPolicy } from '../contracts/config.js';
import {
  InvalidBufferCapacityError,
  UnsupportedDropPolicyError,
} from '../contracts/errors.js';

export class RingBuffer<T> {
  private readonly slots: (T | undefined)[];
  private head = 0;
  private tail = 0;
  private size = 0;
  private dropped = 0;

  constructor(
    private readonly capacity: number,
    private readonly policy: DropPolicy
  ) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new InvalidBufferCapacityError(capacity);
    }

    if (policy !== 'drop-oldest' && policy !== 'drop-newest') {
      throw new UnsupportedDropPolicyError(policy);
    }

    this.slots = new Array<T | undefined>(capacity).fill(undefined);
  }

  public push(item: T): boolean {
    if (this.size < this.capacity) {
      this.slots[this.tail] = item;
      this.tail = (this.tail + 1) % this.capacity;
      this.size++;
      return true;
    }

    if (this.policy === 'drop-newest') {
      this.dropped++;
      return false;
    }

    this.slots[this.tail] = item;
    this.tail = (this.tail + 1) % this.capacity;
    this.head = (this.head + 1) % this.capacity;
    this.dropped++;
    return true;
  }

  public drain(maxBatchSize: number): T[] {
    if (!Number.isInteger(maxBatchSize) || maxBatchSize <= 0 || this.size === 0) {
      return [];
    }

    const itemsToExtract = Math.min(maxBatchSize, this.size);
    const batch: T[] = [];

    for (let i = 0; i < itemsToExtract; i++) {
      const item = this.slots[this.head];
      this.slots[this.head] = undefined;
      this.head = (this.head + 1) % this.capacity;
      this.size--;

      if (item !== undefined) {
        batch.push(item);
      }
    }

    return batch;
  }

  public getSize(): number {
    return this.size;
  }

  public getCapacity(): number {
    return this.capacity;
  }

  public getDroppedCount(): number {
    return this.dropped;
  }

  public isEmpty(): boolean {
    return this.size === 0;
  }

  public isFull(): boolean {
    return this.size === this.capacity;
  }

  public clear(): void {
    this.slots.fill(undefined);
    this.head = 0;
    this.tail = 0;
    this.size = 0;
  }
}
