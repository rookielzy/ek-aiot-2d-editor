import type Konva from "konva";
import { MotionLayer } from "./motionLayer";
import { composeFrame, resolveTransforms, transformEffects } from "../../runtime/bodyTransform";
import { supportsBodyTransform, type TransformEffect, type NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";
import type { MotionPreview } from "./publicTypes";

interface Track {
  node: NodeInstance;
  rules: TransformEffect[];
  measurements: Konva.Group[];
  layers: Konva.Group[];
  elapsed: number;
  stopped: boolean;
}

// Wrap only painted shapes. The design group, selection and status markers stay fixed.
export function wrap(shape: Konva.Shape | Konva.Group) {
  const index = shape.zIndex();
  const layer = new MotionLayer();
  shape.getParent()!.add(layer);
  layer.zIndex(index);
  shape.moveTo(layer);
  return layer;
}
function paint(track: Track) {
  const frame = composeFrame(track.node, track.elapsed, track.rules);
  if (track.measurements.length) {
    const whole = composeFrame(track.node, track.elapsed, track.rules, true);
    for (const layer of track.measurements) layer.setAttrs(whole);
  }
  for (const layer of track.layers) layer.setAttrs(frame);
}
export function createBodyPlayback(rate: (id: string) => number) {
  const isAdvancing = (t: Track) => !t.stopped && rate(t.node.id);
  const tracks = new Map<NodeInstance, Track>();
  function clear() {
    for (const { layers, measurements } of tracks.values())
      for (const layer of [...layers, ...measurements]) {
        const parent = layer.getParent();
        const shape = layer.getChildren()[0];
        if (parent && shape) {
          const index = layer.zIndex();
          shape.moveTo(parent);
          shape.zIndex(index);
        }
        layer.destroy();
      }
    tracks.clear();
  }
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    preview: MotionPreview | null,
  ) {
    const previous = new Map(tracks);
    clear();
    for (const [id, node] of nodes) {
      const selected = preview?.nodeId === id;
      if (preview && !selected && preview.scope !== "canvas") continue;
      const draft = selected ? preview : null;
      const solo = draft?.scope === "rule";
      const rules = solo
        ? resolveTransforms(
            draft.transform
              ? transformEffects(draft.transform)[draft.transformIndex ?? 0]
              : undefined,
          )
        : resolveTransforms(
            draft?.transform ?? node.motion?.transform,
            draft?.rotation ?? node.motion?.rotation,
          );
      const render = renders.get(id);
      if (
        !rules.length ||
        !supportsBodyTransform(node.type) ||
        !node.visual.visible ||
        !render ||
        render.materialWarningFrame ||
        render.flowOverlay
      )
        continue;
      const shapes: (Konva.Shape | Konva.Group)[] = [render.primaryShape];
      if (render.bitmap) shapes.push(render.bitmap.face);
      if (render.imageShape) shapes.push(render.imageShape);
      const measurements = rules.some((rule) => rule.target === "whole")
        ? render.bindingTextRefs.map((ref) => wrap(ref.textShape))
        : [];
      const old = previous.get(node);
      const track = {
        node,
        rules,
        measurements,
        layers: shapes.map(wrap),
        elapsed: old?.elapsed ?? 0,
        stopped: old?.stopped ?? false,
      };
      tracks.set(node, track);
      if (!track.stopped) paint(track);
    }
  }
  function advance(seconds: number) {
    for (const track of tracks.values())
      if (!track.stopped && rate(track.node.id)) {
        track.elapsed += seconds * 1000 * rate(track.node.id);
        paint(track);
      }
  }
  function control(node: NodeInstance, action: "stop" | "trigger") {
    const track = tracks.get(node);
    if (!track) return;
    track.elapsed = 0;
    track.stopped = action === "stop";
    if (track.stopped)
      for (const layer of [...track.layers, ...track.measurements])
        layer.setAttrs({ rotation: 0, x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 });
    else paint(track);
  }
  return {
    clear,
    sync,
    advance,
    control,
    replacesRotation: (node: NodeInstance) =>
      tracks
        .get(node)
        ?.rules.some((rule) => rule.kind === "turn" && rule.composition === "replace") ?? false,
    hasIllustration: () => tracks.size > 0,
    activeRules(node: NodeInstance) {
      const track = tracks.get(node);
      if (!track || track.stopped || !node.motion?.transform) return [];
      const { additional, ...first } = node.motion.transform;
      return [first, ...(additional ?? [])].flatMap((rule, i) =>
        track.rules.some((r) => r === rule || (!i && JSON.stringify(r) === JSON.stringify(rule)))
          ? ["transform:" + i]
          : [],
      );
    },
    count: () => Array.from(tracks.values()).filter(isAdvancing).length,
    active: () => Array.from(tracks.values()).some(isAdvancing),
  };
}
