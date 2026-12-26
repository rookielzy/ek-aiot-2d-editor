import { createUuid } from "@ek-aiot/uuid";
import type { DeepReadonly } from "../commands/types";
import { resolveImpeller } from "../materials/svgImport";
import {
  allowsIllustration,
  supportsBodyTransform,
  supportsDeviceStates,
  supportsStyleRules,
  type BodyTransform,
  type CanvasPurpose,
  type EditorDocument,
  type Emphasis,
  type MaterialItem,
  type Mechanical,
  type MotionDevice,
  type NodeInstance,
  type PathStyle,
  type PathTrace,
  type PathTravel,
  type RangeFill,
  type RotationFeedback,
  type RotationRule,
  type StyleRule,
  type TransformEffect,
} from "../types/schema";
import { fallbackRenderTypeForNodeType } from "../utils/render";
import { transformEffects } from "./bodyTransform";
import { transformFields, updateTransform } from "./bodyTransformForm";
import { effectKey, motionEffects, type CustomEffect, type MotionEffect } from "./customEffect";
import { emphasisDefaults } from "./emphasis";
import { mechanicalKinds } from "./mechanical";
import type { MotionEventRule } from "./motionEvents";
import type { MotionRuleSlot, NodeMotionMaterialLike } from "./motionViewModel";
import { defaultFlowStyle, defaultTrace, supportsTrace } from "./pathEffects";
import { DEFAULT_PIPE_FLOW_SPEED } from "./pipeFlow";
import { fillKinds } from "./rangeFill";
import { DEFAULT_ROTATION, ROTATION_FEEDBACK_LABELS } from "./rotation";
import { deviceStates } from "./styleRules";

export type MotionViewLocale = "zh" | "en" | "zh-CN" | "en-US";
export type NormalizedMotionLocale = "zh" | "en";

export function normalizeMotionLocale(locale?: MotionViewLocale): NormalizedMotionLocale {
  return locale?.toLowerCase().startsWith("en") ? "en" : "zh";
}

export function hasNodeFlowConfig(
  geometryData?: DeepReadonly<NodeInstance["geometryData"]>,
): boolean {
  if (!geometryData) return false;
  return (
    geometryData.flowEnabled !== undefined ||
    geometryData.flowPending === true ||
    geometryData.flowBinding !== undefined ||
    geometryData.flowSpeedBinding !== undefined ||
    geometryData.flowStyle !== undefined ||
    geometryData.signedFlow !== undefined
  );
}

export function rotorLabels(
  type?: string,
  target?: RotationRule["target"],
  part?: MaterialItem["impeller"],
) {
  if (target?.kind === "valve")
    return {
      preset: target.mode === "limits" ? "valveLimits" : "valvePercent",
      restore: "restoreValve",
    } as const;
  if (part?.bitmap) return { preset: "bitmapRotation", restore: "restorePart" } as const;
  if (part?.svg) return { preset: "svgRotation", restore: "restoreSvg" } as const;
  return type === "cooling_tower"
    ? ({ preset: "tower", restore: "restoreTower" } as const)
    : ({ preset: "pump", restore: "restorePump" } as const);
}

type Labels = typeof ROTATION_FEEDBACK_LABELS.zh;
export type MotionChoice =
  | Mechanical["kind"]
  | TransformEffect["kind"]
  | "valvePercent"
  | "valveLimits"
  | "bitmapRotation"
  | "svgRotation"
  | "tower"
  | "pump"
  | "marker"
  | "pulse"
  | "rotation"
  | "indicator"
  | "deviceStates"
  | "signalStates"
  | "styles"
  | "blank"
  | "meter"
  | "rangeFill"
  | "pressure"
  | "emphasis"
  | "trace"
  | "flow";
export type MotionRequest = { locate?: boolean; nodeId: string; propertyId?: string };
type MotionStart =
  | { mechanical: Mechanical["kind"]; field: string | undefined }
  | { deviceStates: true }
  | { transform: ReturnType<typeof transformFields> }
  | { propertyId: string; blank: boolean };
export function motionAvailable(type: string, materials: readonly { type: string }[]) {
  return (
    type === "pipe_path" ||
    type === "connection_route" ||
    (supportsBodyTransform(type) &&
      (!!fallbackRenderTypeForNodeType(type) || materials.some((m) => m.type === type)))
  );
}

function collectBaseMotionChoices(
  type: string,
  part?: MaterialItem["impeller"],
  valve?: MaterialItem["valveHandle"],
): {
  recommended: MotionChoice[];
  individual: MotionChoice[];
  includeBlank: boolean;
} {
  if (type === "pipe_path" || type === "connection_route") {
    return { recommended: [], individual: ["flow", "trace"], includeBlank: false };
  }
  if (!supportsBodyTransform(type)) {
    return { recommended: [], individual: [], includeBlank: false };
  }
  const styles = supportsStyleRules(type);
  const recommended: MotionChoice[] =
    type === "rect"
      ? ["indicator", "pulse"]
      : type === "chiller"
        ? ["deviceStates", "marker", "pulse"]
        : supportsDeviceStates(type)
          ? ["signalStates", "marker", "pulse"]
          : valve
            ? ["valvePercent", "valveLimits", "marker", "pulse"]
            : part
              ? [rotorLabels(type, undefined, part).preset, "marker", "pulse"]
              : ["marker", "pulse"];
  const individual: MotionChoice[] = ["breathe", "move", "scale", "opacity", "turn"];
  if (type === "rect") individual.unshift("rotation");
  const fills = fillKinds(type);
  if (fills.length) {
    individual.push(
      fills[0] === "meter" ? "meter" : type === "air_receiver_tank" ? "pressure" : "rangeFill",
    );
  }
  individual.push(...mechanicalKinds(type), "emphasis");
  if (supportsTrace(type)) individual.push("trace");
  if (styles) individual.push("styles");
  return { recommended, individual, includeBlank: styles };
}

export function motionChoices(
  type: string,
  query: string,
  labels: Labels,
  part?: MaterialItem["impeller"],
  valve?: MaterialItem["valveHandle"],
) {
  const needle = query.trim().toLocaleLowerCase();
  const groups: { title: string; items: MotionChoice[] }[] = [];
  function group(title: string, ...items: MotionChoice[]) {
    const matches = items.filter((key) =>
      [labels, ROTATION_FEEDBACK_LABELS.zh, ROTATION_FEEDBACK_LABELS.en].some((l) =>
        l[key].toLocaleLowerCase().includes(needle),
      ),
    );
    if (matches.length) groups.push({ title, items: matches });
  }
  const base = collectBaseMotionChoices(type, part, valve);
  if (base.recommended.length) group(labels.recommended, ...base.recommended);
  if (base.individual.length) group(labels.individual, ...base.individual);
  if (base.includeBlank) group("", "blank");
  return groups;
}

export function pumpPreset(
  part: MaterialItem["impeller"],
  feedback?: RotationFeedback,
): RotationRule {
  return {
    enabled: true,
    direction: part?.direction ?? "clockwise",
    rpm: part?.rpm ?? 30,
    pivotX: part?.pivotX ?? 50,
    pivotY: part?.pivotY ?? 50,
    target: part
      ? { kind: "impeller", partId: part.partId, version: part.version }
      : { kind: "marker" },
    feedback: { ...(feedback ?? part?.feedback) },
  };
}

export function createMotionPicker(
  open: (
    nodeId: string,
    saved?: DeepReadonly<RotationRule>,
    feedback?: RotationFeedback,
    preset?: RotationRule,
  ) => void,
) {
  const listeners = new Set<(start: MotionStart) => void>();
  return {
    subscribe(listener: (start: MotionStart) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(
      choice: MotionChoice,
      nodeId: string,
      saved?: DeepReadonly<RotationRule>,
      propertyId?: string,
      part?: MaterialItem["impeller"],
      valve?: MaterialItem["valveHandle"],
    ) {
      if (choice === "valveLimits" || choice === "valvePercent") {
        if (!valve) return;
        const mode = choice === "valveLimits" ? "limits" : "percent";
        open(nodeId, saved, undefined, {
          enabled: true,
          direction: "clockwise",
          rpm: 0,
          pivotX: valve.pivotX,
          pivotY: valve.pivotY,
          target: { kind: "valve", mode, partId: valve.partId, version: valve.version },
          parameter: {
            source: "linear",
            target: "angle",
            propertyId: "",
            inputStart: 0,
            inputEnd: 100,
            outputStart: 0,
            outputEnd: 90,
            followMs: mode === "limits" ? 0 : 200,
          },
        });
        return;
      }
      if (
        choice === "bitmapRotation" ||
        choice === "svgRotation" ||
        choice === "pump" ||
        choice === "tower" ||
        choice === "marker"
      ) {
        const feedback = propertyId ? { propertyId } : (saved?.feedback ?? part?.feedback);
        open(
          nodeId,
          saved,
          undefined,
          pumpPreset(choice === "marker" ? undefined : part, feedback),
        );
        return;
      }
      if (choice === "rotation" || choice === "indicator") {
        const feedback = propertyId
          ? { propertyId }
          : choice === "indicator"
            ? (saved?.feedback ?? {})
            : undefined;
        open(nodeId, saved, feedback);
        return;
      }
      if (
        choice === "swing" ||
        choice === "belt" ||
        choice === "compressor" ||
        choice === "dryer"
      ) {
        for (const listener of listeners) listener({ mechanical: choice, field: propertyId });
        return '[name="mechanicalKind"]';
      }
      if (choice === "deviceStates" || choice === "signalStates") {
        for (const listener of listeners) listener({ deviceStates: true });
        return '[name="style-name-0"]';
      }
      if (choice === "meter" || choice === "rangeFill" || choice === "pressure")
        return '[name="fillKind"]';
      if (choice === "emphasis") return '[name="emphasis"]';
      if (choice === "trace") return '[name="pathTrace"]';
      if (choice === "flow") return '[name="flowEnabled"]';
      if (choice === "styles" || choice === "blank") {
        const blank = choice === "blank";
        for (const listener of listeners)
          listener({ blank, propertyId: propertyId ?? (blank ? "" : "run") });
        return '[name^="style-name-"]';
      }
      const transform = transformFields();
      transform.kind = choice === "pulse" ? "breathe" : choice;
      if (choice === "pulse") transform.periodMs = "1200";
      for (const listener of listeners) listener({ transform });
      return '[name="transformKind"]';
    },
  };
}

/** The stage dispatches only after a right click has been distinguished from a pan. */
export function attachMotionMenu(
  button: HTMLButtonElement,
  available: (id: string) => boolean,
  open: (id: string) => void,
) {
  const canvas = button.closest("main")!;
  const native = typeof button.showPopover === "function";
  if (!native) button.hidden = true;
  function dismiss() {
    if (native) button.hidePopover();
    else button.hidden = true;
  }
  function escape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      dismiss();
      canvas.closest<HTMLElement>(".ek-shell")?.focus();
    }
  }

  function show(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const { nodeId, x, y } = event.detail as { nodeId: string; x: number; y: number };
    if (!available(nodeId)) return;
    button.dataset.target = nodeId;
    if (native) button.showPopover();
    else button.hidden = false;
    const box = canvas.getBoundingClientRect();
    button.style.left = Math.max(box.left, Math.min(x, box.right - button.offsetWidth)) + "px";
    button.style.top = Math.max(box.top, Math.min(y, box.bottom - button.offsetHeight)) + "px";
    button.focus();
  }
  function choose() {
    dismiss();
    const target = button.dataset.target;
    if (target && available(target)) open(target);
  }
  canvas.addEventListener("ek-node-context", show);
  button.addEventListener("click", choose);
  button.addEventListener("keydown", escape);
  if (!native) button.addEventListener("blur", dismiss);
  return () => {
    canvas.removeEventListener("ek-node-context", show);
    button.removeEventListener("click", choose);
    button.removeEventListener("keydown", escape);
    button.removeEventListener("blur", dismiss);
  };
}

export type MotionPickerChoice = MotionChoice | "travel" | "events" | "custom";

export interface MotionPickerCatalogContext {
  node: DeepReadonly<NodeInstance>;
  document?: DeepReadonly<Pick<EditorDocument, "canvas" | "dataSources" | "nodes">>;
  materials?: readonly NodeMotionMaterialLike[];
  material?: NodeMotionMaterialLike | null;
  query?: string;
  locale?: MotionViewLocale;
}

export interface MotionPickerCatalogItem {
  choice: MotionPickerChoice;
  slot: MotionRuleSlot;
  label: string;
  keywords: readonly string[];
  group: "recommended" | "effects";
  singleton: boolean;
  configured: boolean;
  existingRuleId: string | null;
  existingCount: number;
  requiresDeviceBinding: boolean;
  illustrative: boolean;
}

export interface MotionPickerCatalogGroup {
  id: "recommended" | "effects";
  title: string;
  items: readonly MotionPickerCatalogItem[];
}

export interface MotionPickerCatalogResult {
  available: boolean;
  groups: readonly MotionPickerCatalogGroup[];
  items: readonly MotionPickerCatalogItem[];
}

export interface CreateDefaultMotionRuleContext {
  node: DeepReadonly<NodeInstance>;
  document?: DeepReadonly<Pick<EditorDocument, "canvas" | "dataSources" | "nodes">>;
  canvasPurpose?: CanvasPurpose;
  ownerBinding?: DeepReadonly<MotionDevice> | null;
  materials?: readonly NodeMotionMaterialLike[];
  material?: NodeMotionMaterialLike | null;
  propertyId?: string;
  customEffect?: Pick<MotionEffect, "id" | "version" | "fields"> | string;
  pathId?: string;
  locale?: MotionViewLocale;
  createId?: () => string;
}

export type DefaultMotionRuleResult =
  | {
      kind: "rotation";
      targetRuleId: "rotation";
      pending: boolean;
      rotation: RotationRule;
    }
  | {
      kind: "styles";
      targetRuleId: string;
      pending: boolean;
      added: StyleRule[];
      styles: StyleRule[];
    }
  | {
      kind: "transform";
      targetRuleId: string;
      pending: false;
      added: TransformEffect;
      transform: BodyTransform;
    }
  | {
      kind: "rangeFill";
      targetRuleId: "rangeFill";
      pending: boolean;
      rangeFill: RangeFill;
    }
  | {
      kind: "mechanical";
      targetRuleId: "mechanical";
      pending: boolean;
      mechanical: Mechanical;
    }
  | {
      kind: "emphasis";
      targetRuleId: "emphasis";
      pending: false;
      emphasis: Emphasis;
    }
  | {
      kind: "trace";
      targetRuleId: "trace";
      pending: false;
      trace: PathTrace;
    }
  | {
      kind: "travel";
      targetRuleId: "travel";
      pending: boolean;
      travel: PathTravel;
    }
  | {
      kind: "events";
      targetRuleId: string;
      pending: false;
      added: MotionEventRule;
      events: MotionEventRule[];
    }
  | {
      kind: "flow";
      targetRuleId: "flow";
      pending: boolean;
      flowPatch: Partial<PathStyle>;
    }
  | {
      kind: "custom";
      targetRuleId: "custom";
      pending: false;
      custom: CustomEffect;
    };

const EXTRA_CHOICE_LABELS = {
  zh: {
    travel: "路径运动",
    events: "事件触发",
    custom: ROTATION_FEEDBACK_LABELS.zh.customEffect,
  },
  en: {
    travel: "Path travel",
    events: "Event trigger",
    custom: ROTATION_FEEDBACK_LABELS.en.customEffect,
  },
} as const;

interface MotionChoiceMeta {
  slot: MotionRuleSlot;
  requiresDeviceBinding: boolean;
  illustrative: boolean;
}

const MOTION_CHOICE_META: Readonly<Record<MotionPickerChoice, MotionChoiceMeta>> = Object.freeze({
  valvePercent: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  valveLimits: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  bitmapRotation: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  svgRotation: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  tower: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  pump: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  marker: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  indicator: { slot: "rotation", requiresDeviceBinding: true, illustrative: false },
  rotation: { slot: "rotation", requiresDeviceBinding: false, illustrative: true },
  deviceStates: { slot: "styles", requiresDeviceBinding: true, illustrative: false },
  signalStates: { slot: "styles", requiresDeviceBinding: true, illustrative: false },
  styles: { slot: "styles", requiresDeviceBinding: true, illustrative: false },
  blank: { slot: "styles", requiresDeviceBinding: true, illustrative: false },
  pulse: { slot: "transform", requiresDeviceBinding: false, illustrative: true },
  breathe: { slot: "transform", requiresDeviceBinding: false, illustrative: true },
  move: { slot: "transform", requiresDeviceBinding: false, illustrative: true },
  scale: { slot: "transform", requiresDeviceBinding: false, illustrative: true },
  opacity: { slot: "transform", requiresDeviceBinding: false, illustrative: true },
  turn: { slot: "transform", requiresDeviceBinding: false, illustrative: true },
  meter: { slot: "rangeFill", requiresDeviceBinding: true, illustrative: false },
  rangeFill: { slot: "rangeFill", requiresDeviceBinding: true, illustrative: false },
  pressure: { slot: "rangeFill", requiresDeviceBinding: true, illustrative: false },
  swing: { slot: "mechanical", requiresDeviceBinding: true, illustrative: false },
  belt: { slot: "mechanical", requiresDeviceBinding: true, illustrative: false },
  compressor: { slot: "mechanical", requiresDeviceBinding: true, illustrative: false },
  dryer: { slot: "mechanical", requiresDeviceBinding: true, illustrative: false },
  emphasis: { slot: "emphasis", requiresDeviceBinding: false, illustrative: true },
  trace: { slot: "trace", requiresDeviceBinding: false, illustrative: true },
  flow: { slot: "flow", requiresDeviceBinding: false, illustrative: false },
  travel: { slot: "travel", requiresDeviceBinding: false, illustrative: false },
  events: { slot: "events", requiresDeviceBinding: false, illustrative: false },
  custom: { slot: "custom", requiresDeviceBinding: false, illustrative: true },
});

function choiceLabel(choice: MotionPickerChoice, locale: NormalizedMotionLocale): string {
  if (choice === "travel" || choice === "events" || choice === "custom") {
    return EXTRA_CHOICE_LABELS[locale][choice];
  }
  return ROTATION_FEEDBACK_LABELS[locale][choice];
}

function isSingletonSlot(slot: MotionRuleSlot): boolean {
  return slot !== "styles" && slot !== "transform" && slot !== "events";
}

function existingSlotState(
  node: DeepReadonly<NodeInstance>,
  slot: MotionRuleSlot,
): { configured: boolean; existingRuleId: string | null; existingCount: number } {
  const motion = node.motion;
  switch (slot) {
    case "rotation":
      return motion?.rotation
        ? { configured: true, existingRuleId: "rotation", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "rangeFill":
      return motion?.rangeFill
        ? { configured: true, existingRuleId: "rangeFill", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "mechanical":
      return motion?.mechanical
        ? { configured: true, existingRuleId: "mechanical", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "emphasis":
      return motion?.emphasis
        ? { configured: true, existingRuleId: "emphasis", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "trace":
      return motion?.trace
        ? { configured: true, existingRuleId: "trace", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "travel":
      return motion?.travel
        ? { configured: true, existingRuleId: "travel", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "custom":
      return motion?.custom
        ? { configured: true, existingRuleId: "custom", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "flow":
      return hasNodeFlowConfig(node.geometryData)
        ? { configured: true, existingRuleId: "flow", existingCount: 1 }
        : { configured: false, existingRuleId: null, existingCount: 0 };
    case "styles":
      return {
        configured: false,
        existingRuleId: null,
        existingCount: motion?.styles?.length ?? 0,
      };
    case "transform":
      return {
        configured: false,
        existingRuleId: null,
        existingCount: motion?.transform ? transformEffects(motion.transform).length : 0,
      };
    case "events":
      return {
        configured: false,
        existingRuleId: null,
        existingCount: motion?.events?.length ?? 0,
      };
  }
}

function resolveMaterialForNode(
  node: DeepReadonly<NodeInstance>,
  material?: NodeMotionMaterialLike | null,
  materials?: readonly NodeMotionMaterialLike[],
): NodeMotionMaterialLike | undefined {
  if (material) return material;
  return materials?.find((item) => item.type === node.type);
}

export function motionPickerCatalog(
  context: MotionPickerCatalogContext,
): MotionPickerCatalogResult {
  const { node, document, materials, query = "" } = context;
  const locale = normalizeMotionLocale(context.locale);
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const material = resolveMaterialForNode(node, context.material, materials);
  const available = motionAvailable(node.type, materials ?? (material ? [material] : []));
  if (!available) {
    return { available: false, groups: [], items: [] };
  }

  const part = resolveImpeller(node, material);
  const valve = material?.valveHandle;
  const needle = query.trim().toLocaleLowerCase();
  const base = collectBaseMotionChoices(node.type, part, valve);

  const recommendedChoices: MotionPickerChoice[] =
    node.type === "pipe_path" || node.type === "connection_route"
      ? ["flow"]
      : [...base.recommended];
  const effectChoices: MotionPickerChoice[] = [...base.individual];

  if (node.type === "pipe_path" || node.type === "connection_route") {
    const recommendedSet = new Set<MotionPickerChoice>(recommendedChoices);
    for (let i = effectChoices.length - 1; i >= 0; i -= 1) {
      if (recommendedSet.has(effectChoices[i]!)) effectChoices.splice(i, 1);
    }
  } else if (supportsBodyTransform(node.type)) {
    if (base.includeBlank) effectChoices.push("blank");
    const hasPathNodes = document?.nodes.some((candidate) => !!candidate.geometryData) ?? false;
    if (hasPathNodes || node.motion?.travel) {
      effectChoices.push("travel");
    }
    effectChoices.push("events");
    if (
      motionEffects().some((effect) => effect.targets.includes(node.type)) ||
      node.motion?.custom
    ) {
      effectChoices.push("custom");
    }
  }

  function buildItem(
    choice: MotionPickerChoice,
    group: "recommended" | "effects",
  ): MotionPickerCatalogItem | null {
    const zhLabel = choiceLabel(choice, "zh");
    const enLabel = choiceLabel(choice, "en");
    const meta = MOTION_CHOICE_META[choice];
    const keywords = [zhLabel, enLabel, choice, meta.slot];
    if (needle && !keywords.some((keyword) => keyword.toLocaleLowerCase().includes(needle))) {
      return null;
    }
    const singleton = isSingletonSlot(meta.slot);
    const existing = existingSlotState(node, meta.slot);
    return {
      choice,
      slot: meta.slot,
      label: locale === "en" ? enLabel : zhLabel,
      keywords,
      group,
      singleton,
      configured: singleton ? existing.configured : false,
      existingRuleId: singleton ? existing.existingRuleId : null,
      existingCount: existing.existingCount,
      requiresDeviceBinding: meta.requiresDeviceBinding,
      illustrative: meta.illustrative,
    };
  }

  const groups: MotionPickerCatalogGroup[] = [];
  const recommendedItems = recommendedChoices
    .map((choice) => buildItem(choice, "recommended"))
    .filter((item): item is MotionPickerCatalogItem => item !== null);
  if (recommendedItems.length > 0) {
    groups.push({
      id: "recommended",
      title: labels.recommended,
      items: recommendedItems,
    });
  }

  const effectItems = effectChoices
    .map((choice) => buildItem(choice, "effects"))
    .filter((item): item is MotionPickerCatalogItem => item !== null);
  if (effectItems.length > 0) {
    groups.push({
      id: "effects",
      title: labels.individual,
      items: effectItems,
    });
  }

  return {
    available: true,
    groups,
    items: groups.flatMap((group) => group.items),
  };
}

function allocateUniqueId(
  usedIds: Set<string>,
  preferred: string | undefined,
  createId: () => string,
): string {
  if (preferred && !usedIds.has(preferred)) {
    usedIds.add(preferred);
    return preferred;
  }
  if (preferred) {
    let suffix = 2;
    while (usedIds.has(`${preferred}-${suffix}`)) suffix += 1;
    const next = `${preferred}-${suffix}`;
    usedIds.add(next);
    return next;
  }
  let candidate = createId();
  while (usedIds.has(candidate)) candidate = createId();
  usedIds.add(candidate);
  return candidate;
}

function defaultRangeFillUnit(type: string): string {
  if (type === "flow_meter") return "m³/h";
  if (type === "electricity_meter") return "kW";
  if (type === "thermo_hygrometer") return "°C";
  if (type === "pressure_sensor" || type === "air_receiver_tank") return "MPa";
  return "%";
}

function createTransformEffect(choice: "pulse" | TransformEffect["kind"]): TransformEffect {
  const kind: TransformEffect["kind"] = choice === "pulse" ? "breathe" : choice;
  const periodMs = choice === "pulse" ? 1200 : 2000;
  const common = {
    enabled: true,
    target: "body" as const,
    periodMs,
    alternate: true,
  };
  switch (kind) {
    case "breathe":
      return { ...common, kind: "breathe" };
    case "scale":
      return { ...common, kind: "scale", uniform: true, x: 1.2, y: 1.2, pivotX: 50, pivotY: 50 };
    case "move":
      return { ...common, kind: "move", space: "relative", fromX: 0, fromY: 0, toX: 100, toY: 0 };
    case "opacity":
      return { ...common, kind: "opacity", min: 0.3, max: 1 };
    case "turn":
      return { ...common, kind: "turn", degrees: 90 };
  }
}

export function createDefaultMotionRule(
  choice: MotionPickerChoice,
  context: CreateDefaultMotionRuleContext,
): DefaultMotionRuleResult | null {
  const { node, document, materials } = context;
  const locale = normalizeMotionLocale(context.locale);
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const createId = context.createId ?? createUuid;
  const material = resolveMaterialForNode(node, context.material, materials);
  const part = resolveImpeller(node, material);
  const valve = material?.valveHandle;
  const ownerBinding =
    context.ownerBinding !== undefined
      ? (context.ownerBinding ?? undefined)
      : document && Object.prototype.hasOwnProperty.call(document.dataSources.bindings, node.id)
        ? document.dataSources.bindings[node.id]
        : undefined;
  const bound = Boolean(ownerBinding);
  const hasValidOwnerConnection = Boolean(
    ownerBinding &&
    (!document ||
      Object.prototype.hasOwnProperty.call(
        document.dataSources.connections,
        ownerBinding.connectionId,
      )),
  );
  const purpose: CanvasPurpose =
    context.canvasPurpose ?? document?.canvas.motion?.purpose ?? "monitoring";
  const prop = context.propertyId?.trim() ?? "";

  switch (choice) {
    case "valvePercent":
    case "valveLimits": {
      if (!supportsBodyTransform(node.type) || !valve) return null;
      const mode = choice === "valveLimits" ? "limits" : "percent";
      const ready = bound && prop.length > 0;
      const rotation: RotationRule = {
        enabled: ready,
        direction: "clockwise",
        rpm: 0,
        pivotX: valve.pivotX,
        pivotY: valve.pivotY,
        target: { kind: "valve", mode, partId: valve.partId, version: valve.version },
        parameter: {
          source: "linear",
          target: "angle",
          propertyId: prop,
          inputStart: 0,
          inputEnd: 100,
          outputStart: 0,
          outputEnd: 90,
          followMs: mode === "limits" ? 0 : 200,
        },
      };
      return { kind: "rotation", targetRuleId: "rotation", pending: !ready, rotation };
    }

    case "bitmapRotation":
    case "svgRotation":
    case "pump":
    case "tower":
    case "marker": {
      if (!supportsBodyTransform(node.type)) return null;
      const usePart = choice === "marker" ? undefined : part;
      const baseFeedback = usePart?.feedback;
      const feedbackProp = prop || baseFeedback?.propertyId || "";
      const running =
        baseFeedback?.running !== undefined
          ? baseFeedback.running
          : feedbackProp
            ? true
            : undefined;
      const feedback: RotationFeedback = feedbackProp
        ? {
            propertyId: feedbackProp,
            running: running ?? true,
            ...(baseFeedback?.offline !== undefined &&
            typeof baseFeedback.offline === typeof (running ?? true) &&
            baseFeedback.offline !== (running ?? true)
              ? { offline: baseFeedback.offline }
              : {}),
          }
        : {};
      const ready = bound && Boolean(feedback.propertyId) && feedback.running !== undefined;
      const rotation: RotationRule = {
        enabled: ready,
        direction: usePart?.direction ?? "clockwise",
        rpm: usePart?.rpm ?? 30,
        pivotX: usePart?.pivotX ?? 50,
        pivotY: usePart?.pivotY ?? 50,
        target: usePart
          ? { kind: "impeller", partId: usePart.partId, version: usePart.version }
          : { kind: "marker" },
        feedback,
      };
      return { kind: "rotation", targetRuleId: "rotation", pending: !ready, rotation };
    }

    case "indicator": {
      if (!supportsBodyTransform(node.type)) return null;
      const feedback: RotationFeedback = prop ? { propertyId: prop, running: true } : {};
      const ready = bound && Boolean(feedback.propertyId);
      const rotation: RotationRule = {
        enabled: ready,
        direction: DEFAULT_ROTATION.direction,
        rpm: DEFAULT_ROTATION.rpm,
        pivotX: DEFAULT_ROTATION.pivotX,
        pivotY: DEFAULT_ROTATION.pivotY,
        ...(node.type === "rect" ? {} : { target: { kind: "marker" as const } }),
        feedback,
      };
      return { kind: "rotation", targetRuleId: "rotation", pending: !ready, rotation };
    }

    case "rotation": {
      if (!supportsBodyTransform(node.type)) return null;
      if (node.type === "rect") {
        const rotation: RotationRule = {
          enabled: true,
          direction: DEFAULT_ROTATION.direction,
          rpm: DEFAULT_ROTATION.rpm,
          pivotX: DEFAULT_ROTATION.pivotX,
          pivotY: DEFAULT_ROTATION.pivotY,
        };
        return { kind: "rotation", targetRuleId: "rotation", pending: false, rotation };
      }
      // Non-rect nodes require a target + feedback in Schema v6.
      return createDefaultMotionRule(part ? "pump" : "marker", context);
    }

    case "deviceStates":
    case "signalStates": {
      if (!supportsDeviceStates(node.type)) return null;
      const existing = node.motion?.styles?.map((rule) => ({ ...rule })) ?? [];
      const usedIds = new Set(existing.map((rule) => rule.id));
      const presets = deviceStates(node.type, labels).map(
        (rule): StyleRule => ({
          ...rule,
          id: allocateUniqueId(usedIds, rule.id, createId),
          enabled: bound,
        }),
      );
      if (!presets.length) return null;
      return {
        kind: "styles",
        targetRuleId: `styles:${presets[0]!.id}`,
        pending: !bound,
        added: presets,
        styles: [...existing, ...presets],
      };
    }

    case "styles":
    case "blank": {
      if (!supportsStyleRules(node.type)) return null;
      const existing = node.motion?.styles?.map((rule) => ({ ...rule })) ?? [];
      const usedIds = new Set(existing.map((rule) => rule.id));
      const id = allocateUniqueId(usedIds, undefined, createId);
      const isBlank = choice === "blank";
      const fieldId = isBlank ? "" : prop || "run";
      const ready = !isBlank && bound && fieldId.length > 0;
      const isDevice = supportsDeviceStates(node.type);
      const added: StyleRule = {
        id,
        name: `${labels.styles} ${existing.length + 1}`,
        priority: 50,
        enabled: ready,
        propertyId: fieldId,
        equals: true,
        ...(isDevice ? { lamp: "#16a34a" } : { fill: "#16a34a" }),
      };
      return {
        kind: "styles",
        targetRuleId: `styles:${id}`,
        pending: !ready,
        added: [added],
        styles: [...existing, added],
      };
    }

    case "pulse":
    case "breathe":
    case "move":
    case "scale":
    case "opacity":
    case "turn": {
      if (!supportsBodyTransform(node.type)) return null;
      const existingCount = node.motion?.transform
        ? transformEffects(node.motion.transform).length
        : 0;
      const added = createTransformEffect(choice);
      const transform = updateTransform(node.motion?.transform, existingCount, added)!;
      return {
        kind: "transform",
        targetRuleId: `transform:${existingCount}`,
        pending: false,
        added,
        transform,
      };
    }

    case "meter":
    case "rangeFill":
    case "pressure": {
      const kinds = fillKinds(node.type);
      if (!kinds.length) return null;
      const kind =
        choice === "meter"
          ? kinds.includes("meter")
            ? "meter"
            : null
          : choice === "pressure"
            ? kinds.includes("pressure")
              ? "pressure"
              : null
            : kinds[0]!;
      if (!kind) return null;
      const ready = bound && prop.length > 0;
      const unit = defaultRangeFillUnit(node.type);
      const rangeFill: RangeFill =
        kind === "meter"
          ? {
              kind: "meter",
              enabled: ready,
              propertyId: prop,
              min: 0,
              max: 100,
              unit,
              pivotX: 50,
              pivotY: 50,
              startAngle: 135,
              endAngle: 405,
              precision: 1,
              durationMs: 300,
            }
          : {
              kind,
              enabled: ready,
              propertyId: prop,
              min: 0,
              max: kind === "pressure" ? 1 : 100,
              unit,
              amplitude: kind === "level" || kind === "volume" ? 3 : 0,
              speed: kind === "level" || kind === "volume" ? 1 : 0,
            };
      return { kind: "rangeFill", targetRuleId: "rangeFill", pending: !ready, rangeFill };
    }

    case "swing":
    case "belt":
    case "compressor":
    case "dryer": {
      if (!mechanicalKinds(node.type).includes(choice)) return null;
      let mechanical: Mechanical;
      let ready: boolean;
      if (choice === "compressor") {
        ready = false;
        mechanical = {
          kind: "compressor",
          enabled: false,
          propertyId: prop,
          loadPropertyId: "",
        };
      } else if (choice === "dryer") {
        ready = false;
        mechanical = {
          kind: "dryer",
          enabled: false,
          propertyId: prop,
          faultPropertyId: "",
        };
      } else if (choice === "swing") {
        ready = bound && prop.length > 0;
        mechanical = {
          kind: "swing",
          enabled: ready,
          propertyId: prop,
          reverse: false,
          pivotX: 50,
          pivotY: 50,
          baseAngle: 0,
          amplitude: 30,
          speed: 1,
        };
      } else {
        ready = bound && prop.length > 0;
        mechanical = {
          kind: "belt",
          enabled: ready,
          propertyId: prop,
          reverse: false,
          axis: "x",
          texture: "bars",
          spacing: 20,
          speed: 40,
        };
      }
      return { kind: "mechanical", targetRuleId: "mechanical", pending: !ready, mechanical };
    }

    case "emphasis": {
      if (!supportsBodyTransform(node.type)) return null;
      const emphasis: Emphasis = {
        ...emphasisDefaults.glow,
        enabled: true,
        frequency: 1,
        count: 3,
        color: "#ff9900",
      };
      return { kind: "emphasis", targetRuleId: "emphasis", pending: false, emphasis };
    }

    case "trace": {
      if (!supportsTrace(node.type)) return null;
      const trace: PathTrace = { ...defaultTrace, enabled: true };
      return { kind: "trace", targetRuleId: "trace", pending: false, trace };
    }

    case "flow": {
      if ((node.type !== "pipe_path" && node.type !== "connection_route") || !node.geometryData) {
        return null;
      }
      const style = node.geometryData.flowStyle
        ? { ...node.geometryData.flowStyle }
        : defaultFlowStyle(node.visual.strokeWidth);
      const speed = node.geometryData.flowSpeed ?? DEFAULT_PIPE_FLOW_SPEED;
      if (allowsIllustration(purpose)) {
        return {
          kind: "flow",
          targetRuleId: "flow",
          pending: false,
          flowPatch: {
            flowEnabled: true,
            flowSpeedMode: "fixed",
            flowSpeed: speed,
            flowStyle: style,
          },
        };
      }
      return {
        kind: "flow",
        targetRuleId: "flow",
        pending: true,
        flowPatch: {
          flowEnabled: false,
          flowPending: true,
          flowSpeedMode: "fixed",
          flowSpeed: speed,
          flowStyle: style,
        },
      };
    }

    case "travel": {
      if (!supportsBodyTransform(node.type)) return null;
      const pathId =
        context.pathId?.trim() ||
        document?.nodes.find((candidate) => !!candidate.geometryData)?.id ||
        "";
      if (!pathId) return null;
      if (allowsIllustration(purpose)) {
        const travel: PathTravel = {
          enabled: true,
          mode: "demo",
          pathId,
          follow: true,
          offset: 0,
          end: 100,
          durationMs: 5000,
          loop: false,
        };
        return { kind: "travel", targetRuleId: "travel", pending: false, travel };
      }
      if (hasValidOwnerConnection && ownerBinding && prop.length > 0) {
        const travel: PathTravel = {
          enabled: true,
          mode: "measured",
          pathId,
          follow: true,
          offset: 0,
          end: 100,
          device: { connectionId: ownerBinding.connectionId, deviceId: ownerBinding.deviceId },
          propertyId: prop,
          max: 100,
        };
        return { kind: "travel", targetRuleId: "travel", pending: false, travel };
      }
      const travel: PathTravel = {
        enabled: false,
        mode: "measured",
        pathId,
        follow: true,
        offset: 0,
        end: 100,
        propertyId: "",
        max: 100,
      };
      return { kind: "travel", targetRuleId: "travel", pending: true, travel };
    }

    case "events": {
      if (!supportsBodyTransform(node.type)) return null;
      const existing = node.motion?.events?.map((rule) => ({ ...rule })) ?? [];
      if (existing.length >= 32) return null;
      const usedIds = new Set(existing.map((rule) => rule.id));
      const id = allocateUniqueId(usedIds, undefined, createId);
      const added: MotionEventRule = {
        id,
        event: "click",
        color: "#3b82f6",
        durationMs: 600,
        enabled: true,
      };
      return {
        kind: "events",
        targetRuleId: `events:${id}`,
        pending: false,
        added,
        events: [...existing, added],
      };
    }

    case "custom": {
      const def =
        typeof context.customEffect === "object"
          ? context.customEffect
          : typeof context.customEffect === "string"
            ? motionEffects().find(
                (entry) =>
                  effectKey(entry) === context.customEffect && entry.targets.includes(node.type),
              )
            : motionEffects().find((entry) => entry.targets.includes(node.type));
      if (!def) return null;
      const params: CustomEffect["params"] = Object.fromEntries(
        def.fields.map((field) => [field.key, field.initial]),
      );
      const custom: CustomEffect = { id: def.id, version: def.version, params };
      return { kind: "custom", targetRuleId: "custom", pending: false, custom };
    }
  }
}
