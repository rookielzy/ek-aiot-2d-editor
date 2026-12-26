import { allowsIllustration } from "../types/schema";
import { parseMappingTable } from "./parameterMapping";
import type { DeepReadonly } from "../commands/types";
import { triggerChoices, validTrigger, type TemporalTrigger } from "./temporal";
import { copyRotation } from "./conditions";
import {
  startConditions,
  draftCondition,
  conditionValue,
  compileConditions,
  type ConditionDraft,
} from "./conditionForm";
import { policyDraft, policyFields, updatePolicy, type PolicyDraft } from "./policyForm";
import { createMotionPicker, pumpPreset, rotorLabels } from "./motionPicker";
import {
  timingFields,
  readTiming,
  readSpeed,
  convertSpeed,
  timingControls,
  curvePoints,
  type TimingValues,
  type RotationControl,
} from "./rotationTimingForm";
import type { DocumentChangeEvent } from "../commands/types";
import type { MotionPreview } from "../stage/createStage/publicTypes";
import {
  matchesImpeller,
  type MaterialItem,
  rotationProperty,
  type RotationParameter,
  hasExternalPivot,
  ROTATION_LIMITS,
  type RotationRule,
  type RotationFeedback,
} from "../types/schema";
import { hasControlChars } from "../data-sources/json";
import { discoverDeviceRealtimeProperties } from "../data-sources/runtime-bridge";
import type { DataDeviceRealtimeItem } from "../data-sources/device-response";
import type { DataParameterValue } from "../data-sources/types";
import { DEFAULT_ROTATION, ROTATION_FEEDBACK_LABELS } from "./rotation";

type Field = keyof typeof ROTATION_LIMITS;
const rangeKeys = ["inputStart", "inputEnd", "outputStart", "outputEnd"] as const;
type MappingValues = Record<
  (typeof rangeKeys)[number] | "angle" | "followMs" | "parameterField",
  string
> & {
  directionDevice?: RotationFeedback["device"];
  directionField: string;
  directionSource: RotationParameter["source"];
  directionPoints: string;
  directionSteps: string;
  directionLinear: string;
  curvePoints: string;
  steps: string;
  parameterDevice?: RotationFeedback["device"];
  closedField: string;
  rotationTarget: RotationParameter["target"];
  parameterSource: RotationParameter["source"];
  follow: "instant" | "smooth";
};
type Values = {
  trigger?: TemporalTrigger;
  conditions?: ConditionDraft;
  policies: PolicyDraft;
} & TimingValues &
  MappingValues &
  Record<Field, string> &
  Pick<RotationRule, "direction" | "enabled" | "feedback" | "target">;

interface Draft {
  focusField?: string;
  nodeId: string;
  saved?: RotationRule;
  values: Values;
  preview: Omit<MotionPreview, "transform" | "rotation" | "nodeId"> | null;
  leaving: boolean;
}

export type RotationDraftValues = Values;

export function rotationDraftValues(rule: DeepReadonly<RotationRule>): RotationDraftValues {
  return fields(copyRotation(rule));
}

export function decodeRotationDraft(
  values: RotationDraftValues,
  bound = true,
): RotationRule | null {
  return decode({ nodeId: "", values, preview: null, leaving: false }, bound);
}

export function rotationUsesSampleFeedback(values: RotationDraftValues): boolean {
  return usesSampleFeedback(values);
}

export function rotationLimitSamples(paired: boolean) {
  return limitSamples(paired);
}

function fields(rule: RotationRule): Values {
  const parameter = rule.parameter;
  const range = parameter?.source === "linear" ? parameter : undefined;
  const duration = parameter && parameter.source !== "constant" ? parameter.followMs : 0;
  return {
    directionSource: rule.directionInput?.source ?? "constant",
    directionDevice: rule.directionInput?.device,
    directionField: rule.directionInput?.propertyId ?? "",
    directionSteps:
      rule.directionInput?.source === "piecewise" ? rule.directionInput.points : "0,1,1;1,2,-1",
    directionPoints:
      rule.directionInput?.source === "curve" ? rule.directionInput.points : "0,-1;50,0;100,1",
    directionLinear:
      rule.directionInput?.source === "linear" ? rule.directionInput.points : "0,-1;100,1",
    curvePoints: parameter?.source === "curve" ? parameter.points : "0,0;50,30;100,90",
    steps: parameter?.source === "piecewise" ? parameter.points : "0,50,0;50,100,90",
    trigger: rule.trigger,
    conditions: rule.conditions ? draftCondition(rule.conditions) : undefined,
    policies: policyDraft(rule.fallback),
    ...timingFields(rule.timing),
    ...(parameter && parameter.source !== "constant"
      ? { easing: parameter.followEasing ?? "linear" }
      : {}),
    closedField: rule.target?.kind === "valve" ? (rule.target.closedPropertyId ?? "") : "",
    rotationTarget: parameter?.target ?? "rpm",
    parameterSource: parameter?.source ?? "constant",
    parameterDevice: parameter?.source === "constant" ? undefined : parameter?.device,
    parameterField: rotationProperty(rule) ?? "",
    angle: String(parameter?.source === "constant" ? parameter.value : 0),
    inputStart: String(range?.inputStart ?? 0),
    inputEnd: String(range?.inputEnd ?? 100),
    outputStart: String(range?.outputStart ?? 0),
    outputEnd: String(range?.outputEnd ?? 90),
    follow: duration ? "smooth" : "instant",
    followMs: String(duration || 200),
    rpm: String(rule.rpm),
    pivotX: String(rule.pivotX),
    pivotY: String(rule.pivotY),
    direction: rule.direction,
    enabled: rule.enabled,
    target: rule.target,
    feedback: rule.feedback,
  };
}

function parseField(key: Field, raw: string, external = false) {
  const value = Number(raw);
  return raw.trim() &&
    Number.isFinite(value) &&
    (external
      ? Math.abs(value) <= Number.MAX_SAFE_INTEGER
      : value >= 0 && value <= ROTATION_LIMITS[key])
    ? value
    : null;
}

export function rotationWithSpeed(
  rule: DeepReadonly<RotationRule> | undefined,
  raw: string,
): RotationRule | null {
  const rpm = parseField("rpm", raw);
  if (!rule || rule.parameter || rpm === null) return null;
  return { ...copyRotation(rule), rpm };
}

export function feedbackPending(feedback: RotationFeedback | undefined, bound: boolean) {
  return (
    !!feedback &&
    ((!bound && !feedback.device) || !feedback.propertyId || feedback.running === undefined)
  );
}

export function restoredPumpRule(
  part: MaterialItem["impeller"],
  saved: DeepReadonly<RotationRule> | undefined,
  bound: boolean,
) {
  if (!saved || !matchesImpeller(part, saved.target)) return null;
  const rule = pumpPreset(part, part.feedback ?? saved.feedback);
  rule.enabled = !feedbackPending(rule.feedback, bound);
  return rule;
}

export function rotationInputField(
  slot: "feedback" | "parameter" | "style",
  field: ReturnType<typeof discoverDeviceRealtimeProperties>[number],
) {
  return (
    !hasControlChars(field.key) &&
    (slot === "style" ||
      (slot === "feedback"
        ? field.valueType === "boolean" || field.enumEntries.length > 0
        : field.valueType === "number" && !field.enumEntries.length && field.source === "data"))
  );
}
/** Keep typed values behind select keys, including when reopening without a fresh sample. */
export function rotationFeedbackOptions(
  device: DataDeviceRealtimeItem | undefined,
  feedback: RotationFeedback | undefined,
  statusLabel: string,
  numericKey?: string,
) {
  const properties = device
    ? discoverDeviceRealtimeProperties(device).filter((field) => !hasControlChars(field.key))
    : [];
  const fields = properties.filter((field) => rotationInputField("feedback", field));
  const numericFields = properties
    .filter((field) => rotationInputField("parameter", field))
    .map((field) => ({
      unit: field.unit?.trim(),
      key: field.key,
      label: field.unit ? field.label + " (" + field.unit + ")" : field.label,
    }));
  if (numericKey && !numericFields.some((field) => field.key === numericKey))
    numericFields.push({ unit: undefined, key: numericKey, label: numericKey });
  const fieldOptions = fields.map((field) => ({
    key: field.key,
    label: field.source === "runningStatus" ? statusLabel : field.label,
  }));
  const selected = fields.find((field) => field.key === feedback?.propertyId);
  if (!selected && feedback?.propertyId)
    fieldOptions.push({ key: feedback.propertyId, label: feedback.propertyId });
  const values = new Map<string, { value: DataParameterValue; label: string }>();
  function add(value: DataParameterValue, desc?: string) {
    const key = JSON.stringify(value);
    if (!values.has(key)) values.set(key, { value, label: desc ? desc + " (" + key + ")" : key });
  }
  for (const entry of selected?.enumEntries ?? []) add(entry.value, entry.desc);
  if (selected?.valueType === "boolean" || typeof feedback?.running === "boolean") {
    add(true);
    add(false);
  }
  if (feedback?.running !== undefined) add(feedback.running);
  if (feedback?.offline !== undefined) add(feedback.offline);
  return {
    limitFields: properties
      .filter((f) => f.valueType === "boolean")
      .map(({ key, label }) => ({ key, label })),
    numericFields,
    fields: fieldOptions,
    choices: [...values].map(([key, entry]) => ({ key, ...entry })),
    value: (key: string) => values.get(key)?.value,
  };
}

export function canPreviewRotation(rule: RotationRule | null, process: boolean) {
  if (!rule) return false;
  if (rule.target || rule.conditions) return true;
  return rule.feedback
    ? !feedbackPending(rule.feedback, true)
    : !!rule.directionInput || !!rotationProperty(rule) || (process && rule.enabled);
}

export function rotationParameterError(values: MappingValues, allowPendingValve = false) {
  const valid = (raw: string) => raw.trim() && Number.isFinite(Number(raw));
  if (values.parameterSource === "constant")
    return values.rotationTarget === "angle" && !valid(values.angle) ? "invalidNumber" : null;
  if (!values.parameterField && !allowPendingValve) return "chooseNumeric";
  if (
    values.follow === "smooth" &&
    !(Number(values.followMs) > 0 && Number(values.followMs) <= Number.MAX_SAFE_INTEGER)
  )
    return "invalidDuration";
  if (values.parameterSource === "linear") {
    if (!rangeKeys.every((key) => valid(values[key]))) return "invalidNumber";
    if (Number(values.inputStart) === Number(values.inputEnd)) return "zeroSpan";
    if (
      !Number.isFinite(Number(values.inputEnd) - Number(values.inputStart)) ||
      !Number.isFinite(Number(values.outputEnd) - Number(values.outputStart))
    )
      return "invalidNumber";
  }
  return null;
}

function mapping(values: Values): RotationParameter | undefined {
  const { rotationTarget: target, parameterSource: source, parameterField: propertyId } = values;
  if (source === "constant")
    return target === "angle" ? { source, target, value: Number(values.angle) } : undefined;
  const followMs = values.follow === "smooth" ? Number(values.followMs) : 0;
  const options = {
    ...(values.parameterDevice ? { device: values.parameterDevice } : {}),
    ...(values.easing === "easeInOut" ? { followEasing: "easeInOut" as const } : {}),
  };
  if (source === "curve" || source === "piecewise")
    return {
      ...options,
      source,
      target,
      propertyId,
      followMs,
      points: source === "curve" ? values.curvePoints : values.steps,
    };
  if (source === "direct") return { ...options, source, target, propertyId, followMs };
  return {
    ...options,
    source,
    target,
    propertyId,
    followMs,
    inputStart: Number(values.inputStart),
    inputEnd: Number(values.inputEnd),
    outputStart: Number(values.outputStart),
    outputEnd: Number(values.outputEnd),
  };
}

export function pivotControls(
  values: Values,
  visual: { width: number; height: number },
  part: MaterialItem["impeller"],
) {
  if (
    !part ||
    (values.target?.kind === "valve"
      ? part.partId !== values.target.partId || part.version !== values.target.version
      : !matchesImpeller(part, values.target))
  )
    return null;
  const point = (x: number, y: number) => ({ pivotX: String(x), pivotY: String(y) });
  const stops = [0, 50, 100];
  const local = (key: "pivotX" | "pivotY", size: number) => ({
    name: key === "pivotX" ? "localX" : "localY",
    axis: key === "pivotX" ? "X" : "Y",
    value: values[key] === "" ? "" : Number(((Number(values[key]) * size) / 100).toPrecision(15)),
    change: (raw: string) => ({ [key]: raw === "" ? "" : String((Number(raw) * 100) / size) }),
  });
  return {
    grid: stops.flatMap((y) =>
      stops.map((x) => ({
        name: "pivot-" + x + "-" + y,
        label: x + "%, " + y + "%",
        values: point(x, y),
        active: Number(values.pivotX) === x && Number(values.pivotY) === y,
      })),
    ),
    reset: point(part.pivotX, part.pivotY),
    local: [local("pivotX", visual.width), local("pivotY", visual.height)],
  };
}

function limitSamples(paired: boolean) {
  return paired
    ? (["openLimit", "closedLimit", "unconfirmed", "conflict", "empty"] as const)
    : (["openLimit", "unconfirmed", "empty"] as const);
}

function isTableField(key: string) {
  return (
    key === "directionPoints" ||
    key === "directionLinear" ||
    key === "directionSteps" ||
    key === "steps" ||
    key === "curvePoints"
  );
}
export function rotationFormFields(
  values: Values,
  options: ReturnType<typeof rotationFeedbackOptions>,
  labels: typeof import("./rotation").ROTATION_FEEDBACK_LABELS.zh,
  nodeType?: string,
  service?: Pick<import("../data-sources/service").CoreDataService, "getEditRealtimeSample">,
  part?: MaterialItem["impeller"],
) {
  const policy = policyFields(values, labels);
  const samples = usesSampleFeedback(values)
    ? {
        choices: [
          { key: "true", label: labels.running },
          { key: "false", label: labels.offline },
        ],
        value: (key: string) => (key === "true" ? true : key === "false" ? false : undefined),
      }
    : options;
  if (values.target?.kind === "marker")
    return {
      policy,
      samples,
      limitSamples: null,
      title: labels.marker,
      externalPivot: false,
      controls: [],
      advanced: [],
      fields: [],
      fixed: false,
      curve: null,
      notes: [] as string[],
      error: policy.invalid ? labels.typeMismatch : null,
      summary: "",
    };
  const controls: RotationControl<
    Exclude<keyof MappingValues, "parameterDevice" | "directionDevice"> | keyof TimingValues
  >[] = [];
  const choices = (...keys: (keyof typeof labels)[]) =>
    keys.map((key) => ({ key, label: labels[key] }));
  if (!values.target)
    controls.push({
      key: "rotationTarget",
      label: labels.rotationTarget,
      choices: choices("rpm", "angle"),
    });
  const valve = values.target?.kind === "valve";
  const limits = values.target?.kind === "valve" && values.target.mode === "limits";
  if (!valve)
    controls.push({
      key: "parameterSource",
      label: labels.parameterSource,
      choices: choices("constant", "direct", "linear", "piecewise", "curve"),
    });
  const unit = values.rotationTarget === "rpm" ? " (rpm)" : " (°)";
  if (values.parameterSource === "constant") {
    if (values.rotationTarget === "angle") controls.push({ key: "angle", label: labels.angle });
  } else {
    if (limits) {
      const switches = [...options.limitFields];
      for (const key of [values.parameterField, values.closedField])
        if (key && !switches.some((s) => s.key === key)) switches.push({ key, label: key });
      const choices = [{ key: "", label: "—" }, ...switches];
      controls.push(
        { key: "parameterField", label: labels.openLimit, choices },
        { key: "closedField", label: labels.closedField, choices },
      );
    } else if (!values.parameterDevice)
      controls.push({
        key: "parameterField",
        label: valve ? labels.opening : labels.parameterField,
        choices: [{ key: "", label: "—" }, ...options.numericFields],
      });
    if (valve)
      controls.push(
        { key: "outputStart", label: labels.closedAngle },
        { key: "outputEnd", label: labels.openAngle },
      );
    else if (values.parameterSource === "linear")
      for (const key of rangeKeys)
        controls.push({ key, label: labels[key] + (key.startsWith("output") ? unit : "") });
    if (values.parameterSource === "curve")
      controls.push({ key: "curvePoints", label: labels.pointRows + unit });
    if (values.parameterSource === "piecewise")
      controls.push({ key: "steps", label: labels.stepRows + unit });
    controls.push({ key: "follow", label: labels.follow, choices: choices("instant", "smooth") });
    if (values.follow === "smooth") controls.push({ key: "followMs", label: labels.followMs });
  }
  if (values.rotationTarget === "rpm" && !valve) {
    controls.push({
      key: "directionSource",
      label: labels.directionSource,
      choices: choices("constant", "direct", "linear", "piecewise", "curve"),
    });
    if (values.directionSource === "piecewise")
      controls.push({ key: "directionSteps", label: labels.stepRows });
    if (values.directionSource === "curve" || values.directionSource === "linear")
      controls.push({
        key: values.directionSource === "curve" ? "directionPoints" : "directionLinear",
        label: labels.pointRows,
      });
  }
  const fixed = values.rotationTarget === "rpm" && values.parameterSource === "constant";
  const timing = fixed ? timingControls(values, labels) : [];
  const split = timing.findIndex((field) => field.key === "timingMode");
  if (fixed) controls.push(...timing.slice(0, split));
  const advanced = timing.slice(split);
  const smooth = values.parameterSource !== "constant" && values.follow === "smooth";
  if (smooth)
    advanced.push({
      key: "easing",
      label: labels.easing,
      choices: [
        { key: "linear", label: labels.uniform },
        { key: "easeInOut", label: labels.easeInOut },
      ],
    });
  const defaults = timingFields();
  const summary = advanced
    .filter(
      ({ key }) =>
        key === "repeat" ||
        key === "easing" ||
        key === "iterations" ||
        key === "stopPercent" ||
        key === "stopMs" ||
        (key === "timingMode"
          ? values.timingMode === "simple"
          : key !== "rpm" && values[key] !== defaults[key]),
    )
    .map(({ key, label, choices }) => {
      const value = values[key];
      return label + " · " + (choices?.find((c) => c.key === value)?.label ?? value);
    })
    .join(" / ");
  const notes: string[] = [];
  for (const { key, label } of controls) {
    if (!isTableField(key)) continue;
    const source =
      key === "steps" || key === "directionSteps"
        ? "piecewise"
        : key === "directionLinear"
          ? "linear"
          : "curve";
    const spans = parseMappingTable({ source, points: values[key] });
    const prefix = key.startsWith("direction") ? labels.directionSource : label;
    if (typeof spans === "string")
      notes.push(prefix + " · " + labels.repairMapping + " · " + labels[spans]);
    else if (spans.some((s, i) => s.from > s.to || (i > 0 && spans[i - 1]!.to > s.from)))
      notes.push(prefix + " · " + labels.reversed);
  }
  if (values.parameterSource === "linear" && Number(values.outputStart) > Number(values.outputEnd))
    notes.push(labels.reversed);
  function unitOf(device: NonNullable<RotationFeedback["device"]>, key: string) {
    return service
      ?.getEditRealtimeSample(device.connectionId)
      ?.records.find((item) => item.deviceId === device.deviceId)
      ?.data.find((field) => field.key === key)
      ?.unit?.trim();
  }
  if (
    values.directionSource === "direct" &&
    values.rotationTarget === "rpm" &&
    values.directionDevice
  ) {
    const actual = unitOf(values.directionDevice, values.directionField);
    if (actual && actual !== "1")
      notes.push(labels.directionSource + " · " + labels.checkUnit + " (" + actual + ")");
  }
  if (values.parameterSource === "direct") {
    const actual = values.parameterDevice
      ? unitOf(values.parameterDevice, values.parameterField)
      : options.numericFields.find((f) => f.key === values.parameterField)?.unit;
    const expected = values.rotationTarget === "angle" ? ["°", "deg"] : ["rpm", "r/min"];
    if (!actual || !expected.includes(actual.toLowerCase()))
      notes.push(labels.checkUnit + " · " + (actual || "—") + " →" + unit);
  }
  const error = mappingError(values);
  const invalid = fixed && (readTiming(values) === null || readSpeed(values) === null);
  return {
    policy,
    samples,
    limitSamples: limits ? choices(...limitSamples(!!values.closedField)) : null,
    title: values.target
      ? labels[rotorLabels(nodeType, values.target, part).preset]
      : labels.rotation,
    externalPivot: hasExternalPivot(values.target),
    controls: controls.map((c) => ({ ...c, table: isTableField(c.key) })),
    advanced: advanced.map((c) => ({ ...c, table: false })),
    summary,
    fields: ["pivotX", "pivotY"] as const,
    fixed,
    curve: smooth
      ? curvePoints(values.easing === "easeInOut" ? "easeInOut" : "linear")
      : fixed && values.timingMode === "custom"
        ? curvePoints(values.easing)
        : null,
    notes,
    error: policy.invalid
      ? labels.typeMismatch
      : invalid
        ? labels.invalidTiming
        : error && labels[error],
  };
}

function mappingError(values: Values) {
  if (values.target?.kind === "valve") {
    if (
      (values.closedField && values.closedField === values.parameterField) ||
      Number(values.outputStart) === Number(values.outputEnd)
    )
      return "invalidValve";
  }
  return rotationParameterError(values, values.target?.kind === "valve");
}

function decode({ values }: Draft, bound = true): RotationRule | null {
  const { invalid, fallback } = policyFields(values, ROTATION_FEEDBACK_LABELS.zh);
  if (invalid || mappingError(values)) return null;
  const target = values.target && { ...values.target };
  if (target?.kind === "valve") {
    if (values.closedField) target.closedPropertyId = values.closedField;
    else delete target.closedPropertyId;
  }
  const { directionSource: source, directionDevice: device, directionField: propertyId } = values;
  const mapped = values.rotationTarget === "rpm" && source !== "constant";
  if (mapped && (!device || !propertyId)) return null;
  const directionInput =
    mapped && device
      ? {
          source,
          device,
          propertyId,
          points:
            source === "direct"
              ? ""
              : source === "linear"
                ? values.directionLinear
                : source === "piecewise"
                  ? values.directionSteps
                  : values.directionPoints,
        }
      : undefined;
  const parameter = mapping(values);
  const rpm = readSpeed(values) ?? (parameter ? DEFAULT_ROTATION.rpm : null);
  const timing = parameter ? undefined : readTiming(values);
  if (timing === null) return null;
  const pivotX = parseField("pivotX", values.pivotX, hasExternalPivot(target));
  const pivotY = parseField("pivotY", values.pivotY, hasExternalPivot(target));
  if (rpm === null || pivotX === null || pivotY === null) return null;
  const conditions = values.conditions && compileConditions(values.conditions);
  if (conditions === null) return null;
  const trigger = conditions && values.trigger;
  if (trigger && !validTrigger(trigger, conditions)) return null;
  const feedback = values.feedback;
  const pending =
    !bound &&
    !!feedback?.device &&
    !!parameter &&
    parameter.source !== "constant" &&
    !parameter.device;
  return {
    ...(directionInput ? { directionInput } : {}),
    ...(fallback ? { fallback } : {}),
    ...(pending ? { parameterPending: true as const } : {}),
    enabled:
      values.enabled &&
      !(target?.kind === "valve" && !values.parameterField) &&
      !feedbackPending(feedback, bound) &&
      (pending || bound || !!values.parameterDevice || values.parameterSource === "constant"),
    ...(timing ? { timing } : {}),
    ...(parameter ? { parameter } : {}),
    ...(target ? { target } : {}),
    direction: values.direction,
    rpm,
    pivotX,
    pivotY,
    ...(conditions ? { conditions } : {}),
    ...(trigger ? { trigger } : {}),
    ...(feedback ? { feedback } : {}),
  };
}

function usesSampleFeedback(values: Values) {
  return !!values.target && feedbackPending(values.feedback, true);
}

/** Per-shell editing session. Only the shell can submit a decoded rule. */
export function createRotationEditor(
  project: import("../stage/createStage/publicTypes").StageHandle["setMotionPreview"],
) {
  let draft: Draft | null = null;
  let lastNumericSample = 0;
  let transformPreview: MotionPreview | null = null;
  let quickPreview = false;
  const listeners = new Set<() => void>();
  function showTransform(next: MotionPreview | null, reset = false) {
    if (reset) project(null);
    transformPreview = next;
    project(next);
    for (const listener of listeners) listener();
  }
  function update(next: Draft | null, action?: "trigger" | "stop") {
    const rule = next && decode(next);
    if (next?.preview && rule && !next.leaving) {
      // This synthetic field belongs only to the isolated preview, never to decode().
      const rotation =
        rule.target?.kind === "valve" &&
        rule.parameter?.source === "linear" &&
        !rule.parameter.propertyId
          ? { ...rule, enabled: true, parameter: { ...rule.parameter, propertyId: "preview" } }
          : usesSampleFeedback(next.values)
            ? {
                ...rule,
                enabled: true,
                feedback: { propertyId: "preview", running: true, offline: false },
              }
            : (rule.conditions || rule.feedback || rotationProperty(rule)) &&
                !feedbackPending(rule.feedback, true)
              ? { ...rule, enabled: true }
              : rule;
      // Clearing the number input while typing a new sample is not a device outage.
      const sample = next.preview.numericSample;
      if (sample !== undefined && Number.isFinite(sample)) lastNumericSample = sample;
      project(
        {
          ...next.preview,
          ...(next.values.conditions ? { sample: conditionValue(next.values.conditions) } : {}),
          numericSample: lastNumericSample,
          nodeId: next.nodeId,
          rotation,
          ...(hasExternalPivot(rotation.target)
            ? {
                onPivot: (x: number, y: number) => {
                  if (draft === next)
                    update({
                      ...next,
                      values: { ...next.values, pivotX: String(x), pivotY: String(y) },
                    });
                },
              }
            : {}),
        },
        action,
      );
    } else if (draft?.preview) project(null);
    draft = next;
    for (const listener of listeners) listener();
  }
  function close() {
    if (draft) update(null);
  }
  function open(
    nodeId: string,
    original?: DeepReadonly<RotationRule>,
    feedback?: RotationFeedback,
    preset?: RotationRule,
    focusField?: string,
  ) {
    const saved = original && copyRotation(original);
    if (quickPreview || transformPreview) project(null);
    transformPreview = null;
    quickPreview = false;
    update({
      nodeId,
      focusField,
      saved,
      values: {
        ...fields(preset ?? saved ?? DEFAULT_ROTATION),
        ...(feedback ? { feedback, conditions: undefined } : {}),
      },
      preview: null,
      leaving: false,
    });
  }
  return {
    picker: createMotionPicker(open),
    getSnapshot: () => draft,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    open,
    previewTransform(
      nodeId: string,
      transform: import("../types/schema").BodyTransform | null,
      transformIndex = 0,
    ) {
      if (draft) return;
      if (transform) {
        quickPreview = false;
        showTransform(
          { nodeId, transformIndex, transform, paused: false, rate: 1, scope: "rule" },
          true,
        );
      } else if (transformPreview?.transform && transformPreview.nodeId === nodeId)
        showTransform(null);
    },
    previewMechanical(nodeId: string, mechanical: import("../types/schema").Mechanical | null) {
      if (draft) return;
      if (mechanical) {
        quickPreview = false;
        showTransform({ nodeId, mechanical, scope: "rule", rate: 1, paused: false }, true);
      } else if (
        transformPreview &&
        "mechanical" in transformPreview &&
        transformPreview.nodeId === nodeId
      )
        showTransform(null);
    },
    previewFill(
      nodeId: string,
      rangeFill: import("../types/schema").RangeFill | null,
      sample: number | null = null,
    ) {
      if (draft) return;
      if (rangeFill) {
        quickPreview = false;
        showTransform({ nodeId, rangeFill, sample, scope: "rule", rate: 1, paused: false }, true);
      } else if (
        transformPreview &&
        "rangeFill" in transformPreview &&
        transformPreview.nodeId === nodeId
      )
        showTransform(null);
    },
    previewStyles(
      next: Extract<
        MotionPreview,
        { styles: readonly import("../types/schema").StyleRule[] }
      > | null,
    ) {
      if (draft) return;
      if (next) {
        quickPreview = false;
        showTransform(next, true);
      } else if (transformPreview && "styles" in transformPreview) showTransform(null);
    },
    getStylePreview: () =>
      transformPreview && "styles" in transformPreview ? transformPreview : null,
    getTransformPreview: () => (transformPreview?.transform ? transformPreview : null),
    controlTransform(options: Partial<Pick<MotionPreview, "scope" | "paused" | "rate">> | "reset") {
      if (!transformPreview) return;
      if (options === "reset") showTransform(transformPreview, true);
      else showTransform({ ...transformPreview, ...options });
    },
    previewSpeed(nodeId: string, rotation: RotationRule | null) {
      if (draft) return;
      if (rotation?.enabled && transformPreview) showTransform(null);
      if (rotation?.enabled)
        project({
          nodeId,
          rotation,
          scope: "rule",
          paused: false,
          rate: 1,
          sample: rotation.feedback?.running,
        });
      else if (quickPreview) project(null);
      quickPreview = !!rotation?.enabled;
    },
    rule: (bound = true) => draft && decode(draft, bound),
    changeSource(
      slot: "parameter" | "feedback" | "direction",
      binding: import("../types/schema").PipeDataFieldBinding | null,
    ) {
      if (!draft) return;
      const device = binding
        ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
        : undefined;
      const change =
        slot === "direction"
          ? { directionDevice: device, directionField: binding?.propertyId ?? "" }
          : slot === "feedback"
            ? { feedback: binding ? { device, propertyId: binding.propertyId } : {} }
            : { parameterDevice: device, parameterField: binding?.propertyId ?? "" };
      update({ ...draft, values: { ...draft.values, ...change }, preview: null });
    },
    driver(mode: "auto" | "feedback" | "conditions", local?: RotationFeedback["device"] | null) {
      if (!draft) return;
      if (draft.values.target && (mode === "auto" || draft.values.target.kind === "valve")) return;
      const conditions =
        mode === "conditions"
          ? startConditions(draft.values.feedback, local ?? undefined)
          : undefined;
      update({
        ...draft,
        values: {
          ...draft.values,
          trigger: undefined,
          conditions,
          feedback: mode === "feedback" ? {} : undefined,
        },
        preview: null,
      });
    },
    changeTrigger(trigger: TemporalTrigger) {
      if (draft) update({ ...draft, values: { ...draft.values, trigger }, preview: null });
    },
    refreshConditions() {
      if (!draft?.values.conditions) return;
      draft = { ...draft };
      for (const listener of listeners) listener();
    },
    changeConditions(conditions: ConditionDraft) {
      if (!draft) return;
      let trigger = draft.values.trigger;
      if (trigger) {
        const { options, keys } = triggerChoices(conditions, trigger);
        if (!options.includes(trigger.mode)) trigger = undefined;
        else {
          const next: TemporalTrigger = { mode: trigger.mode };
          for (const k of keys) if (trigger[k] !== undefined) next[k] = trigger[k];
          trigger = next;
        }
      }
      update({
        ...draft,
        values: { ...draft.values, trigger, conditions },
        preview: compileConditions(conditions) ? draft.preview : null,
      });
    },
    changeFeedback(feedback?: RotationFeedback) {
      if (draft)
        update({
          ...draft,
          values: { ...draft.values, feedback, conditions: undefined },
          preview: null,
        });
    },
    changeMatch(name: "running" | "offline", value?: DataParameterValue) {
      const propertyId = draft?.values.feedback?.propertyId;
      if (!draft || !propertyId) return;
      const feedback: RotationFeedback = { ...draft.values.feedback };
      if (value === undefined) delete feedback[name];
      else feedback[name] = value;
      if (feedback.running === undefined || feedback.running === feedback.offline)
        delete feedback.offline;
      update({ ...draft, values: { ...draft.values, feedback }, preview: null });
    },
    changePolicy(
      row: ReturnType<typeof policyFields>["rows"][number],
      choice: string,
      text = row.initial,
    ) {
      if (!draft || !row.choices.some(([key]) => key === choice)) return;
      const policies = updatePolicy(draft.values.policies, row, choice, text);
      update({ ...draft, values: { ...draft.values, policies }, preview: null });
    },
    change(values: Partial<Values>) {
      if (
        draft &&
        !values.easing &&
        values.parameterSource &&
        values.parameterSource !== "constant" &&
        draft.values.easing !== "easeInOut"
      )
        values = { ...values, easing: "linear" };
      if (draft && values.speedUnit)
        values = { ...values, rpm: convertSpeed(draft.values, values.speedUnit) };
      if (draft)
        update({
          ...draft,
          values: { ...draft.values, ...values },
          preview:
            values.enabled === false
              ? null
              : draft.preview &&
                  values.closedField === "" &&
                  (draft.preview.limitSample === "conflict" ||
                    draft.preview.limitSample === "closedLimit")
                ? { ...draft.preview, limitSample: "unconfirmed" }
                : draft.preview,
        });
    },
    changeLimitSample(key: string) {
      if (!draft?.preview) return;
      const limitSample = limitSamples(!!draft.values.closedField).find((value) => value === key);
      if (limitSample) update({ ...draft, preview: { ...draft.preview, limitSample } });
    },
    play(options: Partial<NonNullable<Draft["preview"]>> = {}) {
      if (draft)
        update({
          ...draft,
          preview: {
            scope: "rule",
            paused: false,
            rate: 1,
            sample: usesSampleFeedback(draft.values) ? true : draft.values.feedback?.running,
            limitSample: "openLimit",
            directionSample: 1,
            numericSample: 0,
            ...draft.preview,
            ...options,
          },
        });
    },
    control(action: "trigger" | "stop") {
      if (draft?.preview) update({ ...draft }, action);
    },
    reset() {
      if (!draft?.preview) return;
      project(null);
      update({ ...draft });
    },
    exit() {
      if (draft) update({ ...draft, preview: null });
    },
    requestClose() {
      if (!draft || draft.leaving) return;
      if (JSON.stringify(draft.values) === JSON.stringify(fields(draft.saved ?? DEFAULT_ROTATION)))
        close();
      else update({ ...draft, leaving: true, preview: null });
    },
    resumeEditing() {
      if (draft) update({ ...draft, leaving: false });
    },
    close,
    documentChanged(event: DocumentChangeEvent): boolean {
      if (transformPreview) showTransform(null);
      if (!draft) return false;
      const node = event.document.nodes.find((item) => item.id === draft?.nodeId);
      if (
        event.kind === "lifecycle" ||
        event.commandType === "document.replace" ||
        !node ||
        (!draft.values.target && node.type !== "rect")
      ) {
        close();
        return true;
      }
      if (JSON.stringify(node.motion?.rotation) !== JSON.stringify(draft.saved)) close();
      else if (
        draft.preview &&
        !draft.values.conditions &&
        !draft.values.feedback &&
        draft.values.directionSource === "constant" &&
        draft.values.parameterSource === "constant" &&
        !allowsIllustration(event.document.canvas.motion?.purpose)
      )
        update({ ...draft, preview: null });
      return false;
    },
  };
}
export type RotationEditor = ReturnType<typeof createRotationEditor>;
