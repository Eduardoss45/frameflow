export type DropPolicy = 'drop-oldest' | 'drop-newest';

export type AgentConfig = {
  enabled: boolean;
  outputPath: string;
  producerId: string;
  bufferCapacity: number;
  dropPolicy: DropPolicy;
  flushIntervalMs: number;
};
