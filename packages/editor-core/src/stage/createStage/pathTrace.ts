import Konva from "konva";
import type { NodeInstance, PathTrace } from "../../types/schema";
import type { NodeRenderRef } from "../types";

function contour(node: NodeInstance, shape: Konva.Shape) {
  const { width: w, height: h } = node.visual;
  if (shape instanceof Konva.Line) {
    const p = shape.points();
    return shape.closed() ? [...p, p[0]!, p[1]!] : p;
  }
  if (shape instanceof Konva.Circle) {
    const points: number[] = [];
    for (let i = 0; i <= 128; i++) {
      const angle = (2 * Math.PI * i) / 128;
      points.push(
        w / 2 + shape.radius() * Math.cos(angle),
        h / 2 + shape.radius() * Math.sin(angle),
      );
    }
    return points;
  }
  return [0, 0, w, 0, w, h, 0, h, 0, 0];
}
interface Track {
  line: Konva.Line;
  rule: PathTrace;
  body: Konva.Shape;
  total: number;
  phase: number;
  rate: number;
}
function paint({ line, rule, total, phase }: Track) {
  const distance = ((total * rule.progress) / 100) * phase;
  const span = rule.length ? Math.min(distance, (total * rule.length) / 100) : distance;
  line.visible(span > 0);
  line.dash([span, total - span]);
  line.dashOffset((rule.reverse ? distance : span - distance) - (total * rule.start) / 100);
}
export function createTracePlayback(
  rate: (id: string) => number,
  staticOutline: (id: string) => boolean,
) {
  const isAdvancing = (t: Track) => t.rate && t.rule.progress;
  const tracks = new Map<string, Track>();
  function clear() {
    for (const track of tracks.values()) track.line.destroy();
    tracks.clear();
  }
  function sync(nodes: Map<string, NodeInstance>, renders: Map<string, NodeRenderRef>) {
    const previous = new Map(tracks);
    clear();
    for (const [id, node] of nodes) {
      const rule = node.motion?.trace,
        render = renders.get(id);
      if (
        !rule ||
        rule.enabled === false ||
        !render ||
        !node.visual.visible ||
        render.materialWarningFrame
      )
        continue;
      const points = contour(node, render.primaryShape);
      let total = 0;
      for (let i = 2; i < points.length; i += 2)
        total += Math.hypot(points[i]! - points[i - 2]!, points[i + 1]! - points[i - 1]!);
      if (!total || !Number.isFinite(total)) continue;
      const line = new Konva.Line({
        name: "path-trace",
        dash: [],
        listening: false,
        points,
        stroke: rule.color,
        strokeWidth: rule.width,
        lineJoin: "round",
      });
      render.primaryShape.getParent()!.add(line);
      line.zIndex(render.primaryShape.zIndex() + 1);
      const track = {
        body: render.primaryShape,
        line,
        total,
        rule,
        phase: previous.get(id)?.phase ?? 0,
        rate: rate(id),
      };
      if (!staticOutline(id)) paint(track);
      tracks.set(id, track);
    }
  }
  return {
    clear,
    sync,
    hasIllustration: () => tracks.size > 0,
    playing: (id: string) => !!tracks.get(id)?.rate && !!tracks.get(id)?.rule.progress,
    count: () => Array.from(tracks.values()).filter(isAdvancing).length,
    active: () => Array.from(tracks.values()).some(isAdvancing),
    advance(seconds: number) {
      for (const track of tracks.values()) {
        const { body, line } = track;
        if (body instanceof Konva.Rect) {
          line.position(body.position());
          line.offset(body.offset());
          line.rotation(body.rotation());
        }
        if (!seconds || !track.rate) continue;
        track.phase = (track.phase + (seconds * track.rate) / 2) % 1;
        paint(track);
      }
    },
  };
}
