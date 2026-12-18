import Konva from "konva";
import {
  evaluateRotation,
  evaluateRotationFeedback,
  ROTATION_FEEDBACK_LABELS,
} from "../../runtime/rotation";
import type { BindingRuntimeValue, FeedbackIssues, NodeBindingValues } from "../../types/runtime";
import type { CanvasConfig, NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";
import type { MotionPreview } from "./publicTypes";

export function createRotationPlayback(uiLayer: Konva.Layer) {
  // A material refresh rebuilds the Konva tree for the same node snapshot.
  // A replacement document supplies fresh nodes, even when it reuses IDs.
  const bodies = new Map<
    NodeInstance,
    {
      shape: Konva.Shape;
      elapsed: number | null;
      projected: NodeInstance;
      value?: BindingRuntimeValue;
    }
  >();
  const readings = new Map<
    NodeInstance,
    { value?: BindingRuntimeValue; received: boolean; issue?: FeedbackIssues[string] }
  >();

  function read(values: NodeBindingValues | undefined, node: NodeInstance, key: string) {
    const fields =
      values && Object.prototype.hasOwnProperty.call(values, node.id) ? values[node.id] : undefined;
    return fields && Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : undefined;
  }

  function readingsChanged(values: NodeBindingValues | undefined, issues: FeedbackIssues) {
    for (const [node, previous] of readings) {
      const key = node.motion?.rotation.feedback?.propertyId;
      if (previous.issue !== issues[node.id]) return true;
      if (key && read(values, node, key) !== previous.value) return true;
    }
    return false;
  }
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
    values?: NodeBindingValues,
    labels = ROTATION_FEEDBACK_LABELS.zh,
    issues: FeedbackIssues = {},
  ) {
    canvas = config;
    const directions = new Map<NodeInstance, string>();
    moving = false;
    const previous = new Map(bodies);
    bodies.clear();
    const lastReadings = new Map(readings);
    readings.clear();
    clearBadges();
    if (playing) {
      for (const [id, node] of nodes) {
        if (preview && preview.scope !== "canvas" && preview.nodeId !== id) continue;
        const projected =
          preview?.nodeId === id ? { ...node, motion: { rotation: preview.rotation } } : node;
        const render = renders.get(id);
        const rule = projected.motion?.rotation;
        if (!render || !rule?.enabled || !node.visual.visible) continue;
        const shape = render.primaryShape;
        let value: BindingRuntimeValue | undefined;
        if (rule.feedback?.propertyId) {
          value =
            preview?.nodeId === id ? preview.sample : read(values, node, rule.feedback.propertyId);
          const received =
            values !== undefined && (value !== undefined || !!lastReadings.get(node)?.received);
          const issue = Object.prototype.hasOwnProperty.call(issues, id) ? issues[id] : undefined;
          readings.set(node, { value, received, issue });
          const state =
            value === undefined && (issue || received)
              ? (issue ?? "interrupted")
              : evaluateRotationFeedback(rule.feedback, value);
          const text =
            state === "unmatched"
              ? labels.unmatched + " " + JSON.stringify(value).slice(0, 48)
              : labels[state];
          addBadge(render.group, { x: 0, y: node.visual.height + 4 }, text, "rotation-feedback");
        }
        // A sibling can keep the shared clock running across this device's outage.
        // Establish this body's own origin on its first active frame.
        const elapsed = previous.get(node)?.elapsed ?? (rule.feedback ? null : 0);
        const frame = evaluateRotation(config, projected, elapsed ?? 0, value);
        if (!frame) continue;
        bodies.set(node, { shape, elapsed, projected, value });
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
      if (body.elapsed === null) {
        body.elapsed = 0;
        continue;
      }
      body.elapsed += seconds;
      const frame = evaluateRotation(canvas, body.projected, body.elapsed, body.value);
      if (frame) body.shape.rotation(frame.degrees);
    }
  }

  return {
    sync,
    readingsChanged,
    advance,
    isMoving: () => moving,
    destroy() {
      readings.clear();
      bodies.clear();
      clearBadges();
    },
  };
}
