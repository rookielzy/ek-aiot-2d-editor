import type { StyleRule } from "../types/schema";
import type { BindingValues } from "../types/runtime";

export const styleProperties = ["fill", "stroke", "strokeWidth", "opacity", "visible"] as const;
type Property = (typeof styleProperties)[number];
type Decision = {
  property: Property;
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
    const value = Object.prototype.hasOwnProperty.call(values, rule.propertyId)
      ? values[rule.propertyId]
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
  for (const property of styleProperties) {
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
    if (property === "fill" || property === "stroke") {
      let color = best[property]!;
      if (best.gradientTo) {
        const value = Number(values[best.propertyId]);
        color = mix(color, best.gradientTo, (value - best.min!) / (best.max! - best.min!));
      } else if (best.alternateWith && best.periodMs) {
        moving = true;
        if (elapsedMs % best.periodMs >= best.periodMs / 2) color = best.alternateWith;
      }
      style[property] = color;
    } else if (property === "visible") style.visible = best.visible;
    else style[property] = best[property];
  }
  return { style, decisions, missing, moving, names: Array.from(winners, (rule) => rule.name) };
}
