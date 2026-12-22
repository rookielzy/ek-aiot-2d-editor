import { alignLocalOverlay } from "./localOverlay";
import Konva from "konva";
import { motionFieldKey } from "../../types/schema";
import { mechanicalProperties } from "../../runtime/mechanical";
import type { Mechanical, NodeInstance } from "../../types/schema";
import type { NodeBindingValues, FeedbackIssues, BindingRuntimeValue } from "../../types/runtime";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { MotionPreview } from "./publicTypes";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";

function binary(value: BindingRuntimeValue | undefined) {
  return value === true || value === 1 ? true : value === false || value === 0 ? false : null;
}
function drawParts(
  parts: Konva.Group,
  rule: Extract<Mechanical, { kind: "swing" | "belt" }>,
  w: number,
  h: number,
) {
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
    return (phase: number) =>
      arm.rotation(rule.baseAngle + rule.amplitude * Math.sin(phase * 2 * Math.PI));
  } else {
    const vertical = rule.axis === "y";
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
    return (phase: number) => line.dashOffset(-phase * rule.spacing);
  }
}
type Update = (values: NodeBindingValues | undefined, issues: FeedbackIssues) => void;
export function createMechanicalPlayback(rate: (id: string) => number) {
  const updates = new Set<Update>();
  const layers = new Set<Konva.Group>();
  const follow = new Map<Konva.Group, Konva.Rect>();
  const moving = new Map<string, (seconds: number) => void>();
  const lastDirections = new Map<string, { field: string; negative: boolean }>();
  const phases = new Map<string, number>();
  function reset() {
    for (const layer of layers) layer.destroy();
    layers.clear();
    updates.clear();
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
      const { width: w, height: h } = node.visual;
      const layer = new Konva.Group({ listening: false });
      layers.add(layer);
      render.primaryShape.getParent()!.add(layer);
      layer.zIndex(render.primaryShape.zIndex() + 1);
      keep.add(id);
      let paint: (phase: number) => void;
      if (rule.kind === "swing" || rule.kind === "belt") {
        const parts = new Konva.Group();
        layer.add(parts);
        if (render.primaryShape instanceof Konva.Rect) {
          follow.set(parts, render.primaryShape);
          alignLocalOverlay(parts, render.primaryShape);
        }

        paint = drawParts(parts, rule, w, h);
      }
      const marker = badge(layer, { x: 0, y: h + 4 }, "", "mechanical-feedback");
      const secondaryId = mechanicalProperties(rule)[1];
      let prior:
        | {
            run: boolean | null;
            secondary: BindingRuntimeValue | undefined;
            issue: FeedbackIssues[string] | undefined;
          }
        | undefined;
      const update: Update = (values, errors) => {
        // Missing/ambiguous rotation fields do not invalidate independent device properties.
        const error =
          !preview && !rule.device && Object.prototype.hasOwnProperty.call(errors, id)
            ? errors[id]
            : undefined;
        const issue =
          error === "expired" ||
          error === "bad" ||
          error === "interrupted" ||
          error === "authPaused" ||
          error === "missingDevice"
            ? error
            : undefined;
        const fields =
          !issue && values && Object.prototype.hasOwnProperty.call(values, id)
            ? values[id]
            : undefined;
        const read = (propertyId: string) => {
          const key = motionFieldKey({ device: rule.device, propertyId });
          return fields && Object.prototype.hasOwnProperty.call(fields, key)
            ? fields[key]
            : undefined;
        };
        const run = preview ? true : binary(read(rule.propertyId));
        const secondary = secondaryId ? read(secondaryId) : undefined;
        if (prior && prior.run === run && prior.secondary === secondary && prior.issue === issue)
          return;
        prior = { run, secondary, issue };
        const text = [
          preview ? labels.simulated : "",
          issue
            ? labels[issue]
            : run === null
              ? labels.unknownSignal
              : run
                ? labels.running
                : labels.stopped,
        ];
        if (rule.kind === "compressor") {
          const load = preview ? true : binary(secondary);
          text.push(
            load === null ? labels.loadUnknown : load ? labels.loadedState : labels.unloadedState,
          );
        } else if (rule.kind === "dryer") {
          const fault = preview ? false : binary(secondary);
          text.push(
            fault === null ? labels.faultUnknown : fault ? "⚠ " + labels.fault : labels.noFault,
          );
        } else {
          const direction = rule.reverse ? -1 : 1;
          let velocity = rule.speed * direction;
          if (rule.kind === "belt") {
            const vertical = rule.axis === "y";
            const speed = rule.speedPropertyId && !preview ? secondary : rule.speed;
            const valid = typeof speed === "number" && Math.abs(speed) <= 2000;
            velocity = valid ? (direction * speed) / rule.spacing : 0;
            if (!valid) text.push(labels.speedUnknown);
            // Zero speed has no sign. Keep the last direction for this sensor only.
            let negative = valid && speed < 0;
            if (rule.speedPropertyId && !preview && valid && run !== null) {
              const last = lastDirections.get(id);
              if (speed === 0 && last?.field === rule.speedPropertyId) negative = last.negative;
              lastDirections.set(id, { field: rule.speedPropertyId, negative });
            } else lastDirections.delete(id);
            const backwards = rule.reverse !== negative;
            text.push(vertical ? (backwards ? "↑" : "↓") : backwards ? "←" : "→");
          }
          if (!run) phases.delete(id);
          moving.delete(id);
          paint(run ? (phases.get(id) ?? 0) : 0);
          const speed = run ? velocity * rate(id) : 0;
          if (speed)
            moving.set(id, (seconds) => {
              const phase = ((phases.get(id) ?? 0) + seconds * speed) % 1;
              phases.set(id, phase);
              paint(phase);
            });
        }
        marker.text(text.filter(Boolean).join(" · "));
      };
      update(live, issues);
      if (!preview) updates.add(update);
    }
    for (const id of lastDirections.keys()) if (!keep.has(id)) lastDirections.delete(id);
    for (const id of phases.keys()) if (!keep.has(id)) phases.delete(id);
  }
  return {
    sync,
    updateReadings: ((values, issues) => {
      for (const update of updates) update(values, issues);
    }) satisfies Update,
    playing: (id: string) => moving.has(id),
    count: () => moving.size,
    active: () => moving.size > 0,
    advance(seconds: number) {
      for (const [parts, body] of follow) alignLocalOverlay(parts, body);
      for (const paint of moving.values()) paint(seconds);
    },
    clear() {
      reset();
      phases.clear();
      lastDirections.clear();
    },
  };
}
