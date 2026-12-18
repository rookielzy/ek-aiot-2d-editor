import Konva from "konva";
import {
  evaluateRotation,
  evaluateRotationFeedback,
  retargetRotation,
  advanceRotation,
  type RotationState,
  evaluateRotationParameter,
  ROTATION_FEEDBACK_LABELS,
} from "../../runtime/rotation";
import type { BindingRuntimeValue, FeedbackIssues, NodeBindingValues } from "../../types/runtime";
import { rotationProperty } from "../../types/schema";
import type { CanvasConfig, NodeInstance, RotationRule } from "../../types/schema";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { MotionPreview } from "./publicTypes";

interface Body {
  render: NodeRenderRef;
  rule: RotationRule;
  state: RotationState;
  awaitingFrame: boolean;
}

function needsRotationFrame(state: RotationState) {
  return state.remaining > 0 || (!state.angle && state.current !== 0);
}

interface FeedbackTarget {
  render: NodeRenderRef;
  marker: Konva.Text;
  propertyId?: string;
  numericId?: string;
  numeric?: BindingRuntimeValue;
  numericReceived: boolean;
  value?: BindingRuntimeValue;
  received: boolean;
  issue?: FeedbackIssues[string];
}

interface LiveInputs {
  values?: NodeBindingValues;
  issues: FeedbackIssues;
}

function read(inputs: LiveInputs, id: string, key?: string) {
  const { values, issues } = inputs;
  const fields =
    values && Object.prototype.hasOwnProperty.call(values, id) ? values[id] : undefined;
  return {
    value:
      key && fields && Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : undefined,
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
    let hasIllustration = false;
    moving = false;
    const arrow = (rule: RotationRule) => (rule.direction === "clockwise" ? "↻" : "↺");
    for (const { rule, state } of bodies.values()) {
      if (needsRotationFrame(state)) moving = true;
      if (rotationProperty(rule)) continue;
      hasIllustration = true;
      if (!state.angle) directions.add(arrow(rule));
    }
    if (!hasIllustration) return;
    const label = [...directions, messages.rotationIllustration ?? "示意旋转"].join(" ");
    legend.push(badge(uiLayer, { x: 12, y: 12 }, label, "rotation-illustration"));
    if (directions.size > 1) {
      for (const { render, rule } of bodies.values())
        if (!rule.parameter)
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
    if (target) {
      const parts: string[] = [];
      const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
      const { value, issue, received } = target;
      if (rule.feedback) {
        const state =
          value === undefined && (issue || received)
            ? (issue ?? "interrupted")
            : evaluateRotationFeedback(rule.feedback, value);
        const text =
          state === "unmatched"
            ? labels.unmatched + " " + JSON.stringify(value).slice(0, 48)
            : labels[state];
        parts.push(text);
      }
      const { numeric, numericId, numericReceived } = target;
      if (numericId && rule.parameter) {
        const mapped = evaluateRotationParameter(rule.parameter, numeric);
        const reading =
          numeric === undefined
            ? labels[issue ?? (numericReceived ? "interrupted" : "waiting")]
            : numeric === null
              ? labels.empty
              : !mapped
                ? labels.wrongType
                : `${simulated ? "" : labels.measured + " "}${numeric} → ${rule.parameter.source === "linear" ? labels.illustrated + " " : ""}${mapped.value}${rule.parameter.target === "angle" ? "°" : " rpm"}${mapped.clamped ? " · " + labels.clamped : ""}`;
        parts.push(numericId + " · " + reading);
      }
      if (simulated) parts.unshift(labels.simulated);
      target.marker.text(parts.join(" · "));
    }
    // A sibling may keep the shared clock alive during this device's outage.
    const awaitingFrame = previous?.awaitingFrame ?? !!target;
    const frame = evaluateRotation(canvas, projected, 0, target?.value, target?.numeric);
    if (!frame) {
      if (bodies.delete(node)) restore(render);
      return;
    }
    const state = retargetRotation(rule, frame.parameter?.value ?? rule.rpm, previous?.state);
    bodies.set(node, { render, rule, state, awaitingFrame });
    render.primaryShape.setAttrs({
      x: frame.pivotX,
      y: frame.pivotY,
      offsetX: frame.pivotX,
      offsetY: frame.pivotY,
      rotation: state.degrees,
    });
  }

  function updateReadings(inputs: LiveInputs) {
    let changed = false;
    for (const [node, target] of targets) {
      const { value, issue } = read(inputs, node.id, target.propertyId);
      const numeric = read(inputs, node.id, target.numericId).value;
      if (value === target.value && numeric === target.numeric && issue === target.issue) continue;
      target.numeric = numeric;
      if (numeric !== undefined) target.numericReceived = true;
      target.value = value;
      target.issue = issue;
      if (value !== undefined) target.received = true;
      const previous = bodies.get(node);
      apply(node, node, target.render, previous);
      if (target.numericId || !!previous !== bodies.has(node)) changed = true;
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
      const numericId = rotationProperty(rule);
      if (propertyId || numericId) {
        const numeric = live
          ? read(live, id, numericId).value
          : simulated
            ? preview.numericSample
            : undefined;
        const input = live
          ? read(live, id, propertyId)
          : { value: simulated ? preview.sample : undefined };
        targets.set(node, {
          ...input,
          propertyId,
          numericId,
          numeric,
          numericReceived:
            !!live && (numeric !== undefined || !!lastReadings.get(node)?.numericReceived),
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
    if (!moving) return false;
    moving = false;
    for (const body of bodies.values()) {
      if (body.awaitingFrame) body.awaitingFrame = false;
      else if (needsRotationFrame(body.state)) {
        advanceRotation(body.state, seconds);
        body.render.primaryShape.rotation(body.state.degrees);
      }
      if (needsRotationFrame(body.state)) moving = true;
    }
    return !moving;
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
