import type Konva from "konva";
import { MotionLayer } from "./motionLayer";
import { evaluateBodyTransform } from "../../runtime/bodyTransform";
import { supportsBodyTransform, type BodyTransform, type NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";
import type { MotionPreview } from "./publicTypes";

interface Track {
  node: NodeInstance;
  rule: BodyTransform;
  layers: Konva.Group[];
  elapsed: number;
  stopped: boolean;
}

// Wrap only painted shapes. The design group, selection and status markers stay fixed.
function wrap(shape: Konva.Shape) {
  const index = shape.zIndex();
  const layer = new MotionLayer();
  shape.getParent()!.add(layer);
  layer.zIndex(index);
  shape.moveTo(layer);
  return layer;
}
function paint(track: Track) {
  const frame = evaluateBodyTransform(track.node, track.elapsed, track.rule);
  for (const layer of track.layers) layer.setAttrs(frame);
}
export function createBodyPlayback() {
  const tracks = new Map<NodeInstance, Track>();
  function clear() {
    for (const { layers } of tracks.values())
      for (const layer of layers) {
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
      const rule =
        selected && (preview.transform || preview.scope === "rule")
          ? preview.transform
          : node.motion?.transform;
      const render = renders.get(id);
      if (
        !rule?.enabled ||
        !supportsBodyTransform(node.type) ||
        !Number.isFinite(rule.periodMs) ||
        rule.periodMs < 1 ||
        !node.visual.visible ||
        !render ||
        render.materialWarningFrame ||
        render.flowOverlay
      )
        continue;
      const shapes = [render.primaryShape];
      if (render.imageShape) shapes.push(render.imageShape);
      if (rule.target === "whole")
        for (const ref of render.bindingTextRefs) shapes.push(ref.textShape);
      const old = previous.get(node);
      const track = {
        node,
        rule,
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
      if (!track.stopped) {
        track.elapsed = (track.elapsed + seconds * 1000) % track.rule.periodMs;
        paint(track);
      }
  }
  function control(node: NodeInstance, action: "stop" | "trigger") {
    const track = tracks.get(node);
    if (!track) return;
    track.elapsed = 0;
    track.stopped = action === "stop";
    if (track.stopped)
      for (const layer of track.layers)
        layer.setAttrs({ x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 });
    else paint(track);
  }
  return {
    clear,
    sync,
    advance,
    control,
    active: () => Array.from(tracks.values()).some((t) => !t.stopped),
  };
}
