type Point = { x: number; y: number };
/** Prepare a canvas-space polyline once. Angles are radians, offset is in canvas pixels. */
export function createPathSampler(points: readonly Point[]) {
  const segments: (Point & { a: Point; start: number })[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!,
      dx = b.x - a.x,
      dy = b.y - a.y,
      length = Math.hypot(dx, dy);
    if (!length) continue;
    segments.push({ a, x: dx / length, y: dy / length, start: total });
    total += length;
  }
  if (!segments.length) return;
  return (fraction: number, offset: number) => {
    const distance = total * Math.max(0, Math.min(1, fraction));
    // A ratio such as 29/100 can round just below its exact bend.
    const tolerance = 4 * Number.EPSILON * total;
    let lo = 0,
      hi = segments.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (segments[mid]!.start <= distance + tolerance) lo = mid;
      else hi = mid;
    }
    const s = segments[lo]!;
    return {
      x: s.a.x + s.x * (distance - s.start) - s.y * offset,
      y: s.a.y + s.y * (distance - s.start) + s.x * offset,
      angle: Math.atan2(s.y, s.x),
    };
  };
}
