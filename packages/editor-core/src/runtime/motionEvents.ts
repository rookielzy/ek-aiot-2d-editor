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
          "count",
          "durationMs",
          "limit",
          "retrigger",
        ].includes(k),
      ) &&
      (rule.enabled === undefined || typeof rule.enabled === "boolean") &&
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
