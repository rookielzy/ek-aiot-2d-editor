import { allowsIllustration } from "../types/schema";
import type { ReadonlyEditorDocument } from "../commands/types";
export const interactionEvents = [
  "click",
  "dblclick",
  "enter",
  "leave",
  "press",
  "release",
  "longpress",
  "focus",
  "blur",
  "confirm",
] as const;
const triggers = [
  ...interactionEvents,
  "scene-enter",
  "scene-exit",
  "start",
  "cycle",
  "complete",
  "stop",
  "host",
] as const;
const policies = ["restart", "smooth", "ignore", "merge", "queue", "parallel"] as const;
export type MotionEventRule = {
  enabled?: boolean;
  id: string;
  event: (typeof triggers)[number];
  sourceId?: string;
  sourceRuleId?: string;
  name?: string;
  color: string;
  effect?: "transition" | "sweep";
  target?: "body" | "whole" | "text" | "icon";
  delayMs?: number;
  fade?: boolean;
  slideX?: number;
  slideY?: number;
  scale?: number;
  angle?: number;
  width?: number;
  intensity?: number;
  maskLeft?: number;
  maskTop?: number;
  maskRight?: number;
  maskBottom?: number;
  intervalMs?: number;
  count?: number;
  durationMs?: number;
  limit?: number;
  retrigger?: (typeof policies)[number];
};
function identifier(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 256;
}
function bounded(n: unknown, min: number, max: number) {
  return n === undefined || (typeof n === "number" && Number.isInteger(n) && n >= min && n <= max);
}
function validScene(rule: MotionEventRule) {
  const transition = ["fade", "slideX", "slideY", "scale"];
  const sweep = [
    "angle",
    "width",
    "intensity",
    "intervalMs",
    "maskLeft",
    "maskTop",
    "maskRight",
    "maskBottom",
  ];
  const absent = (keys: string[]) => keys.every((key) => !(key in rule));
  if (rule.effect === undefined) return absent([...transition, ...sweep, "target", "delayMs"]);
  if (!["scene-enter", "scene-exit"].includes(rule.event) || !bounded(rule.delayMs, 0, 60000))
    return false;
  const fraction = (v: number | undefined, min: number, max: number) =>
    v === undefined || (typeof v === "number" && v >= min && v <= max);
  const target = rule.target === undefined ? "body" : rule.target;
  if (rule.effect === "transition")
    return (
      absent(sweep) &&
      ["body", "whole", "text", "icon"].includes(target) &&
      (rule.fade === undefined || typeof rule.fade === "boolean") &&
      bounded(rule.slideX, -10000, 10000) &&
      bounded(rule.slideY, -10000, 10000) &&
      fraction(rule.scale, 0, 10) &&
      bounded(rule.count, 1, 1)
    );
  return (
    rule.effect === "sweep" &&
    absent(transition) &&
    target === "body" &&
    bounded(rule.angle, -360, 360) &&
    bounded(rule.width, 1, 4096) &&
    [rule.maskLeft, rule.maskRight, rule.maskTop, rule.maskBottom].every((v) =>
      bounded(v, 0, 99),
    ) &&
    (rule.maskLeft ?? 0) + (rule.maskRight ?? 0) < 100 &&
    (rule.maskTop ?? 0) + (rule.maskBottom ?? 0) < 100 &&
    fraction(rule.intensity, 0, 1) &&
    bounded(rule.intervalMs, 0, 60000)
  );
}
export function validMotionEvents(input: unknown): input is MotionEventRule[] {
  if (!Array.isArray(input) || !input.length || input.length > 32) return false;
  const ids = new Set<string>();
  return input.every((raw: unknown) => {
    if (!raw || typeof raw !== "object") return false;
    const rule = raw as MotionEventRule;
    if (!identifier(rule.id) || ids.has(rule.id)) return false;
    ids.add(rule.id);
    const lifecycle = ["start", "cycle", "complete", "stop"].includes(rule.event);
    const local = !["host", "scene-enter", "scene-exit"].includes(rule.event);
    return (
      Object.keys(rule).every((k) =>
        [
          "enabled",
          "id",
          "event",
          "sourceId",
          "sourceRuleId",
          "name",
          "color",
          "effect",
          "target",
          "delayMs",
          "fade",
          "slideX",
          "slideY",
          "scale",
          "angle",
          "width",
          "intensity",
          "maskLeft",
          "maskTop",
          "maskRight",
          "maskBottom",
          "intervalMs",
          "count",
          "durationMs",
          "limit",
          "retrigger",
        ].includes(k),
      ) &&
      (rule.enabled === undefined || typeof rule.enabled === "boolean") &&
      validScene(rule) &&
      triggers.includes(rule.event) &&
      (rule.event === "host" ? identifier(rule.name) : rule.name === undefined) &&
      (rule.sourceId === undefined || (local && identifier(rule.sourceId))) &&
      (rule.sourceRuleId === undefined || (lifecycle && identifier(rule.sourceRuleId))) &&
      typeof rule.color === "string" &&
      /^#[0-9a-f]{6}$/i.test(rule.color) &&
      bounded(rule.durationMs, 100, 60000) &&
      bounded(rule.limit, 1, 8) &&
      bounded(rule.count, 1, 10) &&
      (rule.retrigger === undefined || policies.includes(rule.retrigger))
    );
  });
}

export type MotionNotice = {
  type: MotionEventRule["event"] | "limited";
  targetId: string;
  ruleId?: string;
  name?: string;
  reason?:
    | "ignored"
    | "merged"
    | "parallel-limit"
    | "queue-limit"
    | "cycle-limit"
    | "rate-limit"
    | "active-limit";
};
export interface MotionEvents {
  skipEntrance(): void;
  leaveScene(): void;
  subscribe(listener: (notice: MotionNotice) => void): () => void;
  emit(targetId: string, name: string): void;
  stop(targetId: string, ruleId?: string): void;
}

export function externalMotionSources(
  nodes: readonly {
    sequence?: { after?: string };
    motion?: { events?: readonly MotionEventRule[] };
  }[],
  selected: ReadonlySet<string>,
) {
  const sources = new Set<string>();
  for (const node of nodes) {
    const after = node.sequence?.after;
    if (after && !selected.has(after)) sources.add(after);
    for (const event of node.motion?.events ?? [])
      if (event.sourceId && !selected.has(event.sourceId)) sources.add(event.sourceId);
  }
  return [...sources];
}

export function hasSceneEntrance(doc: ReadonlyEditorDocument) {
  return (
    allowsIllustration(doc.canvas.motion?.purpose) &&
    doc.nodes.some(
      (n) =>
        n.visual.visible &&
        n.motion?.events?.some((e) => e.effect && e.enabled !== false && e.event === "scene-enter"),
    )
  );
}
