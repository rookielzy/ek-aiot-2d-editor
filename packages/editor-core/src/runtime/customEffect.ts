export type CustomEffect = {
  id: string;
  version: string;
  params: Record<string, number | { propertyId: string }>;
};
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function identifier(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(value);
}
export function validCustomEffect(value: unknown): value is CustomEffect {
  return (
    record(value) &&
    Object.keys(value).length === 3 &&
    identifier(value.id) &&
    identifier(value.version) &&
    record(value.params) &&
    Object.entries(value.params).every(
      ([key, v]) =>
        identifier(key) &&
        (Number.isFinite(v) ||
          (record(v) &&
            Object.keys(v).length === 1 &&
            typeof v.propertyId === "string" &&
            !!v.propertyId.trim() &&
            !v.propertyId.includes("\0"))),
    )
  );
}
export function copyCustom(rule: CustomEffect): CustomEffect {
  return {
    ...rule,
    params: Object.fromEntries(
      Object.entries(rule.params).map(([key, v]) => [key, typeof v === "number" ? v : { ...v }]),
    ),
  };
}

export type EffectField = {
  key: string;
  label: string;
  min: number;
  max: number;
  initial: number;
  bindable?: boolean;
};
type Values = Readonly<Record<string, number>>;
type Frame =
  | null
  | { canvas: HTMLCanvasElement }
  | string
  | { text: string; x?: number; y?: number; opacity?: number; rotation?: number };
export interface MotionEffect {
  id: string;
  version: string;
  label: string;
  targets: readonly string[];
  fields: readonly EffectField[];
  create: (target: Readonly<{ id: string; type: string; width: number; height: number }>) => {
    frame: (seconds: number, params: Values) => Frame;
    dispose: () => void;
  };
  staticFrame: (params: Values) => Frame;
}
let effects: readonly MotionEffect[] = [];
const listeners = new Set<() => void>();
export function observeMotionEffects(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function motionEffects() {
  return effects;
}
function publish(next: MotionEffect[]) {
  effects = Object.freeze(next);
  for (const fn of [...listeners]) fn();
}
export function effectKey(effect: Pick<MotionEffect, "id" | "version">) {
  return effect.id + "@" + effect.version;
}
export function registerMotionEffect(def: MotionEffect) {
  if (
    !identifier(def.id) ||
    !identifier(def.version) ||
    !def.label.trim() ||
    !def.targets.length ||
    !def.targets.every((t) => t.trim()) ||
    typeof def.create !== "function" ||
    typeof def.staticFrame !== "function" ||
    new Set(def.fields.map((f) => f.key)).size !== def.fields.length ||
    def.fields.some(
      (f) =>
        !identifier(f.key) ||
        !f.label.trim() ||
        ![f.min, f.initial, f.max].every(Number.isFinite) ||
        f.initial < f.min ||
        f.initial > f.max ||
        (f.bindable !== undefined && typeof f.bindable !== "boolean"),
    )
  )
    throw Error("Invalid motion effect");
  const entry = Object.freeze({
    ...def,
    targets: Object.freeze([...def.targets]),
    fields: Object.freeze(def.fields.map((f) => Object.freeze({ ...f }))),
  });
  publish([...effects.filter((e) => effectKey(e) !== effectKey(entry)), entry]);
  return () => {
    if (effects.includes(entry)) publish(effects.filter((e) => e !== entry));
  };
}
export function resolveEffect(
  rule: CustomEffect,
  type: string,
  read: (key: string) => number | undefined,
) {
  const effect = effects.find((e) => effectKey(e) === effectKey(rule));
  if (!effect) return "missingEffect";
  if (!effect.targets.includes(type)) return "wrongTarget";
  if (Object.keys(rule.params).length !== effect.fields.length) return "invalidEffect";
  const values: Record<string, number> = {};
  for (const f of effect.fields) {
    if (!Object.prototype.hasOwnProperty.call(rule.params, f.key)) return "invalidEffect";
    const param = rule.params[f.key];
    if (param === undefined || (typeof param !== "number" && !f.bindable)) return "invalidEffect";
    const value = typeof param === "number" ? param : read(param.propertyId);
    if (value === undefined) return "waitingEffect";
    if (!Number.isFinite(value) || value < f.min || value > f.max) return "invalidEffect";
    values[f.key] = value;
  }
  return { effect, values };
}
