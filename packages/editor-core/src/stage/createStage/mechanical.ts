import { alignLocalOverlay } from "./localOverlay";
import Konva from "konva";
import type { NodeInstance } from "../../types/schema";
import type { NodeBindingValues, FeedbackIssues, BindingRuntimeValue } from "../../types/runtime";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { MotionPreview } from "./publicTypes";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";

function binary(value: BindingRuntimeValue | undefined) {
  return value === true || value === 1 ? true : value === false || value === 0 ? false : null;
}
export function createMechanicalPlayback(rate: (id: string) => number) {
  const layers = new Set<Konva.Group>();
  const follow = new Map<Konva.Group, Konva.Rect>();
  const moving = new Map<string, (seconds: number) => void>();
  const phases = new Map<string, number>();
  function reset() {
    for (const layer of layers) layer.destroy();
    layers.clear();
    follow.clear();
    moving.clear();
  }
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    messages: StageUiMessages,
    preview: MotionPreview | null,
    live: NodeBindingValues | undefined,
    issues: FeedbackIssues,
  ) {
    reset();
    const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    const keep = new Set<string>();
    for (const [id, node] of nodes) {
      if (preview && (preview.nodeId !== id || !("mechanical" in preview))) continue;
      const rule =
        preview && "mechanical" in preview ? preview.mechanical : node.motion?.mechanical;
      const render = renders.get(id);
      if (!rule?.enabled || !render || render.materialWarningFrame || !node.visual.visible)
        continue;
      const values =
        live &&
        Object.prototype.hasOwnProperty.call(live, id) &&
        !(Object.prototype.hasOwnProperty.call(issues, id) && issues[id])
          ? live[id]
          : undefined;
      const read = (key: string) =>
        values && Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;
      const run = preview ? true : binary(read(rule.propertyId));
      const { width: w, height: h } = node.visual;
      const layer = new Konva.Group({ listening: false });
      layers.add(layer);
      render.primaryShape.getParent()!.add(layer);
      layer.zIndex(render.primaryShape.zIndex() + 1);
      const text = [
        preview ? labels.simulated : "",
        run === null ? labels.unknownSignal : run ? labels.running : labels.stopped,
      ];
      if (rule.kind === "compressor") {
        const load = preview ? true : binary(read(rule.loadPropertyId));
        text.push(
          load === null ? labels.loadUnknown : load ? labels.loadedState : labels.unloadedState,
        );
      } else if (rule.kind === "dryer") {
        const fault = preview ? false : binary(read(rule.faultPropertyId));
        text.push(
          fault === null ? labels.faultUnknown : fault ? "⚠ " + labels.fault : labels.noFault,
        );
      } else {
        const parts = new Konva.Group();
        layer.add(parts);
        if (render.primaryShape instanceof Konva.Rect) {
          follow.set(parts, render.primaryShape);
          alignLocalOverlay(parts, render.primaryShape);
        }
        const direction = rule.reverse ? -1 : 1;
        let velocity = rule.speed * direction;
        let paint: (phase: number) => void;
        if (rule.kind === "swing") {
          const size = Math.min(w, h);
          const arm = new Konva.Group({
            name: "swing-arm",
            x: (w * rule.pivotX) / 100,
            y: (h * rule.pivotY) / 100,
          });
          arm.add(
            new Konva.Line({
              points: [0, 0, size * 0.4, 0],
              stroke: "#164e63",
              strokeWidth: size * 0.1,
              lineCap: "round",
            }),
            new Konva.Circle({ radius: size * 0.08, fill: "#fbbf24", stroke: "#164e63" }),
          );
          parts.add(arm);
          paint = (phase) =>
            arm.rotation(rule.baseAngle + rule.amplitude * Math.sin(phase * 2 * Math.PI));
        } else {
          const vertical = rule.axis === "y";
          const speed = rule.speedPropertyId && !preview ? read(rule.speedPropertyId) : rule.speed;
          const valid = typeof speed === "number" && Math.abs(speed) <= 2000;
          velocity = valid ? (direction * speed) / rule.spacing : 0;
          if (!valid) text.push(labels.speedUnknown);
          const backwards = velocity ? velocity < 0 : rule.reverse;
          text.push(vertical ? (backwards ? "↑" : "↓") : backwards ? "←" : "→");
          const points = vertical ? [w / 2, 0, w / 2, h] : [0, h / 2, w, h / 2];
          const thickness = Math.min(w, h) * 0.42;
          const dots = rule.texture === "dots";
          const dash = dots ? 0.01 : rule.spacing * 0.45;
          const line = new Konva.Line({
            name: "belt-texture",
            points,
            stroke: "#67e8f9",
            strokeWidth: dots ? Math.min(rule.spacing * 0.6, thickness * 0.7) : thickness * 0.72,
            dash: [dash, rule.spacing - dash],
            lineCap: dots ? "round" : "butt",
          });

          const track = new Konva.Group({ clipX: 0, clipY: 0, clipWidth: w, clipHeight: h });
          track.add(new Konva.Line({ points, stroke: "#164e63", strokeWidth: thickness }), line);
          parts.add(track);
          paint = (phase) => line.dashOffset(-phase * rule.spacing);
        }
        if (run) keep.add(id);
        paint(run ? (phases.get(id) ?? 0) : 0);
        const speed = run ? velocity * rate(id) : 0;
        if (speed)
          moving.set(id, (seconds) => {
            const phase = ((phases.get(id) ?? 0) + seconds * speed) % 1;
            phases.set(id, phase);
            paint(phase);
          });
      }
      badge(layer, { x: 0, y: h + 4 }, text.filter(Boolean).join(" · "), "mechanical-feedback");
    }
    for (const id of phases.keys()) if (!keep.has(id)) phases.delete(id);
  }
  return {
    sync,
    active: () => moving.size > 0,
    advance(seconds: number) {
      for (const [parts, body] of follow) alignLocalOverlay(parts, body);
      for (const paint of moving.values()) paint(seconds);
    },
    clear() {
      reset();
      phases.clear();
    },
  };
}
