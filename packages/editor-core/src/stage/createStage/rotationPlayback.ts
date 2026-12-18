import Konva from "konva";
import {
  evaluateRotation,
  evaluateRotationFeedback,
  rotationDegrees,
  ROTATION_FEEDBACK_LABELS,
} from "../../runtime/rotation";
import type { BindingRuntimeValue, FeedbackIssues, NodeBindingValues } from "../../types/runtime";
import type { CanvasConfig, NodeInstance, RotationRule } from "../../types/schema";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { MotionPreview } from "./publicTypes";

interface Body {
  render: NodeRenderRef;
  rule: RotationRule;
  elapsed: number | null;
}

interface FeedbackTarget {
  render: NodeRenderRef;
  marker: Konva.Text;
  propertyId: string;
  value?: BindingRuntimeValue;
  received: boolean;
  issue?: FeedbackIssues[string];
}

interface LiveInputs {
  values?: NodeBindingValues;
  issues: FeedbackIssues;
}

function read(inputs: LiveInputs, id: string, key: string) {
  const { values, issues } = inputs;
  const fields =
    values && Object.prototype.hasOwnProperty.call(values, id) ? values[id] : undefined;
  return {
    value: fields && Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : undefined,
    issue: Object.prototype.hasOwnProperty.call(issues, id) ? issues[id] : undefined,
  };
}

function badge(
  parent: Konva.Layer | Konva.Group,
  position: { x: number; y: number },
  text: string,
  name: string,
) {
  const label = new Konva.Label({ ...position, listening: false });
  const marker = new Konva.Text({ name, text, padding: 6, fontSize: 13, fill: "#ffffff" });
  label.add(new Konva.Tag({ fill: "#78350f", cornerRadius: 4 }));
  label.add(marker);
  parent.add(label);
  return marker;
}

function restore(render: NodeRenderRef) {
  render.primaryShape.setAttrs({ x: 0, y: 0, offsetX: 0, offsetY: 0, rotation: 0 });
}

export function createRotationPlayback(uiLayer: Konva.Layer) {
  // A material refresh keeps the same node snapshot. A new document replaces it.
  const bodies = new Map<NodeInstance, Body>();
  const targets = new Map<NodeInstance, FeedbackTarget>();
  const legend: Konva.Text[] = [];
  let canvas: CanvasConfig;
  let messages: StageUiMessages;
  let moving = false;

  function clearBadges() {
    for (const target of targets.values()) target.marker.getParent()?.destroy();
    targets.clear();
  }

  function clearLegend() {
    for (const marker of legend) marker.getParent()?.destroy();
    legend.length = 0;
  }

  function updateLegend() {
    clearLegend();
    const directions = new Set<string>();
    moving = false;
    const arrow = (rule: RotationRule) => (rule.direction === "clockwise" ? "↻" : "↺");
    for (const { rule } of bodies.values()) {
      directions.add(arrow(rule));
      if (rule.rpm > 0) moving = true;
    }
    if (!directions.size) return;
    const label = [...directions, messages.rotationIllustration ?? "示意旋转"].join(" ");
    legend.push(badge(uiLayer, { x: 12, y: 12 }, label, "rotation-illustration"));
    if (directions.size > 1) {
      for (const { render, rule } of bodies.values())
        legend.push(
          badge(render.group, render.primaryShape.offset(), arrow(rule), "rotation-direction"),
        );
    }
  }

  function apply(
    node: NodeInstance,
    projected: NodeInstance,
    render: NodeRenderRef,
    previous?: Body,
    simulated = false,
  ) {
    const rule = projected.motion?.rotation;
    if (!rule) return;
    const target = targets.get(node);
    if (target && rule.feedback) {
      const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
      const { value, issue, received } = target;
      const state =
        value === undefined && (issue || received)
          ? (issue ?? "interrupted")
          : evaluateRotationFeedback(rule.feedback, value);
      const text =
        state === "unmatched"
          ? labels.unmatched + " " + JSON.stringify(value).slice(0, 48)
          : labels[state];
      target.marker.text(simulated ? labels.simulated + " · " + text : text);
    }
    // A sibling may keep the shared clock alive during this device's outage.
    const elapsed = previous?.elapsed ?? (rule.feedback ? null : 0);
    const frame = evaluateRotation(canvas, projected, elapsed ?? 0, target?.value);
    if (!frame) {
      if (bodies.delete(node)) restore(render);
      return;
    }
    bodies.set(node, { render, rule, elapsed });
    render.primaryShape.setAttrs({
      x: frame.pivotX,
      y: frame.pivotY,
      offsetX: frame.pivotX,
      offsetY: frame.pivotY,
      rotation: frame.degrees,
    });
  }

  function updateReadings(inputs: LiveInputs) {
    let changed = false;
    for (const [node, target] of targets) {
      const { value, issue } = read(inputs, node.id, target.propertyId);
      if (value === target.value && issue === target.issue) continue;
      target.value = value;
      target.issue = issue;
      if (value !== undefined) target.received = true;
      const previous = bodies.get(node);
      apply(node, node, target.render, previous);
      if (!!previous !== bodies.has(node)) changed = true;
    }
    if (changed) {
      updateLegend();
      uiLayer.batchDraw();
    }
  }

  function sync(
    config: CanvasConfig,
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    ui: StageUiMessages,
    preview: MotionPreview | null,
    live?: LiveInputs,
  ) {
    canvas = config;
    messages = ui;
    const previous = new Map(bodies);
    const lastReadings = new Map(targets);
    bodies.clear();
    clearBadges();
    for (const [id, node] of nodes) {
      if (preview && preview.scope !== "canvas" && preview.nodeId !== id) continue;
      const simulated = preview?.nodeId === id;
      const projected = simulated ? { ...node, motion: { rotation: preview.rotation } } : node;
      const render = renders.get(id);
      const rule = projected.motion?.rotation;
      if (!render || !rule?.enabled || !node.visual.visible) continue;
      const propertyId = rule.feedback?.propertyId;
      if (propertyId) {
        const input = live
          ? read(live, id, propertyId)
          : { value: simulated ? preview.sample : undefined };
        targets.set(node, {
          ...input,
          propertyId,
          render,
          received: !!live && (input.value !== undefined || !!lastReadings.get(node)?.received),
          marker: badge(render.group, { x: 0, y: node.visual.height + 4 }, "", "rotation-feedback"),
        });
      }
      apply(node, projected, render, previous.get(node), simulated);
    }
    for (const [node, { render }] of previous) {
      if (
        !bodies.has(node) &&
        bodies.get(nodes.get(node.id) ?? node)?.render.primaryShape !== render.primaryShape
      )
        restore(render);
    }
    updateLegend();
  }

  function advance(seconds: number) {
    if (!moving) return;
    for (const body of bodies.values()) {
      if (body.elapsed === null) {
        body.elapsed = 0;
        continue;
      }
      if (!body.rule.rpm) continue;
      body.elapsed += seconds;
      body.render.primaryShape.rotation(rotationDegrees(body.rule, body.elapsed));
    }
  }

  function clear() {
    for (const { render } of bodies.values()) restore(render);
    bodies.clear();
    clearBadges();
    clearLegend();
    moving = false;
  }

  return { sync, updateReadings, advance, isMoving: () => moving, clear };
}
