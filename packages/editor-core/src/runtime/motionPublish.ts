import { planSequence } from "./sequence";
import { materialIdentity } from "../materials/versions";
import { hasMotionPart } from "../materials/svgImport";
import { styleProperties } from "./styleRules";
import { resolveTransformEffects, transformEffects } from "./bodyTransform";
import type { MotionDevice, StyleRule, InputFallback } from "../types/schema";
import { calculate } from "./calculation";
import type { MotionCondition } from "./conditions";
import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import { validateEditorDocument } from "../commands/documentValue";
import type { DeviceLookup } from "../commands/motionCopy";
import { discoverDeviceRealtimeProperties } from "../data-sources/runtime-bridge";
import { listMotionRules, motionKey } from "./motionManager";

export type MotionPublishCode =
  | "sequence"
  | "invalid"
  | "calculation"
  | "target"
  | "binding"
  | "unverified"
  | "unit"
  | "fallback"
  | "staticAlternative"
  | "illustration"
  | "performance"
  | "flash"
  | "conflict";
export interface MotionPublishIssue {
  code: MotionPublishCode;
  severity: "error" | "warning";
  detail: string;
  nodeId?: string;
  ruleKey?: string;
  sequence?: ReturnType<typeof planSequence>["issues"][number];
}
export interface MotionPublishOptions {
  materials?: Parameters<typeof listMotionRules>[1];
  lookup?: DeviceLookup;
  activeRuleBudget?: number;
  blockWarnings?: boolean;
  canRead?: (nodeId: string, propertyId: string, device?: MotionDevice) => boolean;
}
function overlap(a: StyleRule, b: StyleRule) {
  if (
    a.propertyId !== b.propertyId ||
    a.device?.deviceId !== b.device?.deviceId ||
    a.device?.connectionId !== b.device?.connectionId
  )
    return true;
  if (a.equals !== undefined && b.equals !== undefined) return a.equals === b.equals;
  const low = (s: StyleRule) => s.min ?? Number(s.equals);
  const high = (s: StyleRule) => s.max ?? Number(s.equals);
  return low(a) <= high(b) && low(b) <= high(a);
}
export function checkMotionPublish(
  document: ReadonlyEditorDocument,
  options: MotionPublishOptions = {},
) {
  const issues: MotionPublishIssue[] = [];
  const checked = validateEditorDocument(document);
  if (!checked.ok) {
    const { path, message } = checked.error;
    const index = /nodes\[(\d+)\]/.exec(path);
    issues.push({
      severity: "error",
      code: checked.error.calculationFailure ?? "invalid",
      detail: path + " · " + message,
      nodeId: index ? document.nodes[Number(index[1])]?.id : undefined,
    });
    return { issues, canPublish: false };
  }
  const doc = checked.value;
  for (const { error, id, after } of planSequence(doc).issues)
    issues.push({
      severity: error === "timeoutStop" ? "warning" : "error",
      code: "sequence",
      nodeId: id,
      sequence: { error, id, after },
      detail: [error, after].filter(Boolean).join(" · "),
    });
  const cache = new Map<string, ReturnType<typeof discoverDeviceRealtimeProperties> | null>();
  function fields(connection: string, device: string) {
    const key = JSON.stringify([connection, device]);
    if (!cache.has(key)) {
      const item = options.lookup?.(connection, device);
      cache.set(key, item?.deviceId === device ? discoverDeviceRealtimeProperties(item) : null);
    }
    return cache.get(key);
  }
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const node of doc.nodes) {
    if (
      materialIdentity(node.type).version &&
      !options.materials?.some((m) => m.type === node.type)
    )
      issues.push({
        code: options.materials ? "target" : "unverified",
        severity: options.materials ? "error" : "warning",
        nodeId: node.id,
        detail: node.type,
      });
  }
  const rows = listMotionRules(doc, options.materials);
  const active = rows.filter((r) => r.enabled);
  const budget =
    options.activeRuleBudget !== undefined && options.activeRuleBudget >= 0
      ? Math.min(100, options.activeRuleBudget)
      : 100;
  if (active.length > budget)
    issues.push({
      severity: "warning",
      code: "performance",
      detail: active.length + " > " + budget,
    });
  const flashes = active.filter(
    (r) => r.kind === "emphasis" && nodes.get(r.nodeId)?.motion?.emphasis?.kind === "blink",
  ).length;
  const styles = new Map<string, StyleRule>();
  const overridden = new Map<string, string>();
  for (const n of doc.nodes) {
    for (const s of n.motion?.styles ?? []) styles.set(motionKey(n.id, "styles", s.id), s);
    if (!n.motion?.transform) continue;
    const effects = transformEffects(n.motion.transform);
    const winners = resolveTransformEffects(effects, n.motion.rotation);
    effects.forEach((effect, index) => {
      if (effect.enabled && !winners.includes(effect))
        overridden.set(
          motionKey(n.id, "transform", String(index)),
          [effect.kind, index + 1, effect.target, effect.priority ?? 0].join(" · "),
        );
    });
  }
  for (const row of rows) {
    const m = nodes.get(row.nodeId)?.motion;
    function add(
      code: MotionPublishCode,
      detail: string,
      severity: MotionPublishIssue["severity"] = "error",
    ) {
      issues.push({ code, detail, severity, nodeId: row.nodeId, ruleKey: row.key });
    }
    const label = [row.kind, row.detail].filter(Boolean).join(" · ");
    if (row.enabled) {
      const conflict = overridden.get(row.key);
      if (conflict) add("conflict", conflict, "warning");
      const geometry = nodes.get(row.nodeId)?.geometryData;
      if (
        row.kind === "flow" &&
        geometry &&
        !geometry.flowBinding &&
        geometry.flowSpeedMode !== "signed" &&
        !geometry.flowPending
      )
        add("illustration", label, "warning");
      function fallback(slot: string, policy?: InputFallback) {
        for (const [reason, action] of Object.entries(policy ?? {}))
          if (action === "hold" || typeof action === "object")
            add(
              "fallback",
              [slot, reason, action === "hold" ? action : JSON.stringify(action)].join(" · "),
              "warning",
            );
      }
      if (row.kind === "rotation" && m?.rotation) {
        const r = m.rotation;
        if (
          !r.conditions &&
          !r.feedback &&
          !r.directionInput &&
          (!r.parameter || r.parameter.source === "constant")
        )
          add("illustration", label, "warning");
        fallback("feedback", r.fallback?.feedback);
        fallback("parameter", r.fallback?.parameter);
      }
      if (row.kind === "rangeFill") fallback(label, m?.rangeFill?.fallback);
      if (row.kind === "emphasis" && m?.emphasis?.kind === "blink" && flashes > 1)
        add("flash", label + " × " + flashes, "warning");
      const s = styles.get(row.key);
      if (s) {
        fallback(s.id, s.fallback);
        let earlier = true;
        for (const peer of m?.styles ?? []) {
          if (peer === s) earlier = false;
          if (
            !peer.enabled ||
            peer.priority < s.priority ||
            (!earlier && peer.priority === s.priority)
          )
            continue;
          const shared = [...styleProperties, "stateImage", "panelVisible"] as const;
          const property = shared.find((p) => s[p] !== undefined && peer[p] !== undefined);
          if (property && overlap(s, peer))
            add(
              "conflict",
              `${s.id} ← ${peer.id} · ${property} · ${s.priority} / ${peer.priority}`,
              "warning",
            );
        }
      }
      if (
        (s && !s.signalIcon && !s.signalText && !s.stateImage && s.visible === undefined) ||
        (["emphasis", "rotation", "flow", "transform", "trace"].includes(row.kind) &&
          !m?.styles?.some((x) => x.enabled && (x.signalText || x.signalIcon || x.stateImage)))
      )
        add("staticAlternative", label, "warning");
    }
    if ((row.kind === "events" || row.kind === "travel") && row.status === "error")
      add("target", label);
    if (row.kind === "rotation" && m?.rotation?.target && m.rotation.target.kind !== "marker") {
      const part = m.rotation.target;
      const material = options.materials?.find((x) => x.type === nodes.get(row.nodeId)?.type);
      if (!options.materials) add("unverified", part.partId, "warning");
      else if (!hasMotionPart(nodes.get(row.nodeId), material, part, options.materials))
        add("target", part.partId + " @ " + part.version);
    }
    function condition(c: DeepReadonly<MotionCondition>) {
      if ("children" in c) {
        c.children.forEach(condition);
        return;
      }
      const calc = c.calculation;
      if (!calc) return;
      const inputs = [c, ...calc.inputs];
      if (options.canRead) {
        const canReadAll = inputs.every(
          (input) => options.canRead!(row.nodeId, input.propertyId, input.device) === true,
        );
        if (!canReadAll) {
          for (let i = 0; i < inputs.length; i++) {
            const input = inputs[i]!;
            const declaredUnit = i === 0 ? calc.unit : calc.inputs[i - 1]!.unit;
            const field = fields(input.device.connectionId, input.device.deviceId)?.find(
              (f) => f.key === input.propertyId,
            );
            if (field && (field.unit ?? "") !== declaredUnit) {
              add(
                "unit",
                `${c.propertyId} · unit changed / 单位变化 ${declaredUnit} → ${field.unit ?? ""}`,
              );
            }
          }
          const { error, failure } = calculate(calc);
          if (error) add(failure ?? "calculation", c.propertyId + " · " + error);
          return;
        }
      }
      const { error, failure } = calculate(calc, (i) => {
        const input = inputs[i]!;
        const field = fields(input.device.connectionId, input.device.deviceId)?.find(
          (f) => f.key === input.propertyId,
        );
        return {
          unit: field ? (field.unit ?? "") : undefined,
          value: typeof field?.value === "number" ? field.value : undefined,
        };
      });
      if (error) add(failure ?? "calculation", c.propertyId + " · " + error);
    }
    if (row.kind === "rotation" && m?.rotation?.conditions) condition(m.rotation.conditions);
    if (row.status === "pending") add("binding", label);
    for (const [connection, device, key] of row.fields) {
      const path = [connection, device, key].join(" / ");
      if (
        !device ||
        !key ||
        !Object.prototype.hasOwnProperty.call(doc.dataSources.connections, connection)
      ) {
        add("binding", path);
        continue;
      }
      const available = fields(connection, device);
      if (!available) add("unverified", path, "warning");
      else {
        const field = available.find((f) => f.key === key);
        if (!field) add("binding", path);
        else if (row.kind === "rangeFill" && m?.rangeFill?.unit && field.unit !== m.rangeFill.unit)
          add("unit", path + " · " + (field.unit ?? "—") + " ≠ " + m.rangeFill.unit);
      }
    }
  }
  return {
    issues,
    canPublish: !issues.some((i) => i.severity === "error" || options.blockWarnings),
  };
}
