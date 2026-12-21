type Table = { source: "piecewise" | "curve" | "linear"; points: string };
export function parseMappingTable({ source, points }: Table) {
  const curve = source !== "piecewise";
  const rows = points
    .split(";")
    .map((row) => row.split(",").map((cell) => (cell.trim() ? Number(cell) : NaN)));
  if (
    (source === "linear" && rows.length !== 2) ||
    rows.length < (curve ? 2 : 1) ||
    rows.some((row) => row.length !== (curve ? 2 : 3) || !row.every(Number.isFinite))
  )
    return "incomplete";
  const spans: { start: number; end: number; from: number; to: number }[] = [];
  for (let i = 0; i < rows.length - (curve ? 1 : 0); i++) {
    const row = rows[i]!;
    const next = curve ? rows[i + 1]! : row;
    const start = row[0]!,
      end = curve ? next[0]! : row[1]!;
    const from = curve ? row[1]! : row[2]!,
      to = curve ? next[1]! : from;
    if (end <= start || !Number.isFinite(end - start) || !Number.isFinite(to - from))
      return "badBoundary";
    const last = spans[spans.length - 1];
    if (last && last.end !== start) return last.end > start ? "overlap" : "gap";
    spans.push({ start, end, from, to });
  }
  return spans;
}
export function evaluateTable(table: Table, raw: number) {
  const spans = parseMappingTable(table);
  if (typeof spans === "string") return null;
  const span = spans.find((s) => raw < s.end) ?? spans[spans.length - 1]!;
  const { start, end, from, to } = span;
  const value =
    raw <= start ? from : raw >= end ? to : from + (to - from) * ((raw - start) / (end - start));
  return { raw, value, clamped: raw < start || raw > end };
}
