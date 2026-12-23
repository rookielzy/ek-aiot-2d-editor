import { resolveImpeller } from "../../materials/svgImport";
import { parseMappingTable } from "../../runtime/parameterMapping";
import { createTemporalTrigger } from "../../runtime/temporal";
import { evaluateCondition } from "../../runtime/conditions";
import { motionSampleKey, motionUnitKey, motionFieldKey, motionIssueKey } from "../../types/schema";
import { mountValveHandle } from "./valveHandle";
import { mountPivot } from "./pivotHandle";
import { mountImpeller } from "./pumpImpeller";
import Konva from "konva";
import {
  mapDirection,
  evaluateRotation,
  resolveRotationInput,
  valveLimit,
  evaluateRotationFeedback,
  retargetRotation,
  advanceRotation,
  type RotationState,
  evaluateRotationParameter,
  ROTATION_FEEDBACK_LABELS,
} from "../../runtime/rotation";
import type { BindingRuntimeValue, FeedbackIssues, NodeBindingValues } from "../../types/runtime";
import {
  rotationParameterIssueKey,
  rotationFeedbackProperty,
  rotationProperty,
  rotationReadingKey,
} from "../../types/schema";
import type { CanvasConfig, NodeInstance, RotationRule } from "../../types/schema";
import type { NodeRenderRef, StageUiMessages } from "../types";
import { retimeRotation, rotationSample, rotationStop } from "../../runtime/rotationTiming";
import type { CreateStageOptions, MotionPreview } from "./publicTypes";

interface Body {
  render: NodeRenderRef;
  rule: RotationRule;
  state: RotationState;
  awaitingFrame: boolean;
  stoppedByFeedback?: boolean;
  clockwise: boolean;
  phaseOffset: number;
  elapsedMs: number;
  lastMovingRpm: number;
  stopping?: ReturnType<typeof rotationStop> & { elapsed: number };
  ended?: "completed" | "stopped";
}

function timelineChanged(a: RotationRule, b: RotationRule) {
  const old = a.timing,
    next = b.timing;
  if (!old || !next) return old !== next;
  return (
    old.delayMs !== next.delayMs ||
    old.intervalMs !== next.intervalMs ||
    old.initialPercent !== next.initialPercent ||
    old.iterations !== next.iterations ||
    old.alternate !== next.alternate ||
    old.easing !== next.easing
  );
}

function needsRotationFrame({ state, ended, stopping }: Body) {
  if (ended) return false;
  if (stopping) return true;
  return state.remaining > 0 || (!state.angle && state.current !== 0);
}

type TriggerEvent = ReturnType<ReturnType<typeof createTemporalTrigger>["advance"]>;
interface FeedbackTarget {
  condition?: BindingRuntimeValue;
  deadline?: number;
  gate?: ReturnType<typeof createTemporalTrigger>;
  timer?: ReturnType<typeof setTimeout>;
  until?: number;
  render: NodeRenderRef;
  marker: Konva.Text;
  part?: ReturnType<typeof mountImpeller>;
  propertyId?: string;
  directionValue?: BindingRuntimeValue;
  numericId?: string;
  numeric?: BindingRuntimeValue;
  numericReceived: boolean;
  numericIssue?: FeedbackIssues[string];
  last?: Partial<Record<"feedback" | "parameter", BindingRuntimeValue>>;
  value?: BindingRuntimeValue;
  received: boolean;
  issue?: FeedbackIssues[string];
}

interface LiveInputs {
  time?: number;
  values?: NodeBindingValues;
  issues: FeedbackIssues;
}

function readDirection(inputs: LiveInputs, id: string, rule?: RotationRule) {
  const input = rule?.directionInput;
  if (input && !inputs.issues[motionIssueKey(id, input)])
    return read({ values: inputs.values, issues: {} }, id, motionFieldKey(input)).value;
}
function numericKey(rule?: RotationRule) {
  if (rule?.parameterPending) return undefined;
  return rule?.parameter?.source !== "constant" && rule?.parameter?.device
    ? rotationReadingKey("parameter")
    : rotationProperty(rule);
}
function readParameter(inputs: LiveInputs, id: string, rule?: RotationRule) {
  const key = numericKey(rule);
  if (!rule?.feedback) return read(inputs, id, key);
  const issue = inputs.issues[rotationParameterIssueKey(id)];
  if (issue) return { value: undefined, issue };
  const result = read({ ...inputs, issues: {} }, id, key);
  if (
    result.value !== undefined ||
    rule.feedback.device ||
    rule.parameter?.source === "constant" ||
    rule.parameter?.device ||
    !key
  )
    return result;
  const feedback = read(inputs, id, rotationFeedbackProperty(rule));
  return {
    value: undefined,
    issue: feedback.issue ?? (feedback.value !== undefined ? ("missingField" as const) : undefined),
  };
}
function readRun(
  inputs: LiveInputs,
  id: string,
  rule?: RotationRule,
  gate?: FeedbackTarget["gate"],
): ReturnType<typeof read> & {
  event?: TriggerEvent;
} {
  if (!rule?.conditions)
    return read(
      inputs,
      id,
      rule?.feedback?.device || (rule?.target?.kind === "valve" && rule.target.device)
        ? rotationReadingKey("feedback")
        : rotationFeedbackProperty(rule),
    );
  let sampleId: string | undefined;
  let received = false;
  const reading = evaluateCondition(rule.conditions, (leaf) => {
    const scoped = { values: inputs.values, issues: {} };
    const unit = read(scoped, id, motionUnitKey(leaf)).value;
    const value = read(scoped, id, motionFieldKey(leaf)).value;
    const issue = inputs.issues[motionIssueKey(id, leaf)];
    if (value !== undefined || (issue && issue !== "interrupted" && issue !== "authPaused"))
      received = true;
    if (gate && rule.trigger?.mode === "delta") {
      const stamp = read(scoped, id, motionSampleKey(leaf)).value;
      sampleId = JSON.stringify([inputs.time ?? stamp, value]);
    }
    return {
      value,
      unit: typeof unit === "string" ? unit : undefined,
      issue,
    };
  });
  return {
    value: reading.result,
    issue: undefined,
    event: gate?.sample(
      received ? reading : { result: null },
      inputs.time ?? performance.now(),
      sampleId,
    ),
  };
}
function read(inputs: LiveInputs, id: string, key?: string) {
  const { values, issues } = inputs;
  const fields =
    values && Object.prototype.hasOwnProperty.call(values, id) ? values[id] : undefined;
  const present = key && fields && Object.prototype.hasOwnProperty.call(fields, key);
  // Independent inputs bypass unrelated device errors only when they supply a value.
  if (
    !(present && key.startsWith("\0rotation.")) &&
    Object.prototype.hasOwnProperty.call(issues, id) &&
    issues[id]
  )
    return { value: undefined, issue: issues[id] };
  return { value: present ? fields[key] : undefined, issue: undefined };
}

// A live readout must not change the equipment's selection or alignment bounds.
class MotionReadout extends Konva.Label {
  override getClientRect(options: Parameters<Konva.Label["getClientRect"]>[0] = {}) {
    if (options.relativeTo === this.getParent()) return { x: 0, y: 0, width: 0, height: 0 };
    return super.getClientRect(options);
  }
}

export function badge(
  parent: Konva.Layer | Konva.Group,
  position: { x: number; y: number },
  text: string,
  name: string,
) {
  const Label =
    name === "rotation-feedback" || name === "travel-status" || name === "custom-effect"
      ? MotionReadout
      : Konva.Label;
  const label = new Label({ ...position, listening: false });
  const marker = new Konva.Text({ name, text, padding: 6, fontSize: 13, fill: "#ffffff" });
  label.add(new Konva.Tag({ fill: "#78350f", cornerRadius: 4 }));
  label.add(marker);
  parent.add(label);
  return marker;
}

function placeBody(body: Body, pivotX: number, pivotY: number) {
  if (body.rule.target) {
    body.render.primaryShape.rotation(body.state.degrees);
    return;
  }
  body.render.primaryShape.setAttrs({
    x: pivotX,
    y: pivotY,
    offsetX: pivotX,
    offsetY: pivotY,
    rotation: body.state.degrees,
  });
}

function restore(render: NodeRenderRef) {
  render.primaryShape.setAttrs({ x: 0, y: 0, offsetX: 0, offsetY: 0, rotation: 0 });
}

export function createRotationPlayback(
  uiLayer: Konva.Layer,
  rate: (id: string) => number,
  onEnd?: CreateStageOptions["onRotationEnd"],
  material?: CreateStageOptions["resolveMaterialByType"],
  imageCache?: import("../imageCache").ImageCacheHandle,
  wake?: () => void,
) {
  // A material refresh keeps the same node snapshot. A new document replaces it.
  const bodies = new Map<NodeInstance, Body>();
  const targets = new Map<NodeInstance, FeedbackTarget>();
  const legend: Konva.Text[] = [];
  let canvas: CanvasConfig;
  let messages: StageUiMessages;
  const isAdvancing = ([node, body]: [NodeInstance, Body]) =>
    rate(node.id) && needsRotationFrame(body);
  let moving = false;
  let hasTransform = false;

  let pivotHandle: ReturnType<typeof mountPivot> | undefined;
  function clearBadges() {
    pivotHandle?.();
    pivotHandle = undefined;
    for (const target of targets.values()) {
      clearTimeout(target.timer);
      target.part?.restore?.();
      if (target.part && target.part.face !== target.render.bitmap?.face)
        target.part.face.destroy();
      target.marker.getParent()?.destroy();
    }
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
    const arrow = (body: Body) => (body.clockwise ? "↻" : "↺");
    for (const [node, body] of bodies) {
      const { rule, state } = body;
      if (rate(node.id) && needsRotationFrame(body)) moving = true;
      if (rotationProperty(rule)) continue;
      hasIllustration = true;
      if (!state.angle) directions.add(arrow(body));
    }
    if (hasTransform)
      legend.push(
        badge(
          uiLayer,
          { x: 12, y: hasIllustration ? 46 : 12 },
          (messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh).illustrated,
          "transform-illustration",
        ),
      );
    if (!hasIllustration) return;
    const label = [...directions, messages.rotationIllustration ?? "示意旋转"].join(" ");
    legend.push(badge(uiLayer, { x: 12, y: 12 }, label, "rotation-illustration"));
    if (directions.size > 1) {
      for (const body of bodies.values())
        if (!body.rule.parameter)
          legend.push(
            badge(
              body.render.group,
              body.render.primaryShape.offset(),
              arrow(body),
              "rotation-direction",
            ),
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
    const original = projected.motion?.rotation;
    if (!original) return;
    const direction =
      original.directionInput &&
      mapDirection(original.directionInput, targets.get(node)?.directionValue);
    const rule = direction ? { ...original, direction: direction.direction } : original;
    const target = targets.get(node);
    let feedback = target?.value,
      numericValue = target?.numeric;
    let freeze = false;
    let restoreDesign = false;
    if (target) {
      const parts: string[] = [];
      const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
      const { value, issue, received } = target;
      const limits = rule.target?.kind === "valve" && rule.target.mode === "limits";
      const notes: string[] = [];
      let alert = false;
      function resolve(
        slot: "parameter" | "feedback",
        raw: BindingRuntimeValue | undefined,
        error?: FeedbackIssues[string],
      ) {
        const policies = rule?.fallback?.[slot];
        if (!target || !rule || !policies || limits || simulated) return raw;
        const { action, reason, effective } = resolveRotationInput(rule, slot, raw, error);
        if (!action) {
          if (!reason && !error && raw !== undefined) (target.last ??= {})[slot] = raw;
          return effective;
        }

        const prefix = (slot === "feedback" ? labels.feedbackInput : labels.parameterInput) + " · ";
        const last = target.last?.[slot];
        if (typeof action === "object") {
          notes.push(prefix + labels.substitute + " " + JSON.stringify(action.substitute));
          return effective;
        }
        if (action === "hold" || action === "stop") freeze = true;
        else restoreDesign = true;
        if (action === "alert") alert = true;
        notes.push(
          prefix +
            (action === "hold"
              ? last === undefined
                ? labels.unknownSignal
                : labels.holdLast + " " + JSON.stringify(last)
              : action === "alert"
                ? "⚠ " + labels.abnormal
                : action === "restore"
                  ? labels.restoreDesign
                  : labels.fallbackStop),
        );
        return undefined;
      }
      if (rule.feedback) feedback = resolve("feedback", value, issue);
      if (target.numericId)
        numericValue = resolve("parameter", target.numeric, target.numericIssue);
      if (rule.conditions) {
        const current = target.gate ? target.condition : value;
        parts.push(
          current == null ? labels.conditionUnknown : current ? labels.running : labels.stopped,
        );
      }
      if (rule.feedback) {
        const state =
          value === undefined && (issue || received)
            ? (issue ?? "interrupted")
            : evaluateRotationFeedback(rule.feedback, value);
        const text =
          state === "unmatched"
            ? (resolveRotationInput(rule, "feedback", value).reason === "wrongType"
                ? labels.typeMismatch
                : labels.unmatched) +
              " " +
              JSON.stringify(value).slice(0, 48)
            : labels[state];
        parts.push(text);
      }
      const { numeric, numericId, numericReceived } = target;
      if (rule.target?.kind === "valve" && !target.part) parts.push(labels.missingValve);
      if (rule.target?.kind === "valve" && rule.target.mode === "limits") {
        const limit = valveLimit(numeric, value, !!target.propertyId);
        const interrupted =
          (numeric === undefined && numericReceived) || (value === undefined && received);
        parts.push(labels[issue ?? (limit === "waiting" && interrupted ? "interrupted" : limit)]);
      } else if (numericId && rule.parameter) {
        const mapped = evaluateRotationParameter(rule.parameter, numeric);
        const table =
          !mapped && (rule.parameter.source === "piecewise" || rule.parameter.source === "curve")
            ? parseMappingTable(rule.parameter)
            : undefined;
        const reading =
          typeof table === "string"
            ? labels.repairMapping + " · " + labels[table]
            : numeric === undefined
              ? labels[target.numericIssue ?? (numericReceived ? "interrupted" : "waiting")]
              : numeric === null
                ? labels.empty
                : !mapped
                  ? labels.wrongType
                  : `${simulated ? "" : labels.measured + " "}${numeric}${rule.target?.kind === "valve" ? "%" : ""} → ${rule.parameter.source !== "direct" ? labels.illustrated + " " : ""}${mapped.value}${rule.parameter.target === "angle" ? "°" : " rpm"}${mapped.clamped ? " · " + labels.clamped : ""}`;
        parts.push(numericId + " · " + reading);
      }
      if (rule.target?.kind === "impeller") {
        if (!target.part) parts.push(labels.missingPart);
        else if (!numericId) parts.push(labels.illustrated + " " + rule.rpm + " rpm");
      }
      if (rule.directionInput) {
        const { source, points } = rule.directionInput;
        const table =
          direction || source === "direct" ? undefined : parseMappingTable({ source, points });
        parts.push(
          rule.directionInput.propertyId +
            " · " +
            (direction
              ? direction.raw +
                " → " +
                direction.value +
                (direction.direction === "clockwise" ? " ↻" : " ↺") +
                (direction.clamped ? " · " + labels.clamped : "")
              : typeof table === "string"
                ? labels.repairMapping + " · " + labels[table]
                : target.directionValue === undefined
                  ? labels.waiting
                  : labels.wrongType),
        );
      }
      parts.push(...notes);
      target.marker
        .getParent()
        ?.findOne("Tag")
        ?.setAttr("fill", alert ? "#b91c1c" : "#78350f");
      if (simulated) parts.unshift(labels.simulated);
      target.marker.text(parts.join(" · "));
    }
    if (rule.target) {
      if (!target?.part) return;
      render = { ...render, primaryShape: target.part.rotor };
    }
    // A sibling may keep the shared clock alive during this device's outage.
    const normalStop =
      (rule.conditions
        ? target?.value === false
        : rule.feedback && evaluateRotationFeedback(rule.feedback, target?.value) === "stopped") &&
      !freeze &&
      !restoreDesign;
    if (previous && normalStop && rule.timing) {
      const body = { ...previous, render, stoppedByFeedback: true };
      bodies.set(node, body);
      placeBody(
        body,
        (node.visual.width * rule.pivotX) / 100,
        (node.visual.height * rule.pivotY) / 100,
      );
      if (rate(node.id)) control(node, "stop");
      else if (!body.ended) {
        body.stopping = undefined;
        body.ended = "stopped";
        onEnd?.(node.id, "stopped");
      }
      return;
    }
    const frame = evaluateRotation(
      canvas,
      projected,
      0,
      feedback,
      numericValue,
      target?.directionValue,
    );
    if (rule.target?.kind === "valve") target?.part?.rotor.visible(!!frame);
    if (!frame) {
      if (previous && !previous.ended && previous.rule.timing) onEnd?.(node.id, "interrupted");
      if (
        previous &&
        freeze &&
        !restoreDesign &&
        (rule.conditions
          ? feedback === true
          : !rule.feedback ||
            feedback === undefined ||
            evaluateRotationFeedback(rule.feedback, feedback) === "running")
      ) {
        const body: Body = {
          ...previous,
          render,
          stopping: undefined,
          ended: "stopped",
          stoppedByFeedback: true,
        };
        bodies.set(node, body);
        if (rule.target?.kind === "valve") target?.part?.rotor.visible(true);
        placeBody(
          body,
          (node.visual.width * rule.pivotX) / 100,
          (node.visual.height * rule.pivotY) / 100,
        );
        return;
      }
      if (bodies.delete(node)) {
        // Part positions and offsets belong to the material even when stopped.
        if (rule.target) render.primaryShape.rotation(0);
        else restore(render);
      }
      return;
    }
    if (previous?.stoppedByFeedback) previous = undefined;
    const state = retargetRotation(rule, frame.parameter?.value ?? rule.rpm, previous?.state);
    if (!rate(node.id)) {
      state.remaining = 0;
      state.current = state.goal;
      if (state.angle) state.degrees = state.goal;
    }
    const changed = previous && timelineChanged(previous.rule, rule);
    const body: Body = {
      render,
      rule,
      state,
      awaitingFrame: previous?.awaitingFrame ?? !!target,
      clockwise:
        previous && !changed && rule.direction === previous.rule.direction
          ? previous.clockwise
          : rule.direction === "clockwise",
      phaseOffset: changed ? 0 : (previous?.phaseOffset ?? 0),
      lastMovingRpm: rule.rpm || previous?.lastMovingRpm || 0,
      elapsedMs:
        changed || !previous ? 0 : retimeRotation(rule, previous.elapsedMs, previous.lastMovingRpm),
      stopping: changed ? undefined : previous?.stopping,
      ended: changed ? undefined : previous?.ended,
    };
    if (rule.timing && (!previous || changed)) state.degrees = frame.degrees;
    if (
      rule.timing &&
      rule.directionInput &&
      previous &&
      !changed &&
      previous.rule.direction !== rule.direction
    ) {
      // Reverse around the visible position without mirroring the elapsed part of the leg.
      body.phaseOffset = (state.degrees - rotationSample(rule, body.elapsedMs).degrees) % 360;
    }
    bodies.set(node, body);
    placeBody(body, frame.pivotX, frame.pivotY);
  }

  function applyEvent(
    node: NodeInstance,
    render: NodeRenderRef,
    event?: TriggerEvent,
    projected = node,
    previous = bodies.get(node),
    simulated = false,
  ) {
    apply(node, projected, render, previous, simulated);
    if (event?.fired) control(node, "trigger");
  }
  // Only packets feed the sample window. A deadline advances the existing state.
  function project(node: NodeInstance, target: FeedbackTarget, event: TriggerEvent) {
    const trigger = node.motion!.rotation!.trigger!;
    const now = replayTime ?? performance.now();
    if (event.active === null) target.until = undefined;
    if (event.fired) target.until = now + (trigger.pulseMs ?? 500);
    const pulse = (target.until ?? 0) > now;
    const deadline = Math.min(event.due ?? Infinity, pulse ? target.until! : Infinity);
    clearTimeout(target.timer);
    target.deadline = deadline;
    if (replayTime === undefined && Number.isFinite(deadline))
      target.timer = setTimeout(
        () => {
          const next = target.gate!.advance(performance.now());
          const value = project(node, target, next);
          if (value === target.value && !next.fired) return;
          target.value = value;
          applyEvent(node, target.render, next);
          updateLegend();
          uiLayer.batchDraw();
          wake?.();
        },
        Math.ceil(deadline - now),
      );
    return trigger.mode === "continuous" || event.active === null ? event.active : pulse;
  }

  function updateReadings(inputs: LiveInputs) {
    let changed = false;
    for (const [node, target] of targets) {
      const directionValue = readDirection(inputs, node.id, node.motion?.rotation);
      const input = readRun(inputs, node.id, node.motion?.rotation, target.gate);
      const { issue, event } = input;
      const value = event ? project(node, target, event) : input.value;
      const { value: numeric, issue: numericIssue } = readParameter(
        inputs,
        node.id,
        node.motion?.rotation,
      );
      if (
        (!event || input.value === target.condition) &&
        !event?.fired &&
        value === target.value &&
        directionValue === target.directionValue &&
        numeric === target.numeric &&
        issue === target.issue &&
        numericIssue === target.numericIssue
      )
        continue;
      target.condition = input.value;
      target.numericIssue = numericIssue;
      target.directionValue = directionValue;
      target.numeric = numeric;
      if (numeric !== undefined) target.numericReceived = true;
      target.value = value;
      target.issue = issue;
      if (value !== undefined) target.received = true;
      const previous = bodies.get(node);
      applyEvent(node, target.render, event);
      if (
        node.motion?.rotation?.directionInput ||
        target.numericId ||
        node.motion?.rotation?.timing ||
        node.motion?.rotation?.fallback ||
        !!previous !== bodies.has(node)
      )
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
    transformActive: boolean,
    replacesRotation: (node: NodeInstance) => boolean,
    live?: LiveInputs,
  ) {
    hasTransform = transformActive;
    canvas = config;
    messages = ui;
    const previous = new Map(bodies);
    const lastReadings = new Map(targets);
    bodies.clear();
    clearBadges();
    for (const [id, node] of nodes) {
      if (preview && preview.scope !== "canvas" && preview.nodeId !== id) continue;
      const simulated = preview?.nodeId === id;
      const projected =
        simulated && (preview.rotation || preview.scope === "rule")
          ? { ...node, motion: { rotation: preview.rotation } }
          : node;
      const render = renders.get(id);
      const rule = projected.motion?.rotation;
      if (
        !render ||
        !rule?.enabled ||
        !node.visual.visible ||
        (!rule.target && replacesRotation(node))
      )
        continue;
      const propertyId = rotationFeedbackProperty(rule);
      const numericId = rotationProperty(rule);
      let event: TriggerEvent | undefined;
      if (rule.directionInput || rule.conditions || propertyId || numericId) {
        const sample = (key: string | undefined, fallback: BindingRuntimeValue | undefined) => {
          if (!simulated) return undefined;
          if (!("styles" in preview)) return fallback;
          return key && Object.prototype.hasOwnProperty.call(preview.styleValues, key)
            ? preview.styleValues[key]
            : undefined;
        };
        const limit =
          rule.target?.kind === "valve" && rule.target.mode === "limits"
            ? preview?.limitSample
            : undefined;
        const parameterInput = live ? readParameter(live, id, rule) : undefined;
        const numeric = live
          ? parameterInput?.value
          : sample(
              numericId,
              limit
                ? limit === "empty"
                  ? null
                  : limit === "openLimit" || limit === "conflict"
                : preview?.numericSample,
            );
        const old = lastReadings.get(node);
        const gate =
          live && rule.trigger
            ? (old?.gate ?? createTemporalTrigger(rule.trigger, rule.conditions?.op))
            : undefined;
        const input = live
          ? readRun({ ...live, time: replayTime }, id, rule, old?.gate ? undefined : gate)
          : {
              event: undefined,
              value: sample(
                propertyId,
                limit ? limit === "closedLimit" || limit === "conflict" : preview?.sample,
              ),
            };
        const target: FeedbackTarget = {
          gate,
          until: old?.until,
          part:
            rule.target?.kind === "valve"
              ? mountValveHandle(render.imageShape, rule, material?.(node.type)?.valveHandle)
              : rule.target?.kind === "impeller"
                ? mountImpeller(
                    render,
                    rule,
                    resolveImpeller(node, material?.(node.type)),
                    imageCache,
                  )
                : undefined,
          condition: input.value,
          value: input.value,
          issue: "issue" in input ? input.issue : undefined,
          propertyId,
          numericId,
          numeric,
          directionValue: live
            ? readDirection(live, id, rule)
            : sample(rule.directionInput?.propertyId, preview?.directionSample),
          numericIssue: parameterInput?.issue,
          last: live ? lastReadings.get(node)?.last : undefined,
          numericReceived:
            !!live && (numeric !== undefined || !!lastReadings.get(node)?.numericReceived),
          render,
          received: !!live && (input.value !== undefined || !!lastReadings.get(node)?.received),
          marker: badge(render.group, { x: 0, y: node.visual.height + 4 }, "", "rotation-feedback"),
        };
        targets.set(node, target);
        if (gate) {
          event = input.event ?? gate.advance(replayTime ?? performance.now());
          target.value = project(node, target, event);
        }
      }
      const part = targets.get(node)?.part;
      if (simulated && preview.rotation && preview.onPivot && part && render.imageShape)
        pivotHandle = mountPivot(uiLayer, render.imageShape, part, preview.onPivot, renders);
      applyEvent(node, render, event, projected, previous.get(node), simulated);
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
      if (body.stoppedByFeedback || (!body.ended && body.rule.timing?.retrigger === "ignore"))
        return;
      body.stopping = undefined;
      body.phaseOffset = 0;
      body.elapsedMs = 0;
      body.ended = undefined;
      const initial = rotationSample(body.rule, 0);
      body.state.degrees = initial.degrees;
      body.clockwise = initial.direction > 0;
      updateLegend();
      body.render.primaryShape.rotation(body.state.degrees);
    } else {
      if (body.ended || body.stopping) return;
      body.stopping = {
        ...rotationStop(body.rule, body.elapsedMs, body.state.degrees),
        elapsed: 0,
      };
      advanceStop(node, body, 0);
      body.render.primaryShape.rotation(body.state.degrees);
    }
    moving = Array.from(bodies).some(isAdvancing);
  }

  function advanceStop(node: NodeInstance, body: Body, ms: number) {
    const stop = body.stopping!;
    stop.elapsed += ms;
    const progress = stop.duration ? Math.min(1, stop.elapsed / stop.duration) : 1;
    body.state.degrees = stop.at(progress);
    if (progress === 1) {
      body.stopping = undefined;
      body.ended = "stopped";
      onEnd?.(node.id, body.ended);
    }
  }

  function advance(delta: number) {
    if (!moving) return false;
    let directionChanged = false;
    moving = false;
    for (const [node, body] of bodies) {
      const speed = rate(node.id);
      if (!speed) continue;
      const seconds = delta * speed;
      if (body.awaitingFrame && replayTime === undefined) body.awaitingFrame = false;
      else if (needsRotationFrame(body)) {
        const ms = seconds * 1000 * (body.rule.timing?.rate ?? 1);
        if (body.stopping) advanceStop(node, body, ms);
        else if (body.rule.timing) {
          body.elapsedMs += ms;
          const sample = rotationSample(body.rule, body.elapsedMs);
          body.state.degrees =
            sample.degrees +
            (sample.completed && body.rule.timing.finish === "reset" ? 0 : body.phaseOffset);
          const clockwise = sample.direction > 0;
          if (body.clockwise !== clockwise) {
            body.clockwise = clockwise;
            directionChanged = true;
          }
          if (sample.completed) {
            body.ended = "completed";
            onEnd?.(node.id, body.ended);
          }
        } else advanceRotation(body.state, seconds);
        body.render.primaryShape.rotation(body.state.degrees);
      }
      if (needsRotationFrame(body)) moving = true;
    }
    if (directionChanged) {
      updateLegend();
      uiLayer.batchDraw();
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

  let replayTime: number | undefined;
  function setReplayTime(time?: number) {
    replayTime = time;
  }
  function advanceReplay(end: number, tick: (seconds: number) => void) {
    while (replayTime !== undefined && replayTime < end) {
      let next = end;
      for (const target of targets.values()) next = Math.min(next, target.deadline ?? Infinity);
      tick((next - replayTime) / 1000);
      replayTime = next;
      for (const [node, target] of targets) {
        if (target.deadline !== next || !target.gate) continue;
        const event = target.gate.advance(next);
        const value = project(node, target, event);
        if (value !== target.value || event.fired) {
          target.value = value;
          applyEvent(node, target.render, event);
          updateLegend();
        }
      }
    }
  }
  return {
    inspect(node: NodeInstance) {
      const target = targets.get(node);
      const body = bodies.get(node);
      return {
        target: target && {
          value: target.value,
          issue: target.issue,
          numeric: target.numeric,
          numericIssue: target.numericIssue,
          directionValue: target.directionValue,
          part: !!target.part,
          delayed: Number.isFinite(target.deadline) && !target.value,
        },
        body: body && {
          degrees: body.render.primaryShape.rotation(),
          current: body.state.current,
          elapsedMs: body.rule.timing ? body.elapsedMs : undefined,
          ended: body.ended,
          moving: needsRotationFrame(body),
          angle: body.state.angle,
        },
      };
    },
    setReplayTime,
    advanceReplay,
    control,
    sync,
    updateReadings,
    advance,
    count: () => Array.from(bodies).filter(isAdvancing).length,
    isMoving: () => moving,
    clear,
  };
}
