export const SLIDER_RESOLUTION = 10_000;

export const PLAYBACK_SPEEDS = [0.01, 0.1, 0.25, 0.5, 1, 2] as const;

export function clampNs(value: bigint, minNs: bigint, maxNs: bigint): bigint {
  if (value < minNs) return minNs;
  if (value > maxNs) return maxNs;
  return value;
}

/**
 * Converts a BigInt timestamp into a bounded integer slider position [0, resolution].
 * Never converts raw timestampNs to Number directly.
 */
export function nsToSliderValue(
  currentNs: bigint,
  minNs: bigint,
  durationNs: bigint,
  resolution: number = SLIDER_RESOLUTION
): number {
  if (durationNs <= 0n || resolution <= 0) {
    return 0;
  }

  const maxNs = minNs + durationNs;
  const clamped = clampNs(currentNs, minNs, maxNs);
  const offset = clamped - minNs;
  const resBig = BigInt(resolution);
  const scaled = (offset * resBig + durationNs / 2n) / durationNs;

  if (scaled <= 0n) return 0;
  if (scaled >= resBig) return resolution;
  return Number(scaled);
}

/**
 * Converts a bounded slider position [0, resolution] back into a BigInt timestamp.
 */
export function sliderValueToNs(
  value: number,
  minNs: bigint,
  durationNs: bigint,
  resolution: number = SLIDER_RESOLUTION
): bigint {
  if (durationNs <= 0n || resolution <= 0 || !Number.isFinite(value)) {
    return minNs;
  }

  const clampedVal = Math.max(0, Math.min(resolution, Math.round(value)));
  const offset = (durationNs * BigInt(clampedVal)) / BigInt(resolution);
  return minNs + offset;
}

/**
 * Returns a percentage in [0, 100] computed entirely via BigInt ratio arithmetic.
 */
export function nsToPercent(currentNs: bigint, minNs: bigint, durationNs: bigint): number {
  const basisPoints = nsToSliderValue(currentNs, minNs, durationNs, 10_000);
  return basisPoints / 100;
}

/**
 * Advances currentNs by elapsed wall-clock milliseconds scaled by playback speed,
 * keeping full BigInt precision and clamping to [minNs, maxNs].
 */
export function advanceNsByDeltaMs(
  currentNs: bigint,
  deltaMs: number,
  speed: number,
  minNs: bigint,
  maxNs: bigint
): bigint {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0 || !Number.isFinite(speed) || speed <= 0) {
    return clampNs(currentNs, minNs, maxNs);
  }

  const cappedDeltaMs = Math.min(deltaMs, 100);
  const deltaNsNumber = Math.round(cappedDeltaMs * speed * 1_000_000);
  const deltaNs = deltaNsNumber > 0 ? BigInt(deltaNsNumber) : 0n;
  return clampNs(currentNs + deltaNs, minNs, maxNs);
}

function padZero(value: bigint, width: number): string {
  return value.toString().padStart(width, '0');
}

/**
 * Formats a nanosecond delta using pure BigInt integer arithmetic.
 */
export function formatNanosecondsDelta(deltaNs: bigint): string {
  const negative = deltaNs < 0n;
  const abs = negative ? -deltaNs : deltaNs;
  const sign = negative ? '-' : '';

  if (abs === 0n) {
    return '0.000 ms';
  }

  if (abs < 1_000n) {
    return `${sign}${abs.toString()} ns`;
  }

  if (abs < 1_000_000n) {
    const micros = abs / 1_000n;
    const rem = (abs % 1_000n) / 100n;
    return `${sign}${micros.toString()}.${rem.toString()} µs`;
  }

  if (abs < 1_000_000_000n) {
    const ms = abs / 1_000_000n;
    const remNs = abs % 1_000_000n;
    const fracMs = remNs / 1_000n;
    return `${sign}${ms.toString()}.${padZero(fracMs, 3)} ms`;
  }

  const seconds = abs / 1_000_000_000n;
  const remNs = abs % 1_000_000_000n;
  const fracMs = remNs / 1_000_000n;
  return `${sign}${seconds.toString()}.${padZero(fracMs, 3)} s`;
}

export function formatRelativeNs(currentNs: bigint, minNs: bigint): string {
  const delta = currentNs - minNs;
  const prefix = delta > 0n ? '+' : '';
  return `${prefix}${formatNanosecondsDelta(delta)}`;
}

/**
 * Parses a decimal millisecond string (e.g. "12.5", "0.00045") into BigInt nanoseconds
 * without passing through floating-point timestamp arithmetic.
 */
function parseDecimalMsToNs(value: string): bigint | null {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return null;

  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2] ?? '0';
  const rawFrac = match[3] ?? '';
  const paddedFrac = rawFrac.slice(0, 6).padEnd(6, '0');
  const absNs = BigInt(intPart) * 1_000_000n + BigInt(paddedFrac);
  return sign * absNs;
}

export type JumpParseResult =
  | { ok: true; ns: bigint }
  | { ok: false; error: string };

/**
 * Parses a user-entered instant as either:
 * - relative milliseconds (mode: 'ms', e.g. "12.5" -> minNs + 12_500_000n)
 * - exact BigInt nanoseconds (mode: 'ns', e.g. "98765432101234")
 */
export function parseJumpTargetNs(
  raw: string,
  mode: 'ms' | 'ns',
  minNs: bigint,
  maxNs: bigint
): JumpParseResult {
  const trimmed = raw.trim().replace(/^(\+)/, '');
  if (trimmed.length === 0) {
    return { ok: false, error: 'Informe um instante válido.' };
  }

  if (mode === 'ns') {
    const cleaned = trimmed.endsWith('n') ? trimmed.slice(0, -1) : trimmed;
    if (!/^-?\d+$/.test(cleaned)) {
      return { ok: false, error: 'Use apenas dígitos inteiros para timestampNs.' };
    }
    const parsed = BigInt(cleaned);
    return { ok: true, ns: clampNs(parsed, minNs, maxNs) };
  }

  const cleanedMs = trimmed.toLowerCase().endsWith('ms')
    ? trimmed.slice(0, -2).trim()
    : trimmed;
  const offsetNs = parseDecimalMsToNs(cleanedMs);
  if (offsetNs === null) {
    return { ok: false, error: 'Use um número em ms (ex.: 12.5 ou 0.250).' };
  }

  return { ok: true, ns: clampNs(minNs + offsetNs, minNs, maxNs) };
}
