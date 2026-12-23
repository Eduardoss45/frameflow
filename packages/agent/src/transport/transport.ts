export interface TransportStats {
  writtenCount: number;
  failedBatches: number;
}

export interface EventTransport<T> {
  sendBatch(events: T[]): Promise<void>;
  flush(): Promise<void>;
  close(): Promise<void>;
  getStats(): TransportStats;
}
