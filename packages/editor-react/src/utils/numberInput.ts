export function parseFiniteNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  return value;
}

export function formatNumberForInput(value: number): string {
  if (!Number.isFinite(value)) return "";
  return String(value);
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
