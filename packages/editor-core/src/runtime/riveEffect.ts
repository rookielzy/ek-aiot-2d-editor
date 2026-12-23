import { registerMotionEffect, type EffectField, type MotionEffect } from "./customEffect";

export type RiveEffect = Pick<MotionEffect, "id" | "version" | "label" | "targets"> & {
  fields: readonly (EffectField & { input: string; equals?: number })[];
  create: (target: Parameters<MotionEffect["create"]>[0]) => {
    canvas: HTMLCanvasElement;
    inputs: Readonly<Record<string, { value: number } | { value: boolean }>>;
    advanceAndDraw: (deltaSeconds: number) => void;
    dispose: () => void;
  };
};

/** One trusted, preloaded Rive state machine per node. The stage owns its clock. */
export function registerRiveEffect({ fields, create, ...identity }: RiveEffect) {
  const mappings = fields.map(({ key, input, equals }) => ({ key, input, equals }));
  if (
    new Set(mappings.map((m) => m.input)).size !== fields.length ||
    fields.some(
      (f) =>
        !f.input.trim() ||
        (f.equals !== undefined &&
          (!Number.isFinite(f.equals) || f.equals < f.min || f.equals > f.max)),
    )
  )
    throw Error("Invalid Rive input mapping");
  return registerMotionEffect({
    ...identity,
    fields,
    staticFrame: () => null,
    create(target) {
      const machine = create(target);
      let previous: number | undefined;
      return {
        frame(seconds, params) {
          for (const { key, input, equals } of mappings) {
            const slot = machine.inputs[input];
            const value = equals === undefined ? params[key]! : params[key] === equals;
            if (
              !Object.prototype.hasOwnProperty.call(machine.inputs, input) ||
              !slot ||
              typeof slot.value !== typeof value
            )
              throw Error("Missing or incompatible Rive input");
            if (slot.value !== value) slot.value = value;
          }
          machine.advanceAndDraw(seconds - (previous ?? seconds));
          previous = seconds;
          return { canvas: machine.canvas };
        },
        dispose: () => machine.dispose(),
      };
    },
  });
}
