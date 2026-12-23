import type Konva from "konva";
import type { FlowStyle } from "../../types/schema";

// One existing Line per path, no particle nodes or independent timers.
export function createFlowPainter() {
  const cache = new WeakMap<Konva.Line, { sign: number; limit: number; count: number }>();
  return (
    line: Konva.Line,
    style: FlowStyle | undefined,
    velocity: number,
    budget: number,
    refresh: boolean,
  ) => {
    // Node and viewer changes force a refresh. Readings only affect direction and available slots.
    const sign = Math.sign(velocity);
    const limit = Math.min(64, budget);
    const saved = cache.get(line);
    if (!refresh && saved?.sign === sign && saved.limit === limit) return saved.count;
    const count = configureFlow(line, style, sign, limit);
    cache.set(line, { sign, limit, count });
    return count;
  };
}
function configureFlow(
  line: Konva.Line,
  style: FlowStyle | undefined,
  velocity: number,
  budget: number,
) {
  line.setAttr("sceneFunc", undefined);
  if (!style) return 0;
  const { width, color, kind, spacing } = style;
  line.stroke(color);
  line.strokeWidth(width);
  line.dash([spacing / 2, spacing / 2]);
  if (kind === "dash" || !velocity || !budget) return 0;
  const points = line.points();
  let total = 0;
  const segments: { x: number; y: number; angle: number; from: number; to: number }[] = [];
  for (let i = 2; i < points.length; i += 2) {
    const x = points[i - 2]!,
      y = points[i - 1]!,
      dx = points[i]! - x,
      dy = points[i + 1]! - y;
    const size = Math.hypot(dx, dy);
    if (!size) continue;
    segments.push({ x, y, angle: Math.atan2(dy, dx), from: total, to: total + size });
    total += size;
  }
  if (!total || !Number.isFinite(total)) return 0;
  const count = Math.min(budget, Math.ceil(total / spacing));
  const step = Math.max(spacing, total / count);
  line.dash([step / 2, step / 2]);
  const sign = Math.sign(velocity);
  line.sceneFunc((ctx) => {
    const phase = (step - (line.dashOffset() % step)) % step;
    let index = 0;
    for (const { x, y, angle, from, to } of segments) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.setAttr("fillStyle", color);
      if (kind === "glow") {
        // Clip the same ramp to each segment so a trail follows bends.
        const tail = step * 0.72;
        const first = Math.floor((from - phase) / step);
        for (let j = first; j <= first + count + 1; j++) {
          const head = phase + j * step;
          const end = head - sign * tail;
          const left = Math.max(from, Math.min(head, end)),
            right = Math.min(to, Math.max(head, end));
          if (Math.min(head, end) >= to) break;
          if (right <= left) continue;
          const gradient = ctx.createLinearGradient(end - from, 0, head - from, 0);
          gradient.addColorStop(0, color + "00");
          gradient.addColorStop(1, color);
          ctx.setAttr("fillStyle", gradient);
          ctx.fillRect(left - from, -width / 2, right - left, width);
        }
        // Bright heads share the same capped slots as the trails, including at bends.
        ctx.setAttr("fillStyle", color);
      }
      while (index < count && phase + index * step < to) {
        const d = phase + index++ * step - from;
        ctx.beginPath();
        if (kind === "arrows") {
          const size = Math.min(width * 1.6, step * 0.4);
          ctx.moveTo(d + sign * size, 0);
          ctx.lineTo(d - sign * size, -size * 0.75);
          ctx.lineTo(d - sign * size * 0.35, 0);
          ctx.lineTo(d - sign * size, size * 0.75);
          ctx.closePath();
        } else {
          const scale = kind === "pulse" ? 1.4 + 0.8 * Math.sin((phase / step) * 2 * Math.PI) : 1;
          ctx.arc(d, 0, (width * scale) / 2, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.restore();
    }
  });
  return count;
}
