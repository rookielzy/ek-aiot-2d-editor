import type { Component } from "vue";
import {
  Activity,
  Cog,
  Droplets,
  Eye,
  Gauge,
  Maximize2,
  MousePointerClick,
  Move,
  Palette,
  Puzzle,
  RefreshCw,
  RotateCw,
  Route,
  Sparkles,
  Spline,
  Waves,
  Wind,
  Zap,
} from "@lucide/vue";
import {
  createSetTravelCommand,
  editableSvg,
  feedbackPending,
  materialIdentity,
  motionKey,
  transformEffects,
  updateTransform,
  type BindingRuntimeValue,
  type DefaultMotionRuleResult,
  type MaterialItem,
  type MotionHealthStatus,
  type MotionPickerChoice,
  type MotionPreview,
  type MotionRuleSlot,
  type MotionStatusReasonCode,
  type NodeInstance,
  type PathTravel,
  type PipeDataFieldBinding,
  type RotationRule,
  type StyleRule,
} from "@ek-aiot/2d-editor-core";

import type { BadgeVariants } from "../../../../components/ui/badge";
import type { EditorMessages } from "../../../../types/ui";

export type MotionPreviewRate = MotionPreview["rate"];

export interface MotionStatusBadgeMeta {
  readonly variant: NonNullable<BadgeVariants["variant"]>;
  readonly label: string;
}

export function resolveMotionStatusBadge(
  status: MotionHealthStatus,
  reasonCode: MotionStatusReasonCode,
  messages: EditorMessages["motionPanel"],
): MotionStatusBadgeMeta {
  switch (status) {
    case "live":
      return { variant: "live", label: messages.statusLive };
    case "simulated":
      return {
        variant: "simulated",
        label:
          reasonCode === "ok_simulated"
            ? messages.statusSimulatedContext
            : messages.statusSimulated,
      };
    case "pending":
      return { variant: "pending", label: messages.statusPending };
    case "error":
      return { variant: "error", label: messages.statusError };
    case "disabled":
      return { variant: "secondary", label: messages.statusDisabled };
  }
}

export function resolveMotionSlotIcon(slot: MotionRuleSlot, subKind?: string): Component {
  switch (slot) {
    case "rotation":
      return subKind === "valve" ? Gauge : RotateCw;
    case "styles":
      return Palette;
    case "flow":
      return Waves;
    case "rangeFill":
      return subKind === "meter" || subKind === "pressure" ? Gauge : Droplets;
    case "mechanical":
      return subKind === "dryer" ? Wind : Cog;
    case "transform":
      switch (subKind) {
        case "move":
          return Move;
        case "scale":
          return Maximize2;
        case "opacity":
          return Eye;
        case "turn":
          return RefreshCw;
        default:
          return Activity;
      }
    case "emphasis":
      return Zap;
    case "trace":
      return Spline;
    case "travel":
      return Route;
    case "events":
      return MousePointerClick;
    case "custom":
      return Puzzle;
  }
}

export function resolveMotionChoiceIcon(choice: MotionPickerChoice): Component {
  switch (choice) {
    case "valvePercent":
    case "valveLimits":
    case "meter":
    case "pressure":
      return Gauge;
    case "bitmapRotation":
    case "svgRotation":
    case "tower":
    case "pump":
    case "marker":
    case "indicator":
    case "rotation":
      return RotateCw;
    case "deviceStates":
    case "signalStates":
    case "styles":
    case "blank":
      return Palette;
    case "pulse":
    case "breathe":
      return Activity;
    case "move":
      return Move;
    case "scale":
      return Maximize2;
    case "opacity":
      return Eye;
    case "turn":
      return RefreshCw;
    case "rangeFill":
      return Droplets;
    case "swing":
    case "belt":
    case "compressor":
      return Cog;
    case "dryer":
      return Wind;
    case "emphasis":
      return Zap;
    case "trace":
      return Spline;
    case "flow":
      return Waves;
    case "travel":
      return Route;
    case "events":
      return MousePointerClick;
    case "custom":
      return Puzzle;
    default:
      return Sparkles;
  }
}

export function resolveMotionChoiceAnimation(
  choice: MotionPickerChoice,
): "spin" | "slide" | "pulse" | "fade" {
  switch (choice) {
    case "pump":
    case "tower":
    case "bitmapRotation":
    case "svgRotation":
    case "rotation":
    case "indicator":
    case "marker":
    case "turn":
    case "valvePercent":
    case "valveLimits":
    case "swing":
    case "compressor":
    case "dryer":
      return "spin";
    case "move":
    case "flow":
    case "belt":
    case "trace":
    case "travel":
      return "slide";
    case "styles":
    case "deviceStates":
    case "signalStates":
    case "blank":
    case "opacity":
      return "fade";
    default:
      return "pulse";
  }
}

/**
 * Reorders style rules according to their displayed priority-descending order and adjusts only the
 * moved rule's priority when required so the new top-to-bottom precedence holds in both
 * `projectStyleRules` and `evaluateStyleRules` ("top wins").
 */
export function reorderStyleRules(
  rules: readonly StyleRule[],
  displayedRuleIds: readonly string[],
  fromIndex: number,
  toIndex: number,
): StyleRule[] | null {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= displayedRuleIds.length ||
    toIndex >= displayedRuleIds.length
  ) {
    return null;
  }
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const ordered: StyleRule[] = [];
  for (const id of displayedRuleIds) {
    const found = byId.get(id);
    if (found) ordered.push({ ...found });
  }
  if (ordered.length !== rules.length) return null;

  const [moved] = ordered.splice(fromIndex, 1);
  if (!moved) return null;
  ordered.splice(toIndex, 0, moved);

  const prev = toIndex > 0 ? ordered[toIndex - 1] : undefined;
  const next = toIndex < ordered.length - 1 ? ordered[toIndex + 1] : undefined;

  if (next && moved.priority < next.priority) {
    moved.priority = next.priority;
  } else if (prev && moved.priority > prev.priority) {
    moved.priority = prev.priority;
  }

  return ordered;
}

export function parsePreviewSampleText(raw: string): BindingRuntimeValue | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "null") return null;
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) return numeric;
  return trimmed;
}

export function ruleSupportsSampleInput(node: NodeInstance, ruleId: string): boolean {
  if (ruleId.startsWith("styles:")) return true;
  if (ruleId === "rangeFill" || ruleId === "mechanical") return true;
  if (ruleId === "rotation") {
    const rot = node.motion?.rotation;
    if (!rot) return false;
    return Boolean(
      rot.feedback ||
      rot.conditions ||
      (rot.parameter && rot.parameter.source !== "constant") ||
      rot.directionInput,
    );
  }
  return false;
}

export function buildIsolatedRulePreview(
  node: NodeInstance,
  ruleId: string,
  options: { rate: MotionPreviewRate; sampleText?: string },
): MotionPreview | null {
  const parsedSample = parsePreviewSampleText(options.sampleText ?? "");
  const numericSample = typeof parsedSample === "number" ? parsedSample : undefined;

  if (ruleId === "rotation") {
    const rot = node.motion?.rotation;
    if (!rot) return null;
    const param = rot.parameter;
    const needsSyntheticFeedback = Boolean(rot.target && feedbackPending(rot.feedback, true));

    let previewRotation: RotationRule;
    if (rot.target?.kind === "valve" && param?.source === "linear" && !param.propertyId) {
      previewRotation = {
        ...rot,
        enabled: true,
        parameter: { ...param, propertyId: "preview" },
      };
    } else if (needsSyntheticFeedback) {
      previewRotation = {
        ...rot,
        enabled: true,
        feedback: { propertyId: "preview", running: true, offline: false },
      };
    } else {
      previewRotation = { ...rot, enabled: true };
    }

    const defaultSample = needsSyntheticFeedback
      ? true
      : rot.feedback?.running !== undefined
        ? rot.feedback.running
        : true;
    const defaultNumeric =
      param && param.source === "linear" ? (param.inputStart + param.inputEnd) / 2 : 50;

    return {
      nodeId: node.id,
      rotation: previewRotation,
      scope: "rule",
      paused: false,
      rate: options.rate,
      sample: parsedSample !== undefined ? parsedSample : defaultSample,
      numericSample: numericSample !== undefined ? numericSample : defaultNumeric,
      directionSample: 1,
      limitSample: "openLimit",
    };
  }

  if (ruleId.startsWith("styles:")) {
    const styleId = ruleId.slice("styles:".length);
    const rule = node.motion?.styles?.find((item) => item.id === styleId);
    if (!rule) return null;
    const propKey = rule.propertyId.trim() || "preview";
    const previewRule: StyleRule = {
      ...rule,
      enabled: true,
      propertyId: propKey,
    };
    delete previewRule.device;
    const defaultSample =
      previewRule.equals !== undefined
        ? previewRule.equals
        : previewRule.min !== undefined && previewRule.max !== undefined
          ? (previewRule.min + previewRule.max) / 2
          : true;
    return {
      nodeId: node.id,
      styles: [previewRule],
      styleValues: { [propKey]: parsedSample !== undefined ? parsedSample : defaultSample },
      scope: "rule",
      paused: false,
      rate: options.rate,
    };
  }

  if (ruleId.startsWith("transform:")) {
    const index = Number(ruleId.slice("transform:".length));
    const current = node.motion?.transform;
    if (!current || !Number.isInteger(index) || index < 0) return null;
    const effects = transformEffects(current);
    const target = effects[index];
    if (!target) return null;
    const previewTransform = updateTransform(current, index, { ...target, enabled: true });
    if (!previewTransform) return null;
    return {
      nodeId: node.id,
      transform: previewTransform,
      transformIndex: index,
      scope: "rule",
      paused: false,
      rate: options.rate,
    };
  }

  if (ruleId === "rangeFill") {
    const rule = node.motion?.rangeFill;
    if (!rule) return null;
    const fallbackSample = (rule.min + rule.max) / 2;
    return {
      nodeId: node.id,
      rangeFill: { ...rule, enabled: true },
      sample: numericSample !== undefined ? numericSample : fallbackSample,
      scope: "rule",
      paused: false,
      rate: options.rate,
    };
  }

  if (ruleId === "mechanical") {
    const rule = node.motion?.mechanical;
    if (!rule) return null;
    return {
      nodeId: node.id,
      mechanical: { ...rule, enabled: true },
      sample: parsedSample !== undefined ? parsedSample : true,
      scope: "rule",
      paused: false,
      rate: options.rate,
    };
  }

  return null;
}

export function hasMaterialMotionAssets(
  node: NodeInstance,
  materials: readonly MaterialItem[],
): boolean {
  const source = materials.find((item) => item.type === node.type);
  const { family, version } = materialIdentity(node.type);

  const hasSvgEditor = Boolean(editableSvg(source));
  const hasBitmapEditor = Boolean(
    source?.defaultVisual.renderType === "image" &&
    (!source.impeller || source.impeller.bitmap) &&
    !source.valveHandle,
  );
  const hasVersionEditor = Boolean(
    version ||
    (source
      ? ["image", "svg"].includes(source.defaultVisual.renderType)
      : materials.some((item) => materialIdentity(item.type).family === family)),
  );
  return hasSvgEditor || hasBitmapEditor || hasVersionEditor;
}

export interface MotionStoreActions {
  setRotationRule: (id: string, rule: RotationRule | null) => unknown;
  setStyleRules: (id: string, rules: StyleRule[]) => unknown;
  setBodyTransform: (
    id: string,
    rule: import("@ek-aiot/2d-editor-core").BodyTransform | null,
  ) => unknown;
  setRangeFill: (id: string, rule: import("@ek-aiot/2d-editor-core").RangeFill | null) => unknown;
  setMechanical: (id: string, rule: import("@ek-aiot/2d-editor-core").Mechanical | null) => unknown;
  setEmphasis: (id: string, rule: import("@ek-aiot/2d-editor-core").Emphasis | null) => unknown;
  setTrace: (id: string, rule: import("@ek-aiot/2d-editor-core").PathTrace | null) => unknown;
  setMotionEvents: (
    id: string,
    events: readonly import("@ek-aiot/2d-editor-core").MotionEventRule[],
  ) => unknown;
  setCustomEffect: (
    id: string,
    rule: import("@ek-aiot/2d-editor-core").CustomEffect | null,
  ) => unknown;
  patchPipeGeometryStyle: (params: {
    id: string;
    patch: import("@ek-aiot/2d-editor-core").PipeStylePatch;
  }) => unknown;
  manageMotion: (
    keys: string[],
    action: import("@ek-aiot/2d-editor-core").MotionBatchAction,
  ) => unknown;
  executeMotionCommand: (command: import("@ek-aiot/2d-editor-core").DocumentCommand) => unknown;
}

export function applyDefaultMotionRuleToStore(
  store: MotionStoreActions,
  nodeId: string,
  result: DefaultMotionRuleResult,
): void {
  switch (result.kind) {
    case "rotation":
      store.setRotationRule(nodeId, result.rotation);
      return;
    case "styles":
      store.setStyleRules(nodeId, result.styles);
      return;
    case "transform":
      store.setBodyTransform(nodeId, result.transform);
      return;
    case "rangeFill":
      store.setRangeFill(nodeId, result.rangeFill);
      return;
    case "mechanical":
      store.setMechanical(nodeId, result.mechanical);
      return;
    case "emphasis":
      store.setEmphasis(nodeId, result.emphasis);
      return;
    case "trace":
      store.setTrace(nodeId, result.trace);
      return;
    case "travel":
      store.executeMotionCommand(createSetTravelCommand(nodeId, result.travel));
      return;
    case "events":
      store.setMotionEvents(nodeId, result.events);
      return;
    case "flow":
      store.patchPipeGeometryStyle({ id: nodeId, patch: result.flowPatch });
      return;
    case "custom":
      store.setCustomEffect(nodeId, result.custom);
      return;
  }
}

export function toggleMotionRuleInStore(
  store: MotionStoreActions,
  node: NodeInstance,
  ruleId: string,
  enabled: boolean,
): void {
  if (ruleId === "rotation" && node.motion?.rotation) {
    store.setRotationRule(node.id, { ...node.motion.rotation, enabled });
    return;
  }
  if (ruleId === "flow" && node.geometryData) {
    store.patchPipeGeometryStyle({
      id: node.id,
      patch: { flowEnabled: enabled, ...(enabled ? { flowPending: undefined } : {}) },
    });
    return;
  }
  if (ruleId === "rangeFill" && node.motion?.rangeFill) {
    store.setRangeFill(node.id, { ...node.motion.rangeFill, enabled });
    return;
  }
  if (ruleId === "mechanical" && node.motion?.mechanical) {
    store.setMechanical(node.id, { ...node.motion.mechanical, enabled });
    return;
  }
  if (ruleId === "emphasis" && node.motion?.emphasis) {
    store.setEmphasis(node.id, { ...node.motion.emphasis, enabled });
    return;
  }
  if (ruleId === "trace" && node.motion?.trace) {
    store.setTrace(node.id, { ...node.motion.trace, enabled });
    return;
  }
  if (ruleId === "travel" && node.motion?.travel) {
    const travel = node.motion.travel;
    let nextTravel: PathTravel;
    if (travel.mode === "demo") {
      nextTravel = { ...travel, enabled };
    } else if (travel.device && travel.propertyId) {
      nextTravel = {
        ...travel,
        mode: "measured",
        device: travel.device,
        propertyId: travel.propertyId,
        enabled,
      };
    } else {
      nextTravel = {
        ...travel,
        mode: "measured",
        propertyId: "",
        enabled: false,
      };
    }
    store.executeMotionCommand(createSetTravelCommand(node.id, nextTravel));
    return;
  }
  if (ruleId.startsWith("styles:") && node.motion?.styles) {
    const id = ruleId.slice("styles:".length);
    const next = node.motion.styles.map((rule) => (rule.id === id ? { ...rule, enabled } : rule));
    store.setStyleRules(node.id, next);
    return;
  }
  if (ruleId.startsWith("transform:") && node.motion?.transform) {
    const index = Number(ruleId.slice("transform:".length));
    const effects = transformEffects(node.motion.transform);
    const target = effects[index];
    if (!target) return;
    store.setBodyTransform(
      node.id,
      updateTransform(node.motion.transform, index, { ...target, enabled }),
    );
    return;
  }
  if (ruleId.startsWith("events:") && node.motion?.events) {
    const id = ruleId.slice("events:".length);
    const next = node.motion.events.map((rule) => (rule.id === id ? { ...rule, enabled } : rule));
    store.setMotionEvents(node.id, next);
  }
}

export function deleteMotionRuleInStore(
  store: MotionStoreActions,
  node: NodeInstance,
  ruleId: string,
): void {
  if (ruleId === "rotation") {
    store.setRotationRule(node.id, null);
    return;
  }
  if (ruleId === "flow") {
    store.manageMotion([motionKey(node.id, "flow")], "delete");
    return;
  }
  if (ruleId === "rangeFill") {
    store.setRangeFill(node.id, null);
    return;
  }
  if (ruleId === "mechanical") {
    store.setMechanical(node.id, null);
    return;
  }
  if (ruleId === "emphasis") {
    store.setEmphasis(node.id, null);
    return;
  }
  if (ruleId === "trace") {
    store.setTrace(node.id, null);
    return;
  }
  if (ruleId === "travel") {
    store.executeMotionCommand(createSetTravelCommand(node.id, null));
    return;
  }
  if (ruleId === "custom") {
    store.setCustomEffect(node.id, null);
    return;
  }
  if (ruleId.startsWith("styles:") && node.motion?.styles) {
    const id = ruleId.slice("styles:".length);
    store.setStyleRules(
      node.id,
      node.motion.styles.filter((rule) => rule.id !== id),
    );
    return;
  }
  if (ruleId.startsWith("transform:") && node.motion?.transform) {
    const index = Number(ruleId.slice("transform:".length));
    store.setBodyTransform(node.id, updateTransform(node.motion.transform, index, null));
    return;
  }
  if (ruleId.startsWith("events:") && node.motion?.events) {
    const id = ruleId.slice("events:".length);
    store.setMotionEvents(
      node.id,
      node.motion.events.filter((rule) => rule.id !== id),
    );
  }
}

export function getIndependentSourceBinding(
  node: NodeInstance,
  ruleId: string,
): {
  slot: "feedback" | "parameter" | "style";
  binding?: PipeDataFieldBinding;
} | null {
  if (ruleId.startsWith("styles:")) {
    const styleId = ruleId.slice("styles:".length);
    const rule = node.motion?.styles?.find((item) => item.id === styleId);
    if (!rule) return null;
    return {
      slot: "style",
      binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
    };
  }
  if (ruleId === "rangeFill" && node.motion?.rangeFill) {
    const rule = node.motion.rangeFill;
    return {
      slot: "parameter",
      binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
    };
  }
  if (ruleId === "mechanical" && node.motion?.mechanical) {
    const rule = node.motion.mechanical;
    return {
      slot: "feedback",
      binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
    };
  }
  if (ruleId === "rotation" && node.motion?.rotation) {
    const rot = node.motion.rotation;
    if (rot.target?.kind === "valve" && rot.parameter?.source === "linear") {
      return {
        slot: "parameter",
        binding: rot.parameter.device
          ? { ...rot.parameter.device, propertyId: rot.parameter.propertyId }
          : undefined,
      };
    }
    if (rot.feedback) {
      return {
        slot: "feedback",
        binding:
          rot.feedback.device && rot.feedback.propertyId
            ? { ...rot.feedback.device, propertyId: rot.feedback.propertyId }
            : undefined,
      };
    }
    if (rot.parameter && rot.parameter.source !== "constant") {
      return {
        slot: "parameter",
        binding: rot.parameter.device
          ? { ...rot.parameter.device, propertyId: rot.parameter.propertyId }
          : undefined,
      };
    }
  }
  if (ruleId === "travel" && node.motion?.travel?.mode === "measured") {
    const rule = node.motion.travel;
    return {
      slot: "parameter",
      binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
    };
  }
  return null;
}

export function applyIndependentSourceBinding(
  store: MotionStoreActions,
  node: NodeInstance,
  ruleId: string,
  binding: PipeDataFieldBinding | null,
): void {
  const device = binding
    ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
    : undefined;
  const propertyId = binding?.propertyId ?? "";

  if (ruleId.startsWith("styles:") && node.motion?.styles) {
    const styleId = ruleId.slice("styles:".length);
    const next = node.motion.styles.map((rule) =>
      rule.id === styleId
        ? {
            ...rule,
            device,
            propertyId: propertyId || rule.propertyId,
            enabled: Boolean(device && (propertyId || rule.propertyId)),
          }
        : rule,
    );
    store.setStyleRules(node.id, next);
    return;
  }
  if (ruleId === "rangeFill" && node.motion?.rangeFill) {
    const rule = node.motion.rangeFill;
    store.setRangeFill(node.id, {
      ...rule,
      device,
      propertyId: propertyId || rule.propertyId,
      enabled: Boolean(device && (propertyId || rule.propertyId)),
    });
    return;
  }
  if (ruleId === "mechanical" && node.motion?.mechanical) {
    const rule = node.motion.mechanical;
    store.setMechanical(node.id, {
      ...rule,
      device,
      propertyId: propertyId || rule.propertyId,
    });
    return;
  }
  if (ruleId === "rotation" && node.motion?.rotation) {
    const rot = node.motion.rotation;
    if (rot.target?.kind === "valve" && rot.parameter?.source === "linear") {
      store.setRotationRule(node.id, {
        ...rot,
        parameter: {
          ...rot.parameter,
          device,
          propertyId: propertyId || rot.parameter.propertyId,
        },
        enabled: Boolean(device && (propertyId || rot.parameter.propertyId)),
      });
      return;
    }
    if (rot.feedback) {
      const nextProp = propertyId || rot.feedback.propertyId;
      store.setRotationRule(node.id, {
        ...rot,
        feedback: {
          ...rot.feedback,
          device,
          ...(nextProp ? { propertyId: nextProp } : {}),
        },
        enabled: Boolean(device && nextProp && rot.feedback.running !== undefined),
      });
      return;
    }
    if (rot.parameter && rot.parameter.source !== "constant") {
      store.setRotationRule(node.id, {
        ...rot,
        parameter: {
          ...rot.parameter,
          device,
          propertyId: propertyId || rot.parameter.propertyId,
        },
        enabled: Boolean(device && (propertyId || rot.parameter.propertyId)),
      });
    }
    return;
  }
  if (ruleId === "travel" && node.motion?.travel?.mode === "measured") {
    const rule = node.motion.travel;
    const nextProp = propertyId || rule.propertyId;
    const nextTravel: PathTravel =
      device && nextProp
        ? {
            enabled: true,
            pathId: rule.pathId,
            follow: rule.follow,
            offset: rule.offset,
            end: rule.end,
            mode: "measured",
            device,
            propertyId: nextProp,
            max: rule.max,
          }
        : {
            enabled: false,
            pathId: rule.pathId,
            follow: rule.follow,
            offset: rule.offset,
            end: rule.end,
            mode: "measured",
            ...(device ? { device } : {}),
            propertyId: "",
            max: rule.max,
          };
    store.executeMotionCommand(createSetTravelCommand(node.id, nextTravel));
  }
}
