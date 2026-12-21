import { motionFieldKey } from "../types/schema";
import { supportsDeviceStates, type StyleRule } from "../types/schema";
import type { BindingValues } from "../types/runtime";

export const styleProperties = ["fill", "stroke", "strokeWidth", "opacity", "visible"] as const;
export function hasStateOutput(rule: StyleRule) {
  return !!(
    rule.stateImage ||
    rule.lamp ||
    rule.signalIcon ||
    rule.signalText ||
    rule.loadPercent ||
    rule.panelVisible !== undefined
  );
}
export function chillerStates(
  labels: typeof import("./rotation").ROTATION_FEEDBACK_LABELS.zh,
): StyleRule[] {
  const base = { enabled: true, priority: 50, propertyId: "run" };
  return [
    {
      ...base,
      id: "running",
      name: labels.running,
      equals: true,
      lamp: "#16a34a",
      panelVisible: true,
      signalIcon: "▶",
    },
    {
      ...base,
      id: "stopped",
      name: labels.stopped,
      equals: false,
      lamp: "#64748b",
      panelVisible: false,
    },
    {
      ...base,
      id: "fault",
      name: labels.fault,
      propertyId: "fault",
      equals: true,
      lamp: "#dc2626",
      signalIcon: "⚠",
    },
    {
      ...base,
      id: "maintenance",
      name: labels.maintenance,
      propertyId: "maintenance",
      equals: true,
      lamp: "#d97706",
      signalIcon: "◆",
    },
    {
      ...base,
      id: "load",
      name: labels.load,
      propertyId: "load",
      min: 0,
      max: 100,
      loadPercent: true,
    },
  ];
}
export function deviceStates(
  type: string,
  labels: Parameters<typeof chillerStates>[0],
): StyleRule[] {
  function signal(
    id: string,
    name: string,
    propertyId: string,
    lamp: string,
    signalIcon: string,
    equals = true,
  ): StyleRule {
    return { id, name, propertyId, lamp, signalIcon, equals, enabled: true, priority: 50 };
  }
  if (!supportsDeviceStates(type)) return [];
  switch (type) {
    case "chiller":
      return chillerStates(labels);
    case "power_cabinet":
      return [
        signal("on", labels.powerOn, "power", "#16a34a", "●"),
        signal("off", labels.powerOff, "power", "#64748b", "○", false),
      ];
    case "group_control_cabinet":
      return [
        { ...signal("running", labels.running, "run", "#16a34a", "▶"), signalSlot: "running" },
        { ...signal("abnormal", labels.abnormal, "fault", "#dc2626", "⚠"), signalSlot: "abnormal" },
      ];
    case "plate_heat_exchanger":
      return [
        { ...signal("hot", labels.hotPath, "hot", "#ea580c", "→"), signalSlot: "hot" },
        { ...signal("cold", labels.coldPath, "cold", "#0284c7", "←"), signalSlot: "cold" },
      ];
  }
}
type Property = (typeof styleProperties)[number];
type Decision = {
  property:
    | Property
    | "stateImage"
    | "panelVisible"
    | "lamp"
    | "signalIcon"
    | "signalText"
    | "loadPercent";
  id: string;
  winner: string;
  reason: "won" | "order" | "priority";
};

function mix(from: string, to: string, t: number) {
  return (
    "#" +
    [1, 3, 5]
      .map((i) => {
        const a = parseInt(from.slice(i, i + 2), 16);
        const b = parseInt(to.slice(i, i + 2), 16);
        return Math.round(a + (b - a) * t)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

export function evaluateStyleRules(
  rules: readonly StyleRule[],
  values: Readonly<BindingValues>,
  elapsedMs = 0,
) {
  const missing: string[] = [];
  const active = rules.filter((rule) => {
    if (!rule.enabled) return false;
    const value = Object.prototype.hasOwnProperty.call(values, motionFieldKey(rule))
      ? values[motionFieldKey(rule)]
      : null;
    if (
      value == null ||
      typeof value !== typeof (rule.equals ?? rule.min) ||
      (typeof value === "number" && !Number.isFinite(value))
    ) {
      missing.push(rule.id);
      return false;
    }
    return rule.equals !== undefined
      ? value === rule.equals
      : typeof value === "number" && value >= rule.min! && value <= rule.max!;
  });
  const decisions: Decision[] = [];
  const style: Pick<StyleRule, Property> = {};
  const winners = new Set<StyleRule>();
  let moving = false;
  const signals = active
    .filter((r) => r.lamp || r.signalIcon || r.signalText || r.loadPercent)
    .map((rule) => {
      winners.add(rule);
      for (const property of ["lamp", "signalIcon", "signalText", "loadPercent"] as const)
        if (rule[property])
          decisions.push({ property, id: rule.id, winner: rule.id, reason: "won" });
      return {
        slot: rule.signalSlot,
        lamp: rule.lamp,
        icon: rule.signalIcon,
        text:
          (rule.signalText ?? rule.name) +
          (rule.loadPercent ? " " + values[motionFieldKey(rule)] + "%" : ""),
      };
    });
  let stateImage: string | undefined, panelVisible: boolean | undefined;
  for (const property of [...styleProperties, "stateImage", "panelVisible"] as const) {
    const candidates = active.filter((rule) => rule[property] !== undefined);
    if (!candidates.length) continue;
    const best = candidates.reduce((a, b) => (b.priority > a.priority ? b : a));
    winners.add(best);
    for (const rule of candidates)
      decisions.push({
        property,
        id: rule.id,
        winner: best.id,
        reason: rule === best ? "won" : rule.priority === best.priority ? "order" : "priority",
      });
    if (property === "stateImage") stateImage = best.stateImage;
    else if (property === "panelVisible") panelVisible = best.panelVisible;
    else if (property === "fill" || property === "stroke") {
      let color = best[property]!;
      if (best.gradientTo) {
        const value = Number(values[motionFieldKey(best)]);
        color = mix(color, best.gradientTo, (value - best.min!) / (best.max! - best.min!));
      } else if (best.alternateWith && best.periodMs) {
        moving = true;
        if (elapsedMs % best.periodMs >= best.periodMs / 2) color = best.alternateWith;
      }
      style[property] = color;
    } else if (property === "visible") style.visible = best.visible;
    else style[property] = best[property];
  }
  return {
    signals,
    stateImage,
    panelVisible,
    style,
    decisions,
    missing,
    moving,
    names: Array.from(winners, (rule) => rule.name),
  };
}
