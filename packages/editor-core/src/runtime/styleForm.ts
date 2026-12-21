import { policyDraft, policyFields } from "./policyForm";
import { motionFieldKey, supportsDeviceStates } from "../types/schema";
import { createUuid } from "@ek-aiot/uuid";
import type { StyleRule } from "../types/schema";
import type { BindingValues } from "../types/runtime";
import type { ROTATION_FEEDBACK_LABELS } from "./rotation";
import { hasStateOutput, deviceStates, evaluateStyleRules, styleProperties } from "./styleRules";
import { hasControlChars } from "../data-sources/json";

type Labels = typeof ROTATION_FEEDBACK_LABELS.zh;
function styleFields(rule?: StyleRule) {
  const range = rule?.min !== undefined;
  return {
    stateImage: rule?.stateImage ?? "",
    lamp: rule?.lamp ?? "",
    signalText: rule?.signalText ?? "",
    signalSlot: rule?.signalSlot,
    signalIcon: rule?.signalIcon ?? "",
    panelVisible:
      rule?.panelVisible === undefined ? "inherit" : rule.panelVisible ? "show" : "hide",
    loadPercent: rule?.loadPercent ? "yes" : "no",
    id: rule?.id ?? createUuid(),
    name: rule?.name ?? "",
    priority: String(rule?.priority ?? 50),
    device: rule?.device,
    policies: policyDraft({ feedback: rule?.fallback }),
    propertyId: rule?.propertyId ?? "run",
    styleEnabled: rule?.enabled === false ? "no" : "yes",
    condition: range ? "range" : "equals",
    equals: JSON.stringify(rule?.equals ?? true),
    inputStart: String(rule?.min ?? 0),
    inputEnd: String(rule?.max ?? 100),
    colorMode: rule?.gradientTo ? "gradient" : rule?.alternateWith ? "alternating" : "solid",
    second: rule?.gradientTo ?? rule?.alternateWith ?? "#ff0000",
    periodMs: String(rule?.periodMs ?? 2000),
    fill: rule ? (rule.fill ?? "") : "#16a34a",
    stroke: rule?.stroke ?? "",
    strokeWidth: String(rule?.strokeWidth ?? ""),
    opacity: String(rule?.opacity ?? ""),
    visible: rule?.visible === undefined ? "inherit" : rule.visible ? "show" : "hide",
    simulated: JSON.stringify(rule?.equals ?? rule?.min ?? true),
  };
}
export type StyleFields = ReturnType<typeof styleFields>;
export function styleRows(rules: readonly StyleRule[] = []) {
  const samples = new Map<string, string>();
  return rules.map((rule) => {
    const row = styleFields(rule);
    const sample = samples.get(motionFieldKey(row)) ?? row.simulated;
    samples.set(motionFieldKey(row), sample);
    return { ...row, simulated: sample };
  });
}
export function editStyle(
  rows: StyleFields[],
  index: number,
  key: keyof StyleFields,
  value: string,
) {
  return rows
    .map((row, i) => {
      if (i !== index) return row;
      const next = { ...row, [key]: value };
      if (key === "condition" && value === "equals" && row.colorMode === "gradient")
        next.colorMode = "solid";
      if (key === "simulated") return next;
      if (key === "propertyId") {
        const existing = rows.find((r) => motionFieldKey(r) === motionFieldKey(next));
        if (existing) next.simulated = existing.simulated;
      }
      return next;
    })
    .map((row) =>
      key === "simulated" && rows[index] && motionFieldKey(row) === motionFieldKey(rows[index])
        ? { ...row, simulated: value }
        : row,
    );
}
export function moveStyle(rows: StyleFields[], from: number, to: number) {
  const next = [...rows];
  if (from >= 0 && from < rows.length && to >= 0 && to < rows.length)
    next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
function scalar(text: string) {
  const raw = text.trim();
  if (raw === "true" || raw === "false") return raw === "true";
  if (raw && Number.isFinite(Number(raw))) return Number(raw);
  if (raw.startsWith('"')) {
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value === "string") return value;
    } catch {
      return null;
    }
  }
  return raw || null;
}

export function stylePolicy(row: StyleFields, labels?: Labels) {
  return policyFields(
    {
      condition: true,
      policies: row.policies,
      parameterSource: "constant",
      feedback: { running: row.condition === "range" ? 0 : (scalar(row.equals) ?? undefined) },
    },
    labels,
  );
}
function decode(row: StyleFields, device: boolean): StyleRule | null {
  const name = row.name.trim(),
    propertyId = row.propertyId.trim(),
    priority = Number(row.priority);
  if (
    !name ||
    !propertyId ||
    hasControlChars(name + propertyId) ||
    !row.priority.trim() ||
    !Number.isSafeInteger(priority)
  )
    return null;
  const rule: StyleRule = {
    ...(row.device ? { device: row.device } : {}),
    id: row.id,
    name,
    propertyId,
    priority,
    enabled: row.styleEnabled === "yes",
  };
  if (row.condition === "range") {
    rule.min = Number(row.inputStart);
    rule.max = Number(row.inputEnd);
    if (
      !row.inputStart.trim() ||
      !row.inputEnd.trim() ||
      rule.min >= rule.max ||
      !Number.isFinite(rule.max - rule.min)
    )
      return null;
  } else {
    const value = scalar(row.equals);
    if (value === null) return null;
    rule.equals = value;
  }
  const policy = stylePolicy(row);
  if (policy.invalid) return null;
  if (policy.fallback?.feedback) rule.fallback = policy.fallback.feedback;
  if (device) {
    if (row.signalSlot) rule.signalSlot = row.signalSlot;
    if (row.lamp) rule.lamp = row.lamp;
    if (hasControlChars(row.stateImage + row.signalIcon + row.signalText)) return null;
    if (row.stateImage.trim()) rule.stateImage = row.stateImage.trim();
    if (row.signalText.trim()) rule.signalText = row.signalText.trim();
    if (row.signalIcon.trim()) rule.signalIcon = row.signalIcon.trim();
    if (row.panelVisible !== "inherit") rule.panelVisible = row.panelVisible === "show";
    if (row.loadPercent === "yes" && row.condition === "range") rule.loadPercent = true;
    return hasStateOutput(rule) ? rule : null;
  }
  if (row.fill) rule.fill = row.fill;
  if (row.stroke) rule.stroke = row.stroke;
  if (row.fill || row.stroke) {
    if (row.colorMode === "gradient" && row.condition === "range") rule.gradientTo = row.second;
    if (row.colorMode === "alternating") {
      rule.alternateWith = row.second;
      rule.periodMs = Number(row.periodMs);
      if (!(rule.periodMs >= 1 && rule.periodMs <= Number.MAX_SAFE_INTEGER)) return null;
    }
  }
  for (const key of ["opacity", "strokeWidth"] as const)
    if (row[key].trim()) {
      const value = Number(row[key]);
      if (!(value >= 0 && value <= (key === "opacity" ? 1 : Number.MAX_SAFE_INTEGER))) return null;
      rule[key] = value;
    }
  if (row.visible !== "inherit") rule.visible = row.visible === "show";
  return styleProperties.some((key) => rule[key] !== undefined) ? rule : null;
}

type Control = {
  key: keyof StyleFields & keyof Labels;
  choices?: Array<keyof Labels>;
  color?: boolean;
};
function controls(row: StyleFields, sample: boolean, type: string) {
  const list: Control[] = [
    { key: "name" },
    { key: "priority" },
    { key: "styleEnabled", choices: ["yes", "no"] },
    { key: "propertyId" },
    { key: "condition", choices: ["equals", "range"] },
  ];
  const range = row.condition === "range";
  if (range) list.push({ key: "inputStart" }, { key: "inputEnd" });
  else list.push({ key: "equals" });
  if (supportsDeviceStates(type)) {
    list.push({ key: "lamp", color: true }, { key: "signalText" }, { key: "signalIcon" });
    if (type === "chiller") {
      list.push(
        { key: "stateImage" },
        { key: "panelVisible", choices: ["inherit", "show", "hide"] },
      );
      if (range) list.push({ key: "loadPercent", choices: ["yes", "no"] });
    }
    if (sample) list.push({ key: "simulated" });
    return list;
  }
  list.push({ key: "fill", color: true }, { key: "stroke", color: true });
  if (row.fill || row.stroke) {
    list.push({
      key: "colorMode",
      choices: range ? ["solid", "gradient", "alternating"] : ["solid", "alternating"],
    });
    if (row.colorMode !== "solid") list.push({ key: "second", color: true });
    if (row.colorMode === "alternating") list.push({ key: "periodMs" });
  }
  list.push(
    { key: "strokeWidth" },
    { key: "opacity" },
    { key: "visible", choices: ["inherit", "show", "hide"] },
  );
  if (sample) list.push({ key: "simulated" });
  return list;
}

export function styleForm(
  rows: StyleFields[],
  labels: Labels,
  bound: boolean,
  solo?: StyleRule,
  material: string | boolean = false,
) {
  const type = typeof material === "string" ? material : material ? "chiller" : "";
  const device = supportsDeviceStates(type);
  const values: BindingValues = Object.create(null);
  const rules: StyleRule[] = [];
  const fields = rows.map((row) => {
    const key = motionFieldKey({ ...row, propertyId: row.propertyId.trim() });
    const sample = !Object.prototype.hasOwnProperty.call(values, key);
    if (sample) values[key] = scalar(row.simulated);
    const rule = decode(row, device);
    if (rule) rules.push(rule);
    return controls(row, sample, type).filter((item) => !row.device || item.key !== "propertyId");
  });
  const result = evaluateStyleRules(solo ? [solo] : rules, values);
  const reasons = rows.map((row) => {
    if (solo && solo.id !== row.id) return "—";
    const decisions = result.decisions.filter((d) => d.id === row.id);
    if (!decisions.length)
      return row.styleEnabled === "no"
        ? labels.disabled
        : result.missing.includes(row.id)
          ? labels.wrongType
          : labels.unmatched;
    return decisions
      .map((d) => {
        const winner = rules.find((r) => r.id === d.winner)!;
        const reason = d.reason === "priority" ? labels.priorityReason : labels[d.reason];
        return labels[d.property] + " · " + winner.name + " (" + winner.priority + ") · " + reason;
      })
      .join(" / ");
  });
  return {
    fields,
    stateTitle: device
      ? type === "chiller"
        ? labels.deviceStates
        : labels.signalStates
      : undefined,
    restoreStates: () => styleRows(deviceStates(type, labels)),
    source(index: number, binding: import("../types/schema").PipeDataFieldBinding | null) {
      return rows.map((row, i) =>
        i !== index
          ? row
          : {
              ...row,
              device: binding
                ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
                : undefined,
              propertyId: binding?.propertyId ?? "",
            },
      );
    },
    add(propertyId = "run", blank = false) {
      return [
        ...rows,
        {
          ...styleFields(),
          propertyId,
          ...(device && !blank ? { lamp: "#16a34a" } : {}),
          ...(blank ? { equals: "", fill: "" } : {}),
          name: labels.styles + " " + (rows.length + 1),
          simulated: rows.find((r) => r.propertyId.trim() === propertyId)?.simulated ?? "true",
        },
      ];
    },
    preview(nodeId: string, index?: number) {
      return {
        nodeId,
        styles: index === undefined ? rules : [{ ...rules[index]!, enabled: true }],
        styleValues: values,
        scope: index === undefined ? ("object" as const) : ("rule" as const),
        rate: 1 as const,
        paused: false,
      };
    },
    reasons,
    valid: rules.length === rows.length,
    saved: bound ? rules : rules.map((r) => (r.device ? r : { ...r, enabled: false })),
  };
}
