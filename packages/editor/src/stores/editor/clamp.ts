export function clampInt(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max);
}

export function clampFloat(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
