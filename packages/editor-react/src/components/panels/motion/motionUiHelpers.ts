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
  Spline,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  createSetTravelCommand,
  editableSvg,
  feedbackPending,
  materialIdentity,
  motionKey,
  transformEffects,
  updateTransform,
  type BindingRuntimeValue,
  type BodyTransform,
  type CustomEffect,
  type DeepReadonly,
  type DefaultMotionRuleResult,
  type DocumentCommand,
  type Emphasis,
  type MaterialItem,
  type Mechanical,
  type MotionBatchAction,
  type MotionEventRule,
  type MotionHealthStatus,
  type MotionPickerChoice,
  type MotionPreview,
  type MotionRuleSlot,
  type MotionStatusReasonCode,
  type NodeInstance,
  type PathTrace,
  type PathTravel,
  type PipeDataFieldBinding,
  type PipeStylePatch,
  type RangeFill,
  type RotationRule,
  type StyleRule,
} from "@ek-aiot/2d-editor-core";

import type { BadgeProps } from "../../ui/badge";
import type { ReactEditorMessages } from "../../../i18n/messages";

export type MotionPreviewRate = MotionPreview["rate"];

export const EMPTY_SELECT_VALUE = "__empty__";

export function encodeSelectValue(value: string): string {
  return value === "" ? EMPTY_SELECT_VALUE : value;
}

export function decodeSelectValue(value: unknown): string {
  const str = String(value ?? "");
  return str === EMPTY_SELECT_VALUE ? "" : str;
}

export interface MotionStatusBadgeMeta {
  readonly variant: NonNullable<BadgeProps["variant"]>;
  readonly label: string;
}

export interface MotionRuleDetailMeta {
  readonly id: string;
  readonly slot: MotionRuleSlot;
  readonly subKind?: string;
  readonly title: string;
  readonly status: MotionHealthStatus;
  readonly statusReasonCode: MotionStatusReasonCode;
  readonly statusReason: string;
  readonly enabled: boolean;
  readonly supportsToggle: boolean;
  readonly canToggle: boolean;
  readonly canPreview: boolean;
  readonly advancedCount: number;
  readonly styleRuleId?: string;
  readonly transformIndex?: number;
  readonly eventRuleId?: string;
}

export type ParsedMotionRuleId =
  | { readonly kind: "rotation" }
  | { readonly kind: "flow" }
  | { readonly kind: "rangeFill" }
  | { readonly kind: "mechanical" }
  | { readonly kind: "emphasis" }
  | { readonly kind: "trace" }
  | { readonly kind: "travel" }
  | { readonly kind: "custom" }
  | { readonly kind: "styles"; readonly styleId: string }
  | { readonly kind: "transform"; readonly index: number }
  | { readonly kind: "events"; readonly eventId: string };

export function parseMotionRuleId(ruleId: string): ParsedMotionRuleId | null {
  switch (ruleId) {
    case "rotation":
    case "flow":
    case "rangeFill":
    case "mechanical":
    case "emphasis":
    case "trace":
    case "travel":
    case "custom":
      return { kind: ruleId };
  }
  if (ruleId.startsWith("styles:")) {
    const styleId = ruleId.slice("styles:".length);
    return styleId ? { kind: "styles", styleId } : null;
  }
  if (ruleId.startsWith("transform:")) {
    const index = Number(ruleId.slice("transform:".length));
    return Number.isInteger(index) && index >= 0 ? { kind: "transform", index } : null;
  }
  if (ruleId.startsWith("events:")) {
    const eventId = ruleId.slice("events:".length);
    return eventId ? { kind: "events", eventId } : null;
  }
  return null;
}

export function resolveMotionStatusBadge(
  status: MotionHealthStatus,
  reasonCode: MotionStatusReasonCode,
  messages: ReactEditorMessages["motionPanel"],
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

export function resolveMotionSlotIcon(slot: MotionRuleSlot, subKind?: string): LucideIcon {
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

const CHOICE_ICON_SPEC: Readonly<
  Record<MotionPickerChoice, readonly [slot: MotionRuleSlot, subKind?: string]>
> = Object.freeze({
  valvePercent: ["rotation", "valve"],
  valveLimits: ["rotation", "valve"],
  bitmapRotation: ["rotation"],
  svgRotation: ["rotation"],
  tower: ["rotation"],
  pump: ["rotation"],
  marker: ["rotation"],
  indicator: ["rotation"],
  rotation: ["rotation"],
  deviceStates: ["styles"],
  signalStates: ["styles"],
  styles: ["styles"],
  blank: ["styles"],
  pulse: ["transform", "breathe"],
  breathe: ["transform", "breathe"],
  move: ["transform", "move"],
  scale: ["transform", "scale"],
  opacity: ["transform", "opacity"],
  turn: ["transform", "turn"],
  meter: ["rangeFill", "meter"],
  pressure: ["rangeFill", "pressure"],
  rangeFill: ["rangeFill", "level"],
  swing: ["mechanical", "swing"],
  belt: ["mechanical", "belt"],
  compressor: ["mechanical", "compressor"],
  dryer: ["mechanical", "dryer"],
  emphasis: ["emphasis"],
  trace: ["trace"],
  flow: ["flow"],
  travel: ["travel"],
  events: ["events"],
  custom: ["custom"],
});

export function resolveMotionChoiceIcon(choice: MotionPickerChoice): LucideIcon {
  const [slot, subKind] = CHOICE_ICON_SPEC[choice];
  return resolveMotionSlotIcon(slot, subKind);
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

export function reorderStyleRules(
  rules: readonly DeepReadonly<StyleRule>[],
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
    if (found) ordered.push(structuredClone(found) as StyleRule);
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

export function ruleSupportsSampleInput(node: DeepReadonly<NodeInstance>, ruleId: string): boolean {
  const parsed = parseMotionRuleId(ruleId);
  if (!parsed) return false;
  if (parsed.kind === "styles" || parsed.kind === "rangeFill") return true;
  if (parsed.kind === "rotation") {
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
  node: DeepReadonly<NodeInstance>,
  ruleId: string,
  options: { rate: MotionPreviewRate; sampleText?: string },
): MotionPreview | null {
  const parsed = parseMotionRuleId(ruleId);
  if (!parsed) return null;
  const parsedSample = parsePreviewSampleText(options.sampleText ?? "");
  const numericSample = typeof parsedSample === "number" ? parsedSample : undefined;

  switch (parsed.kind) {
    case "rotation": {
      const rot = node.motion?.rotation;
      if (!rot) return null;
      const cloned = structuredClone(rot) as RotationRule;
      const param = cloned.parameter;
      const needsSyntheticFeedback = Boolean(
        cloned.target && feedbackPending(cloned.feedback, true),
      );

      let previewRotation: RotationRule;
      if (cloned.target?.kind === "valve" && param?.source === "linear" && !param.propertyId) {
        previewRotation = {
          ...cloned,
          enabled: true,
          parameter: { ...param, propertyId: "preview" },
        };
      } else if (needsSyntheticFeedback) {
        previewRotation = {
          ...cloned,
          enabled: true,
          feedback: { propertyId: "preview", running: true, offline: false },
        };
      } else {
        previewRotation = { ...cloned, enabled: true };
      }

      const defaultSample = needsSyntheticFeedback
        ? true
        : cloned.feedback?.running !== undefined
          ? cloned.feedback.running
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

    case "styles": {
      const rule = node.motion?.styles?.find((item) => item.id === parsed.styleId);
      if (!rule) return null;
      const cloned = structuredClone(rule) as StyleRule;
      const propKey = cloned.propertyId.trim() || "preview";
      const previewRule: StyleRule = {
        ...cloned,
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

    case "transform": {
      const current = node.motion?.transform;
      if (!current) return null;
      const cloned = structuredClone(current) as BodyTransform;
      const effects = transformEffects(cloned);
      const target = effects[parsed.index];
      if (!target) return null;
      const previewTransform = updateTransform(cloned, parsed.index, { ...target, enabled: true });
      if (!previewTransform) return null;
      return {
        nodeId: node.id,
        transform: previewTransform,
        transformIndex: parsed.index,
        scope: "rule",
        paused: false,
        rate: options.rate,
      };
    }

    case "rangeFill": {
      const rule = node.motion?.rangeFill;
      if (!rule) return null;
      const cloned = structuredClone(rule) as RangeFill;
      const fallbackSample = (cloned.min + cloned.max) / 2;
      const previewFill: RangeFill = {
        ...cloned,
        enabled: true,
        propertyId: cloned.propertyId.trim() || "preview",
      };
      return {
        nodeId: node.id,
        rangeFill: previewFill,
        sample: numericSample !== undefined ? numericSample : fallbackSample,
        scope: "rule",
        paused: false,
        rate: options.rate,
      };
    }

    case "mechanical": {
      const rule = node.motion?.mechanical;
      if (!rule) return null;
      const cloned = structuredClone(rule) as Mechanical;
      const baseProp = cloned.propertyId.trim() || "preview";
      const previewMechanical: Mechanical =
        cloned.kind === "compressor"
          ? {
              ...cloned,
              enabled: true,
              propertyId: baseProp,
              loadPropertyId: cloned.loadPropertyId.trim() || "preview-load",
            }
          : cloned.kind === "dryer"
            ? {
                ...cloned,
                enabled: true,
                propertyId: baseProp,
                faultPropertyId: cloned.faultPropertyId.trim() || "preview-fault",
              }
            : { ...cloned, enabled: true, propertyId: baseProp };
      return {
        nodeId: node.id,
        mechanical: previewMechanical,
        scope: "rule",
        paused: false,
        rate: options.rate,
      };
    }

    default:
      return null;
  }
}

export function hasMaterialMotionAssets(
  node: DeepReadonly<NodeInstance>,
  materials: readonly DeepReadonly<MaterialItem>[],
): boolean {
  const source = materials.find((item) => item.type === node.type);
  const { family, version } = materialIdentity(node.type);

  const hasSvgEditor = Boolean(editableSvg(source as MaterialItem | undefined));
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
  setRotationRule: (id: string, rule: RotationRule | null) => void;
  setStyleRules: (id: string, rules: StyleRule[]) => void;
  setBodyTransform: (id: string, rule: BodyTransform | null) => void;
  setRangeFill: (id: string, rule: RangeFill | null) => void;
  setMechanical: (id: string, rule: Mechanical | null) => void;
  setEmphasis: (id: string, rule: Emphasis | null) => void;
  setTrace: (id: string, rule: PathTrace | null) => void;
  setMotionEvents: (id: string, events: readonly MotionEventRule[]) => void;
  setCustomEffect: (id: string, rule: CustomEffect | null) => void;
  patchPipeGeometryStyle: (params: { id: string; patch: PipeStylePatch }) => void;
  manageMotion: (keys: string[], action: MotionBatchAction) => void;
  executeMotionCommand: (command: DocumentCommand) => void;
}

export function applyDefaultMotionRuleToStore(
  actions: MotionStoreActions,
  nodeId: string,
  result: DefaultMotionRuleResult,
): void {
  switch (result.kind) {
    case "rotation":
      actions.setRotationRule(nodeId, result.rotation);
      return;
    case "styles":
      actions.setStyleRules(nodeId, result.styles);
      return;
    case "transform":
      actions.setBodyTransform(nodeId, result.transform);
      return;
    case "rangeFill":
      actions.setRangeFill(nodeId, result.rangeFill);
      return;
    case "mechanical":
      actions.setMechanical(nodeId, result.mechanical);
      return;
    case "emphasis":
      actions.setEmphasis(nodeId, result.emphasis);
      return;
    case "trace":
      actions.setTrace(nodeId, result.trace);
      return;
    case "travel":
      actions.executeMotionCommand(createSetTravelCommand(nodeId, result.travel));
      return;
    case "events":
      actions.setMotionEvents(nodeId, result.events);
      return;
    case "flow":
      actions.patchPipeGeometryStyle({ id: nodeId, patch: result.flowPatch });
      return;
    case "custom":
      actions.setCustomEffect(nodeId, result.custom);
      return;
  }
}

export function toggleMotionRuleInStore(
  actions: MotionStoreActions,
  node: DeepReadonly<NodeInstance>,
  ruleId: string,
  enabled: boolean,
): void {
  const parsed = parseMotionRuleId(ruleId);
  if (!parsed) return;

  switch (parsed.kind) {
    case "rotation":
      if (node.motion?.rotation) {
        actions.setRotationRule(node.id, {
          ...(structuredClone(node.motion.rotation) as RotationRule),
          enabled,
        });
      }
      return;
    case "flow":
      if (node.geometryData) {
        actions.patchPipeGeometryStyle({
          id: node.id,
          patch: { flowEnabled: enabled, ...(enabled ? { flowPending: undefined } : {}) },
        });
      }
      return;
    case "rangeFill":
      if (node.motion?.rangeFill) {
        actions.setRangeFill(node.id, {
          ...(structuredClone(node.motion.rangeFill) as RangeFill),
          enabled,
        });
      }
      return;
    case "mechanical":
      if (node.motion?.mechanical) {
        actions.setMechanical(node.id, {
          ...(structuredClone(node.motion.mechanical) as Mechanical),
          enabled,
        });
      }
      return;
    case "emphasis":
      if (node.motion?.emphasis) {
        actions.setEmphasis(node.id, {
          ...(structuredClone(node.motion.emphasis) as Emphasis),
          enabled,
        });
      }
      return;
    case "trace":
      if (node.motion?.trace) {
        actions.setTrace(node.id, {
          ...(structuredClone(node.motion.trace) as PathTrace),
          enabled,
        });
      }
      return;
    case "travel": {
      const travel = node.motion?.travel;
      if (!travel) return;
      const cloned = structuredClone(travel) as PathTravel;
      let nextTravel: PathTravel;
      if (cloned.mode === "demo") {
        nextTravel = { ...cloned, enabled };
      } else if (cloned.device && cloned.propertyId) {
        nextTravel = {
          ...cloned,
          mode: "measured",
          device: cloned.device,
          propertyId: cloned.propertyId,
          enabled,
        };
      } else {
        nextTravel = {
          ...cloned,
          mode: "measured",
          propertyId: "",
          enabled: false,
        };
      }
      actions.executeMotionCommand(createSetTravelCommand(node.id, nextTravel));
      return;
    }
    case "styles":
      if (node.motion?.styles) {
        actions.setStyleRules(
          node.id,
          node.motion.styles.map((rule) => {
            const cloned = structuredClone(rule) as StyleRule;
            return cloned.id === parsed.styleId ? { ...cloned, enabled } : cloned;
          }),
        );
      }
      return;
    case "transform":
      if (node.motion?.transform) {
        const cloned = structuredClone(node.motion.transform) as BodyTransform;
        const effects = transformEffects(cloned);
        const target = effects[parsed.index];
        if (!target) return;
        actions.setBodyTransform(
          node.id,
          updateTransform(cloned, parsed.index, { ...target, enabled }),
        );
      }
      return;
    case "events":
      if (node.motion?.events) {
        actions.setMotionEvents(
          node.id,
          node.motion.events.map((rule) => {
            const cloned = structuredClone(rule) as MotionEventRule;
            return cloned.id === parsed.eventId ? { ...cloned, enabled } : cloned;
          }),
        );
      }
      return;
    case "custom":
      return;
  }
}

export function deleteMotionRuleInStore(
  actions: MotionStoreActions,
  node: DeepReadonly<NodeInstance>,
  ruleId: string,
): void {
  const parsed = parseMotionRuleId(ruleId);
  if (!parsed) return;

  switch (parsed.kind) {
    case "rotation":
      actions.setRotationRule(node.id, null);
      return;
    case "flow":
      actions.manageMotion([motionKey(node.id, "flow")], "delete");
      return;
    case "rangeFill":
      actions.setRangeFill(node.id, null);
      return;
    case "mechanical":
      actions.setMechanical(node.id, null);
      return;
    case "emphasis":
      actions.setEmphasis(node.id, null);
      return;
    case "trace":
      actions.setTrace(node.id, null);
      return;
    case "travel":
      actions.executeMotionCommand(createSetTravelCommand(node.id, null));
      return;
    case "custom":
      actions.setCustomEffect(node.id, null);
      return;
    case "styles":
      if (node.motion?.styles) {
        actions.setStyleRules(
          node.id,
          node.motion.styles
            .filter((rule) => rule.id !== parsed.styleId)
            .map((rule) => structuredClone(rule) as StyleRule),
        );
      }
      return;
    case "transform":
      if (node.motion?.transform) {
        actions.setBodyTransform(
          node.id,
          updateTransform(
            structuredClone(node.motion.transform) as BodyTransform,
            parsed.index,
            null,
          ),
        );
      }
      return;
    case "events":
      if (node.motion?.events) {
        actions.setMotionEvents(
          node.id,
          node.motion.events
            .filter((rule) => rule.id !== parsed.eventId)
            .map((rule) => structuredClone(rule) as MotionEventRule),
        );
      }
      return;
  }
}

export function getIndependentSourceBinding(
  node: DeepReadonly<NodeInstance>,
  ruleId: string,
): {
  slot: "feedback" | "parameter" | "style";
  binding?: PipeDataFieldBinding;
} | null {
  const parsed = parseMotionRuleId(ruleId);
  if (!parsed) return null;

  switch (parsed.kind) {
    case "styles": {
      const rule = node.motion?.styles?.find((item) => item.id === parsed.styleId);
      if (!rule) return null;
      return {
        slot: "style",
        binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
      };
    }
    case "rangeFill": {
      const rule = node.motion?.rangeFill;
      if (!rule) return null;
      return {
        slot: "parameter",
        binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
      };
    }
    case "mechanical": {
      const rule = node.motion?.mechanical;
      if (!rule) return null;
      return {
        slot: "feedback",
        binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
      };
    }
    case "rotation": {
      const rot = node.motion?.rotation;
      if (!rot) return null;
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
      return null;
    }
    case "travel": {
      const rule = node.motion?.travel;
      if (rule?.mode !== "measured") return null;
      return {
        slot: "parameter",
        binding: rule.device ? { ...rule.device, propertyId: rule.propertyId } : undefined,
      };
    }
    default:
      return null;
  }
}

export function applyIndependentSourceBinding(
  actions: MotionStoreActions,
  node: DeepReadonly<NodeInstance>,
  ruleId: string,
  binding: PipeDataFieldBinding | null,
): void {
  const parsed = parseMotionRuleId(ruleId);
  if (!parsed) return;
  const device = binding
    ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
    : undefined;
  const propertyId = binding?.propertyId ?? "";

  switch (parsed.kind) {
    case "styles":
      if (node.motion?.styles) {
        actions.setStyleRules(
          node.id,
          node.motion.styles.map((rule) => {
            const cloned = structuredClone(rule) as StyleRule;
            return cloned.id === parsed.styleId
              ? {
                  ...cloned,
                  device,
                  propertyId: propertyId || cloned.propertyId,
                  enabled: Boolean(device && (propertyId || cloned.propertyId)),
                }
              : cloned;
          }),
        );
      }
      return;
    case "rangeFill":
      if (node.motion?.rangeFill) {
        const rule = structuredClone(node.motion.rangeFill) as RangeFill;
        actions.setRangeFill(node.id, {
          ...rule,
          device,
          propertyId: propertyId || rule.propertyId,
          enabled: Boolean(device && (propertyId || rule.propertyId)),
        });
      }
      return;
    case "mechanical":
      if (node.motion?.mechanical) {
        const rule = structuredClone(node.motion.mechanical) as Mechanical;
        const nextProp = propertyId || rule.propertyId;
        const secondaryReady =
          rule.kind === "compressor"
            ? Boolean(rule.loadPropertyId.trim())
            : rule.kind === "dryer"
              ? Boolean(rule.faultPropertyId.trim())
              : true;
        actions.setMechanical(node.id, {
          ...rule,
          device,
          propertyId: nextProp,
          enabled: Boolean(device && nextProp.trim() && secondaryReady),
        });
      }
      return;
    case "rotation":
      if (node.motion?.rotation) {
        const rot = structuredClone(node.motion.rotation) as RotationRule;
        if (rot.target?.kind === "valve" && rot.parameter?.source === "linear") {
          actions.setRotationRule(node.id, {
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
          actions.setRotationRule(node.id, {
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
          actions.setRotationRule(node.id, {
            ...rot,
            parameter: {
              ...rot.parameter,
              device,
              propertyId: propertyId || rot.parameter.propertyId,
            },
            enabled: Boolean(device && (propertyId || rot.parameter.propertyId)),
          });
        }
      }
      return;
    case "travel":
      if (node.motion?.travel?.mode === "measured") {
        const rule = structuredClone(node.motion.travel) as Extract<
          PathTravel,
          { mode: "measured" }
        >;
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
        actions.executeMotionCommand(createSetTravelCommand(node.id, nextTravel));
      }
      return;
    default:
      return;
  }
}
