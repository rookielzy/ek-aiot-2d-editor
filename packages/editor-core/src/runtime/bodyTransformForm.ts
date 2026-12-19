import type { BodyTransform } from "../types/schema";

export function transformFields(rule?: BodyTransform) {
  const move = rule?.kind === "move" ? rule : undefined;
  const scale = rule?.kind === "scale" ? rule : undefined;
  const opacity = rule?.kind === "opacity" ? rule : undefined;
  return {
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
  add("kind", "breathe", "scale", "move", "opacity");
  add("target", "body", "whole");
  add("periodMs");
  if (kind !== "breathe") add("alternate", "yes", "no");
  const common = {
    target,
    enabled,
    periodMs: Number(values.periodMs),
    alternate: kind === "breathe" || values.alternate === "yes",
  };
  let rule: BodyTransform;
  let valid = common.periodMs >= 1;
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
    valid = valid && rule.x >= 0 && rule.y >= 0;
  } else if (kind === "opacity") {
    add("min");
    add("max");
    rule = { ...common, kind, min: Number(values.min), max: Number(values.max) };
    valid = valid && rule.min >= 0 && rule.min <= rule.max && rule.max <= 1;
  } else rule = { ...common, kind };
  valid =
    valid &&
    controls.every(
      ({ key, choices }) =>
        choices || (values[key].trim() && Math.abs(Number(values[key])) <= Number.MAX_SAFE_INTEGER),
    );
  return { controls, rule: valid ? rule : null };
}
