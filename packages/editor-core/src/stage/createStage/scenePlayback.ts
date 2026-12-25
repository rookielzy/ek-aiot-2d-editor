import Konva from "konva";
import type { MotionEventRule } from "../../runtime/motionEvents";
import { supportsBodyTransform, type NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";
import { MotionLayer } from "./motionLayer";

type Run = {
  id: string;
  rule: MotionEventRule;
  elapsed: number;
  done: boolean;
  cycle: number;
  band?: Konva.Shape;
  mask?: MotionLayer;
  layers: MotionLayer[];
};
function detach(run: Run) {
  run.mask?.destroy();
  delete run.mask;
  delete run.band;
  for (const layer of run.layers) {
    const parent = layer.getParent(),
      shape = layer.getChildren()[0];
    if (parent && shape) {
      const index = layer.zIndex();
      shape.moveTo(parent);
      shape.zIndex(index);
    }
    layer.destroy();
  }
  run.layers = [];
}
function mount(run: Run, render: NodeRenderRef) {
  const target = run.rule.target ?? "body";
  const shapes: (Konva.Shape | Konva.Group)[] = [];
  if (target === "icon" && !render.imageShape) return;
  if (target !== "text" || render.primaryShape instanceof Konva.Text) {
    shapes.push(render.primaryShape);
    if (render.bitmap) shapes.push(render.bitmap.face);
    if (render.imageShape) shapes.push(render.imageShape);
  }
  if (target === "whole" || target === "text")
    shapes.push(...render.bindingTextRefs.map((r) => r.textShape));
  for (const shape of new Set(shapes)) {
    const parent = shape.getParent();
    if (!parent) continue;
    const index = shape.zIndex(),
      layer = new MotionLayer({ name: "scene-transition" });
    parent.add(layer);
    layer.zIndex(index);
    shape.moveTo(layer);
    run.layers.push(layer);
  }
}
function sweep(band: Konva.Shape, rule: MotionEventRule, progress: number) {
  const radians = ((rule.angle ?? 0) * Math.PI) / 180,
    dx = Math.cos(radians),
    dy = Math.sin(radians);
  const width = rule.width ?? 32,
    w = band.width(),
    h = band.height();
  const distance = (Math.abs(dx) * w + Math.abs(dy) * h + width) * (progress - 0.5);
  const point = (d: number) => ({
    x: (band instanceof Konva.Circle ? 0 : w / 2) + dx * d,
    y: (band instanceof Konva.Circle ? 0 : h / 2) + dy * d,
  });
  band.visible(progress >= 0 && progress < 1);
  band.fillLinearGradientStartPoint(point(distance - width / 2));
  band.fillLinearGradientEndPoint(point(distance + width / 2));
}
function cycleEnd(rule: MotionEventRule, index: number) {
  const duration = rule.durationMs ?? 1000;
  return (rule.delayMs ?? 0) + duration + index * (duration + (rule.intervalMs ?? 0));
}
function paint(run: Run) {
  const time = run.elapsed - (run.rule.delayMs ?? 0);
  const duration = run.rule.durationMs ?? 1000;
  if (run.band) {
    const period = duration + (run.rule.intervalMs ?? 0);
    sweep(run.band, run.rule, time < 0 ? -1 : (time % period) / duration);
    return run.elapsed >= cycleEnd(run.rule, (run.rule.count ?? 1) - 1);
  }
  const { rule } = run;
  const progress = Math.max(0, Math.min(1, time / duration));
  const offset = rule.event === "scene-enter" ? 1 - progress : progress;
  const scale = 1 + ((rule.scale ?? 1) - 1) * offset;
  for (const layer of run.layers)
    layer.setAttrs({
      opacity: rule.fade === false ? 1 : 1 - offset,
      x: (rule.slideX ?? 0) * offset,
      y: (rule.slideY ?? 0) * offset,
      scaleX: scale,
      scaleY: scale,
    });
  return progress === 1;
}

export function createScenePlayback(
  nodes: Map<string, NodeInstance>,
  renders: Map<string, NodeRenderRef>,
  rate: (id: string) => number,
  allowed: (id: string, sweep: boolean) => boolean,
  report: (
    type: "start" | "stop" | "complete" | "cycle",
    id: string,
    rule: MotionEventRule,
  ) => void,
) {
  const runs = new Set<Run>();
  // Compose after sampling so document order does not affect simultaneous effects.
  function compose() {
    const bodies = new Map<string, MotionLayer>();
    for (const run of runs)
      if (run.layers[0] && run.rule.target !== "text") bodies.set(run.id, run.layers[0]);
    for (const { mask, id } of runs)
      if (mask) {
        const body = bodies.get(id);
        mask.setAttrs({
          x: body?.x() ?? 0,
          y: body?.y() ?? 0,
          scaleX: body?.scaleX() ?? 1,
          scaleY: body?.scaleY() ?? 1,
          opacity: body?.opacity() ?? 1,
        });
      }
  }
  function remove(run: Run) {
    if (!runs.delete(run)) return;
    detach(run);
    if (!run.done) report("stop", run.id, run.rule);
  }
  function attach(run: Run) {
    const node = nodes.get(run.id),
      render = renders.get(run.id);
    if (
      !node?.visual.visible ||
      !render ||
      render.materialWarningFrame ||
      !supportsBodyTransform(node.type) ||
      !allowed(run.id, run.rule.effect === "sweep")
    )
      return false;
    if (run.rule.effect === "sweep") {
      const { width, height } = node.visual;
      const shape = render.primaryShape;
      run.band =
        shape instanceof Konva.Circle
          ? new Konva.Circle({ x: shape.x(), y: shape.y(), radius: shape.radius() })
          : shape instanceof Konva.Line
            ? new Konva.Line({ points: shape.points(), closed: true })
            : new Konva.Rect({ width, height });
      run.band.setAttrs({
        name: "scene-sweep",
        listening: false,
        opacity: run.rule.intensity ?? 0.6,
        fillLinearGradientColorStops: [
          0,
          run.rule.color + "00",
          0.5,
          run.rule.color,
          1,
          run.rule.color + "00",
        ],
      });
      const { maskLeft = 0, maskTop = 0, maskRight = 0, maskBottom = 0 } = run.rule;
      run.mask = new MotionLayer({
        name: "scene-mask",
        listening: false,
        clipX: (width * maskLeft) / 100,
        clipY: (height * maskTop) / 100,
        clipWidth: (width * (100 - maskLeft - maskRight)) / 100,
        clipHeight: (height * (100 - maskTop - maskBottom)) / 100,
      });
      run.mask.add(run.band);
      render.group.add(run.mask);
      let body: Konva.Node = render.bitmap?.face ?? render.imageShape ?? render.primaryShape;
      while (body.getParent() && body.getParent() !== render.group) body = body.getParent()!;
      run.mask.zIndex(Math.min(body.zIndex() + 1, render.group.getChildren().length - 1));
    } else mount(run, render);
    paint(run);
    return !!run.band || run.layers.length > 0;
  }
  return {
    start(id: string, rule: MotionEventRule) {
      const run: Run = { id, rule, elapsed: 0, cycle: 0, done: false, layers: [] };
      if (!attach(run)) return;
      runs.add(run);
      report("start", id, rule);
    },
    compose,
    advance(seconds: number) {
      if (!runs.size) return;
      for (const run of [...runs]) {
        if (run.done) continue;
        run.elapsed += seconds * 1000 * rate(run.id);
        const { rule } = run;
        while (run.cycle < (rule.count ?? 1) && run.elapsed >= cycleEnd(rule, run.cycle)) {
          run.cycle++;
          report("cycle", run.id, rule);
        }
        if (!paint(run)) continue;
        run.done = true;
        if (run.band || run.rule.event === "scene-enter") remove(run);
        report("complete", run.id, run.rule);
      }
      compose();
    },
    detach() {
      for (const run of runs) detach(run);
    },
    sync() {
      for (const run of [...runs]) if (!attach(run)) remove(run);
      compose();
    },
    count: () => [...runs].filter((r) => !r.done && rate(r.id) > 0).length,
    ids: (id: string) =>
      [...runs].filter((r) => !r.done && r.id === id).map((r) => "events:" + r.rule.id),
    skip(silent = false) {
      for (const r of [...runs]) {
        if (r.rule.event === "scene-enter") {
          if (silent) r.done = true;
          remove(r);
        }
      }
    },
    stop(id: string, ruleId?: string) {
      for (const r of [...runs]) if (r.id === id && (!ruleId || r.rule.id === ruleId)) remove(r);
      compose();
    },
    clear() {
      for (const r of [...runs]) remove(r);
    },
  };
}
