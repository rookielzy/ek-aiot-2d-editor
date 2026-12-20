import type { DeepReadonly } from "../commands/types";
import { transformEffects } from "./bodyTransform";
import { transformModes, transformBounds, type BodyTransform } from "../types/schema";

export function transformFields(rule?: DeepReadonly<BodyTransform>) {
  const move = rule?.kind === "move" ? rule : undefined;
  const scale = rule?.kind === "scale" ? rule : undefined;
  const opacity = rule?.kind === "opacity" ? rule : undefined;
  return {
    composition: rule?.composition ?? transformModes(rule?.kind ?? "breathe", move?.space)[0],
    priority: String(rule?.priority ?? 0),
    degrees: String(rule?.kind === "turn" ? rule.degrees : 90),
    kind: rule?.kind ?? "breathe",
    target: rule?.target ?? "body",
    periodMs: String(rule?.periodMs ?? 2000),
    alternate: rule?.alternate === false ? "no" : "yes",
    space: move?.space ?? "relative",
    fromX: String(move?.fromX ?? 0),
    fromY: String(move?.fromY ?? 0),
    toX: String(move?.toX ?? 100),
    toY: String(move?.toY ?? 0),
    linked: scale?.uniform === false ? "no" : "yes",
    x: String(scale?.x ?? 1.2),
    y: String(scale?.y ?? 1.2),
    pivotX: String(scale?.pivotX ?? 50),
    pivotY: String(scale?.pivotY ?? 50),
    min: String(opacity?.min ?? 0.3),
    max: String(opacity?.max ?? 1),
  };
}
type Values = ReturnType<typeof transformFields>;
export function transformChanged(
  saved: DeepReadonly<BodyTransform> | undefined,
  values: Values,
  enabled: boolean,
) {
  return (
    enabled !== (saved?.enabled ?? true) ||
    JSON.stringify(values) !== JSON.stringify(transformFields(saved))
  );
}
type Labels = typeof import("./rotation").ROTATION_FEEDBACK_LABELS.zh;
export function transformForm(values: Values, labels: Labels, enabled = true) {
  const controls: {
    key: keyof Values;
    name: string;
    label: string;
    choices?: { key: string; label: string }[];
  }[] = [];
  function add(key: keyof Values, ...options: (keyof Labels)[]) {
    controls.push({
      key,
      name: "transform" + key[0]!.toUpperCase() + key.slice(1),
      label: labels[key],
      choices: options.length ? options.map((key) => ({ key, label: labels[key] })) : undefined,
    });
  }
  const { kind, target, space } = values;
  add("kind", "breathe", "scale", "move", "opacity", "turn");
  add("target", "body", "whole");
  add("periodMs");
  if (kind !== "breathe") add("alternate", "yes", "no");
  const modes = transformModes(kind, space);
  const composition = modes.find((mode) => mode === values.composition) ?? modes[0];
  add("composition", ...modes);
  if (composition === "replace") add("priority");
  const common = {
    composition,
    ...(composition === "replace" ? { priority: Number(values.priority) } : {}),
    target,
    enabled,
    periodMs: Number(values.periodMs),
    alternate: kind === "breathe" || values.alternate === "yes",
  };
  let rule: BodyTransform;
  if (kind === "move") {
    add("space", "relative", "absolute");
    add("fromX");
    add("fromY");
    add("toX");
    add("toY");
    rule = {
      ...common,
      kind,
      space,
      fromX: Number(values.fromX),
      fromY: Number(values.fromY),
      toX: Number(values.toX),
      toY: Number(values.toY),
    };
  } else if (kind === "scale") {
    add("linked", "yes", "no");
    add("x");
    const uniform = values.linked === "yes";
    if (!uniform) add("y");
    add("pivotX");
    add("pivotY");
    rule = {
      ...common,
      kind,
      uniform,
      x: Number(values.x),
      y: Number(uniform ? values.x : values.y),
      pivotX: Number(values.pivotX),
      pivotY: Number(values.pivotY),
    };
  } else if (kind === "opacity") {
    add("min");
    add("max");
    rule = { ...common, kind, min: Number(values.min), max: Number(values.max) };
  } else if (kind === "turn") {
    add("degrees");
    rule = { ...common, kind, degrees: Number(values.degrees) };
  } else rule = { ...common, kind };
  const valid = controls.every(({ key, choices }) => {
    if (choices) return true;
    const value = Number(values[key]);
    const [min, max] = transformBounds(key, Number(values.min));
    return values[key].trim() && value >= min && value <= max;
  });
  return { controls, composition, rule: valid ? rule : null };
}

export function updateTransform(
  transform: DeepReadonly<BodyTransform> | undefined,
  index: number,
  rule: BodyTransform | null,
): BodyTransform | null {
  const effects = transformEffects(transform);
  if (rule) effects[index] = rule;
  else effects.splice(index, 1);
  const [first, ...additional] = effects;
  return first ? (additional.length ? { ...first, additional } : first) : null;
}
