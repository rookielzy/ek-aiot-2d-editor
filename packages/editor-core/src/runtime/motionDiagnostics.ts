import type { evaluateStyleRules } from "./styleRules";
import {
  motionFieldKey,
  motionIssueKey,
  motionUnitKey,
  type MotionDevice,
  type NodeInstance,
} from "../types/schema";
import type {
  BindingRuntimeValue,
  BindingValues,
  FeedbackIssues,
  ReadingDiagnostic,
} from "../types/runtime";
import type { createRotationPlayback } from "../stage/createStage/rotationPlayback";
import { evaluateCondition, type MotionCondition, type ConditionResult } from "./conditions";
import {
  evaluateRotationFeedback,
  evaluateRotationParameter,
  mapDirection,
  resolveRotationInput,
} from "./rotation";

export interface MotionSources {
  bindings?: Readonly<Record<string, MotionDevice>>;
  readings?: readonly ReadingDiagnostic[];
  canRead?: (nodeId: string, propertyId: string, device?: MotionDevice) => boolean;
}
type Playback = ReturnType<ReturnType<typeof createRotationPlayback>["inspect"]>;
export interface ConditionStep {
  path: string;
  op: MotionCondition["op"];
  field?: string;
  result: boolean | null;
}
function results(node: MotionCondition, tree: ConditionResult, path = "1"): ConditionStep[] {
  const field =
    "device" in node
      ? [node.device.connectionId, node.device.deviceId, node.propertyId].join(" / ")
      : undefined;
  const step = { path, op: node.op, field, result: tree.result };
  if (!("children" in node)) return [step];
  return [
    step,
    ...node.children.flatMap((child, i) =>
      results(child, tree.children![i]!, path + "." + (i + 1)),
    ),
  ];
}
export type MotionReport = ReturnType<typeof inspectMotion>;
export function inspectMotion(
  node: NodeInstance,
  { target, body }: Playback,
  paint: ReturnType<typeof evaluateStyleRules> | undefined,
  fields: BindingValues | undefined,
  issues: FeedbackIssues,
  sources: MotionSources,
  source: "simulation" | "design" | "live" | "illustration",
  paused: boolean,
  mode: "full" | "reduced" | "static",
  activeEffects: string[] = [],
) {
  const id = node.id;
  const rule = node.motion?.rotation;
  function input(
    slot: "feedback" | "parameter" | "condition" | "direction" | "style",
    field: { propertyId: string; device?: MotionDevice },
    value?: BindingRuntimeValue,
    issue?: FeedbackIssues[string],
  ) {
    const { propertyId } = field;
    const binding = sources.bindings;
    const resolved =
      field.device ??
      (binding && Object.prototype.hasOwnProperty.call(binding, id) ? binding[id] : undefined);
    const device = resolved && { connectionId: resolved.connectionId, deviceId: resolved.deviceId };
    const reading =
      device &&
      sources.readings?.find(
        (r) =>
          r.propertyId === propertyId &&
          r.deviceId === device.deviceId &&
          r.connectionId === device.connectionId,
      );
    const quality =
      issue ??
      reading?.status ??
      (value === undefined ? "waiting" : value === null ? "empty" : "ok");
    const visible = quality !== "authPaused" && sources.canRead?.(id, propertyId, device) === true;
    return {
      slot,
      propertyId,
      device,
      origin: reading?.origin ?? source,
      sourceId: reading?.sourceId,
      sampledAt: reading?.sampledAt,
      receivedAt: reading?.receivedAt,
      quality,
      visible,
      ...(visible ? { value } : {}),
    };
  }
  function read(key: string) {
    return fields && Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : undefined;
  }
  function rotationReport() {
    if (!rule) return;
    const inputs: ReturnType<typeof input>[] = [];
    if (rule.feedback)
      inputs.push(
        input(
          "feedback",
          { ...rule.feedback, propertyId: rule.feedback.propertyId ?? "" },
          target?.value,
          target?.issue,
        ),
      );
    const conditions =
      rule.conditions &&
      results(
        rule.conditions,
        evaluateCondition(rule.conditions, (leaf) => {
          const value = read(motionFieldKey(leaf)),
            issue = issues[motionIssueKey(id, leaf)],
            unit = read(motionUnitKey(leaf));
          inputs.push(input("condition", leaf, value, issue));
          return { value, issue, unit: typeof unit === "string" ? unit : undefined };
        }),
      );
    const parameter = rule.parameter;
    const numeric = resolveRotationInput(rule, "parameter", target?.numeric, target?.numericIssue);
    if (parameter && parameter.source !== "constant")
      inputs.push(input("parameter", parameter, target?.numeric, target?.numericIssue));
    if (rule.directionInput)
      inputs.push(
        input(
          "direction",
          rule.directionInput,
          target?.directionValue,
          issues[motionIssueKey(id, rule.directionInput)],
        ),
      );
    const mapped = parameter && evaluateRotationParameter(parameter, numeric.effective);
    const direction =
      rule.directionInput && mapDirection(rule.directionInput, target?.directionValue);
    const feedback = rule.feedback && evaluateRotationFeedback(rule.feedback, target?.value);
    const run =
      rule.feedback && resolveRotationInput(rule, "feedback", target?.value, target?.issue);
    const degraded =
      inputs.some((i) => i.quality !== "ok" && i.quality !== "waiting") ||
      run?.reason ||
      numeric.reason ||
      (parameter && target?.numeric !== undefined && !mapped) ||
      (rule.directionInput && target?.directionValue !== undefined && !direction);
    function playbackState() {
      if (!rule?.enabled) return "disabled";
      if (source === "design") return "design";
      if (rule.target && rule.target.kind !== "marker" && target && !target.part)
        return "missingPart";
      if (target?.delayed) return "delayed";
      if (!body) return inputs.some((i) => i.quality === "waiting") ? "waiting" : "stopped";
      if (body.ended) return body.ended;
      if (paused) return "paused";
      return body.moving ? "playing" : body.angle ? "positioned" : "stopped";
    }
    const playback = playbackState();
    const status =
      degraded && ["stopped", "playing", "waiting", "positioned"].includes(playback)
        ? "degraded"
        : playback;
    const allowed = inputs.every((i) => i.visible);
    return {
      status,
      playback,
      feedback,
      feedbackIssue: run?.reason,
      feedbackFallback: typeof run?.action === "object" ? "substitute" : run?.action,
      effectiveFeedback:
        rule.feedback && run?.action && evaluateRotationFeedback(rule.feedback, run.effective),
      target: rule.target?.kind ?? "body",
      conditions,
      inputs,
      parameterIssue: numeric.reason,
      fallback: typeof numeric.action === "object" ? "substitute" : numeric.action,
      parameter: parameter && {
        source: parameter.source,
        target: parameter.target,
        ...((inputs.some((i) => i.slot === "parameter" && i.visible) ||
          parameter.source === "constant") &&
        mapped
          ? { value: mapped.value, clamped: mapped.clamped }
          : {}),
      },
      direction: rule.directionInput && {
        source: rule.directionInput.source,
        ...(inputs.some((i) => i.slot === "direction" && i.visible) && direction
          ? { value: direction.value, direction: direction.direction }
          : {}),
      },
      elapsedMs: body?.elapsedMs,
      ...(allowed && body ? { degrees: body.degrees, current: body.current } : {}),
    };
  }
  const styles = (node.motion?.styles ?? []).map((rule) => {
    const field = input(
      "style",
      rule,
      read(motionFieldKey(rule)),
      issues[motionIssueKey(id, rule)],
    );
    const decisions = (paint?.decisions ?? [])
      .filter((d) => d.id === rule.id)
      .map((d) => {
        const key = d.property;
        const final =
          key === "stateImage" || key === "panelVisible"
            ? paint?.[key]
            : key === "fill" ||
                key === "stroke" ||
                key === "strokeWidth" ||
                key === "opacity" ||
                key === "visible"
              ? paint?.style[key]
              : rule[key];
        return { ...d, final };
      });
    const status = !rule.enabled
      ? "disabled"
      : !paint
        ? "design"
        : paint.missing.includes(rule.id) || (!decisions.length && field.quality !== "ok")
          ? "degraded"
          : !decisions.length
            ? "unmatched"
            : decisions.some((d) => d.reason === "won")
              ? "active"
              : "overridden";
    return { id: rule.id, name: rule.name, priority: rule.priority, field, status, decisions };
  });
  return {
    id,
    source,
    mode,
    paused,
    activeEffects: paused ? [] : activeEffects,
    rotation: rotationReport(),
    styles,
  };
}
