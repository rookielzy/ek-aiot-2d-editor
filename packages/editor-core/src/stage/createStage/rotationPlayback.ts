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
import { rotationSample, rotationStop } from "../../runtime/rotationTiming";
import type { CreateStageOptions, MotionPreview } from "./publicTypes";

interface Body {
  render: NodeRenderRef;
  rule: RotationRule;
  state: RotationState;
  awaitingFrame: boolean;
  released?: boolean;
  elapsedMs: number;
  stopping?: ReturnType<typeof rotationStop> & { elapsed: number };
  ended?: "completed" | "stopped";
}

function needsRotationFrame({ state, ended, stopping }: Body) {
  if (ended) return false;
  if (stopping) return true;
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

export function createRotationPlayback(
  uiLayer: Konva.Layer,
  onEnd?: CreateStageOptions["onRotationEnd"],
) {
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
    for (const body of bodies.values()) {
      const { rule, state } = body;
      if (needsRotationFrame(body)) moving = true;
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
    const normalStop =
      rule.feedback && evaluateRotationFeedback(rule.feedback, target?.value) === "stopped";
    if (previous && normalStop && rule.timing) {
      const body = { ...previous, render, released: true };
      bodies.set(node, body);
      render.primaryShape.setAttrs({
        x: (node.visual.width * rule.pivotX) / 100,
        y: (node.visual.height * rule.pivotY) / 100,
        offsetX: (node.visual.width * rule.pivotX) / 100,
        offsetY: (node.visual.height * rule.pivotY) / 100,
        rotation: body.state.degrees,
      });
      control(node, "stop");
      return;
    }
    const awaitingFrame = previous?.awaitingFrame ?? !!target;
    const frame = evaluateRotation(canvas, projected, 0, target?.value, target?.numeric);
    if (!frame) {
      if (previous && !previous.ended && previous.rule.timing) onEnd?.(node.id, "interrupted");
      if (bodies.delete(node)) restore(render);
      return;
    }
    if (previous?.released) previous = undefined;
    const state = retargetRotation(rule, frame.parameter?.value ?? rule.rpm, previous?.state);
    const changed =
      previous && JSON.stringify(rule.timing) !== JSON.stringify(previous.rule.timing);
    const body: Body = {
      render,
      rule,
      state,
      awaitingFrame,
      elapsedMs: changed ? 0 : (previous?.elapsedMs ?? 0),
      stopping: changed ? undefined : previous?.stopping,
      ended: changed ? undefined : previous?.ended,
    };
    if (rule.timing && (!previous || changed)) state.degrees = frame.degrees;
    bodies.set(node, body);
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
      if (target.numericId || node.motion?.rotation.timing || !!previous !== bodies.has(node))
        changed = true;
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

  function control(node: NodeInstance, action: "trigger" | "stop") {
    const body = bodies.get(node);
    if (!body || body.rule.parameter) return;
    if (action === "trigger") {
      if (!body.ended && body.rule.timing?.retrigger === "ignore") return;
      body.stopping = undefined;
      body.elapsedMs = 0;
      body.ended = undefined;
      body.state.degrees = rotationSample(body.rule, 0).degrees;
      body.render.primaryShape.rotation(body.state.degrees);
    } else {
      if (body.ended || body.stopping) return;
      body.stopping = {
        ...rotationStop(body.rule, body.elapsedMs, body.state.degrees),
        elapsed: 0,
      };
      advanceStop(node, body, 0);
    }
    moving = Array.from(bodies.values()).some(needsRotationFrame);
  }

  function advanceStop(node: NodeInstance, body: Body, ms: number) {
    const stop = body.stopping!;
    stop.elapsed += ms;
    const progress = stop.duration ? Math.min(1, stop.elapsed / stop.duration) : 1;
    body.state.degrees = stop.at(progress);
    body.render.primaryShape.rotation(body.state.degrees);
    if (progress === 1) {
      body.stopping = undefined;
      body.ended = "stopped";
      onEnd?.(node.id, body.ended);
    }
  }

  function advance(seconds: number) {
    if (!moving) return false;
    moving = false;
    for (const [node, body] of bodies) {
      if (body.awaitingFrame) body.awaitingFrame = false;
      else if (needsRotationFrame(body)) {
        const ms = seconds * 1000 * (body.rule.timing?.rate ?? 1);
        if (body.stopping) advanceStop(node, body, ms);
        else if (body.rule.timing) {
          body.elapsedMs += ms;
          const sample = rotationSample(body.rule, body.elapsedMs);
          body.state.degrees = sample.degrees;
          if (sample.completed) {
            body.ended = "completed";
            onEnd?.(node.id, body.ended);
          }
        } else advanceRotation(body.state, seconds);
        body.render.primaryShape.rotation(body.state.degrees);
      }
      if (needsRotationFrame(body)) moving = true;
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

  return { control, sync, updateReadings, advance, isMoving: () => moving, clear };
}
