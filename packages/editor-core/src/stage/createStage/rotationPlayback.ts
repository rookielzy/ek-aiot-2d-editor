import Konva from "konva";
import { evaluateRotation } from "../../runtime/rotation";
import type { CanvasConfig, NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";
import type { MotionPreview } from "./publicTypes";

export function createRotationPlayback(uiLayer: Konva.Layer) {
  // A material refresh rebuilds the Konva tree for the same node snapshot.
  // A replacement document supplies fresh nodes, even when it reuses IDs.
  const bodies = new Map<
    NodeInstance,
    { shape: Konva.Shape; elapsed: number; projected: NodeInstance }
  >();
  let canvas: CanvasConfig;
  let moving = false;
  const badges: Konva.Label[] = [];

  function clearBadges() {
    for (const badge of badges) badge.destroy();
    badges.length = 0;
  }

  function addBadge(
    parent: Konva.Layer | Konva.Group,
    position: { x: number; y: number },
    text: string,
    name: string,
  ) {
    const badge = new Konva.Label({ ...position, listening: false });
    badge.add(new Konva.Tag({ fill: "#78350f", cornerRadius: 4 }));
    badge.add(new Konva.Text({ name, text, padding: 6, fontSize: 13, fill: "#ffffff" }));
    parent.add(badge);
    badges.push(badge);
  }

  function sync(
    playing: boolean,
    config: CanvasConfig,
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    label = "示意旋转",
    preview: MotionPreview | null = null,
  ) {
    canvas = config;
    const directions = new Map<NodeInstance, string>();
    moving = false;
    const previous = new Map(bodies);
    bodies.clear();
    if (playing && config.motion?.purpose === "process") {
      for (const [id, node] of nodes) {
        if (preview && preview.scope !== "canvas" && preview.nodeId !== id) continue;
        const projected =
          preview?.nodeId === id ? { ...node, motion: { rotation: preview.rotation } } : node;
        const shape = renders.get(id)?.primaryShape;
        const elapsed = previous.get(node)?.elapsed ?? 0;
        const frame = evaluateRotation(config, projected, elapsed);
        const rule = projected.motion?.rotation;
        if (!shape || !frame || !rule) continue;
        bodies.set(node, { shape, elapsed, projected });
        shape.setAttrs({
          x: frame.pivotX,
          y: frame.pivotY,
          offsetX: frame.pivotX,
          offsetY: frame.pivotY,
          rotation: frame.degrees,
        });
        if (rule.rpm > 0) moving = true;
        directions.set(node, rule.direction === "clockwise" ? "↻" : "↺");
      }
    }
    for (const [node, { shape }] of previous) {
      if (!bodies.has(node) && bodies.get(nodes.get(node.id) ?? node)?.shape !== shape)
        shape.setAttrs({ x: 0, y: 0, offsetX: 0, offsetY: 0, rotation: 0 });
    }
    // Keep the legend readable at every zoom level, including a paused frame.
    clearBadges();
    if (!directions.size) return;
    const arrows = new Set(directions.values());
    addBadge(uiLayer, { x: 12, y: 12 }, [...arrows, label].join(" "), "rotation-illustration");
    if (arrows.size > 1) {
      for (const [node, arrow] of directions) {
        const render = renders.get(node.id);
        if (render)
          addBadge(render.group, render.primaryShape.offset(), arrow, "rotation-direction");
      }
    }
  }

  function advance(seconds: number) {
    if (!moving) return;
    for (const body of bodies.values()) {
      body.elapsed += seconds;
      const frame = evaluateRotation(canvas, body.projected, body.elapsed);
      if (frame) body.shape.rotation(frame.degrees);
    }
  }

  return {
    sync,
    advance,
    isMoving: () => moving,
    destroy() {
      bodies.clear();
      clearBadges();
    },
  };
}
