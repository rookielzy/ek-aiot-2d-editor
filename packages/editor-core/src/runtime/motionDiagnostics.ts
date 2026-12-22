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
import { evaluateCondition, type ConditionResult } from "./conditions";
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
function results(tree: ConditionResult): (boolean | null)[] {
  return [tree.result, ...(tree.children?.flatMap(results) ?? [])];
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
  mode: string,
) {
  const id = node.id;
  const rule = node.motion?.rotation;
  function input(
    slot: string,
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
    const degraded =
      inputs.some((i) => i.quality !== "ok" && i.quality !== "waiting") ||
      numeric.reason ||
      (parameter && target?.numeric !== undefined && !mapped) ||
      (rule.directionInput && target?.directionValue !== undefined && !direction);
    const status = !rule.enabled
      ? "disabled"
      : source === "design"
        ? "design"
        : rule.target && rule.target.kind !== "marker" && target && !target.part
          ? "missingPart"
          : Number.isFinite(target?.deadline) && !target?.value
            ? "delayed"
            : degraded
              ? "degraded"
              : (body?.ended ??
                (!body
                  ? inputs.some((i) => i.quality === "waiting")
                    ? "waiting"
                    : "stopped"
                  : paused
                    ? "paused"
                    : "playing"));
    const allowed = inputs.every((i) => i.visible);
    return {
      status,
      feedback,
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
      elapsedMs: body?.rule.timing ? body.elapsedMs : undefined,
      ...(allowed && body
        ? { degrees: body.render.primaryShape.rotation(), current: body.state.current }
        : {}),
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
  return { id, source, mode, paused, rotation: rotationReport(), styles };
}
