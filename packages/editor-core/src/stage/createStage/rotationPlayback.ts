import Konva from "konva";
import { evaluateRotation } from "../../runtime/rotation";
import type { CanvasConfig, NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";

export function createRotationPlayback(uiLayer: Konva.Layer) {
  const bodies = new Map<Konva.Shape, NodeInstance>();
  let canvas: CanvasConfig;
  let elapsed = 0;
  let moving = false;
  let badge: Konva.Label | undefined;

  function sync(
    playing: boolean,
    config: CanvasConfig,
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    label = "示意旋转",
  ) {
    canvas = config;
    const directions = new Set<string>();
    moving = false;
    for (const [shape, node] of bodies) {
      if (
        !playing ||
        renders.get(node.id)?.primaryShape !== shape ||
        !nodes.has(node.id) ||
        !evaluateRotation(canvas, nodes.get(node.id)!, elapsed)
      ) {
        shape.setAttrs({ x: 0, y: 0, offsetX: 0, offsetY: 0, rotation: 0 });
        bodies.delete(shape);
      }
    }
    if (!bodies.size) elapsed = 0;
    if (playing && config.motion?.purpose === "process") {
      for (const [id, node] of nodes) {
        const shape = renders.get(id)?.primaryShape;
        const frame = evaluateRotation(config, node, elapsed);
        const rule = node.motion?.rotation;
        if (!shape || !frame || !rule) continue;
        bodies.set(shape, node);
        shape.setAttrs({
          x: frame.pivotX,
          y: frame.pivotY,
          offsetX: frame.pivotX,
          offsetY: frame.pivotY,
          rotation: frame.degrees,
        });
        if (rule.rpm > 0) moving = true;
        directions.add(rule.direction === "clockwise" ? "↻" : "↺");
      }
    }
    // Keep the legend readable at every zoom level, including a paused frame.
    badge?.destroy();
    badge = undefined;
    if (bodies.size) {
      badge = new Konva.Label({ x: 12, y: 12, listening: false });
      badge.add(new Konva.Tag({ fill: "#78350f", cornerRadius: 4 }));
      badge.add(
        new Konva.Text({
          name: "rotation-illustration",
          text: [...directions, label].join(" "),
          padding: 6,
          fontSize: 13,
          fill: "#ffffff",
        }),
      );
      uiLayer.add(badge);
    }
  }

  function advance(seconds: number) {
    if (!moving) return;
    elapsed += seconds;
    for (const [shape, node] of bodies) {
      const frame = evaluateRotation(canvas, node, elapsed);
      if (frame) shape.rotation(frame.degrees);
    }
  }

  return {
    sync,
    advance,
    isMoving: () => moving,
    destroy() {
      bodies.clear();
      badge?.destroy();
    },
  };
}
