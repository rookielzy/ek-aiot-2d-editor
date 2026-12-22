import type { DeepReadonly } from "../commands/types";
import type { MotionDevice } from "../types/schema";

export const symbols = "ABCDEFGH";
export type CalculationFailure = "unit" | "calculation";
export type Calculation = {
  expression: string;
  unit: string;
  inputs: { device: MotionDevice; propertyId: string; unit: string }[];
};
// Only literal constants can adopt a unit. "" is an explicitly dimensionless reading or ratio.
type Quantity = { value?: number; unit?: string };
const precedence = new Map([
  ["+", 1],
  ["-", 1],
  ["*", 2],
  ["/", 2],
]);
const functions = new Map<string, [number, (...args: number[]) => number]>([
  ["min", [2, Math.min]],
  ["max", [2, Math.max]],
  ["abs", [1, Math.abs]],
  ["round", [1, Math.round]],
  ["floor", [1, Math.floor]],
  ["ceil", [1, Math.ceil]],
  ["clamp", [3, (x, l, h) => Math.min(Math.max(x, l), h)]],
  ["ratio", [2, (a, b) => a / b]],
]);

export const calculationHint = ["A/B,", ...precedence.keys(), "( )", ...functions.keys()].join(" ");

// Without a reader, check syntax and dimensions while leaving field values symbolic.
export function calculate(
  c: DeepReadonly<Calculation>,
  read?: (index: number) => Quantity,
): Quantity & { steps: string[]; error?: string; failure?: CalculationFailure } {
  const steps: string[] = [];
  let failure: CalculationFailure = "calculation";
  function unitError(reason: string, pos: number): never {
    failure = "unit";
    fail(reason, pos);
  }
  let at = 0;
  function fail(reason: string, pos = at): never {
    throw new Error(pos + 1 + " [" + (c.expression[pos] ?? "end") + "] " + reason);
  }
  const units = [c.unit, ...c.inputs.map((x) => x.unit)];
  const used = new Set<number>();
  function record(start: number, q: Quantity) {
    if (q.value !== undefined) {
      if (!Number.isFinite(q.value)) fail("non-finite / 非有限数", start);
      steps.push(
        c.expression.slice(start, at).trim() + " = " + q.value + (q.unit ? " " + q.unit : ""),
      );
    }
    return q;
  }
  function token() {
    while (/\s/.test(c.expression.charAt(at))) at++;
    return c.expression.charAt(at);
  }
  function take(s: string) {
    if (token() !== s) fail("expected " + s);
    at++;
  }
  function compatible(a: string | undefined, b: string | undefined, pos: number) {
    if (a !== undefined && b !== undefined && a !== b)
      unitError("incompatible units / 单位不兼容 " + a + " ≠ " + b, pos);
    return a ?? b;
  }
  function divide(a: Quantity, b: Quantity, pos: number) {
    if (b.value === 0) fail("division by zero / 除零", pos);
    if (b.unit && a.unit !== b.unit) unitError("incompatible units / 单位不兼容", pos);
    return b.unit ? "" : (a.unit ?? b.unit);
  }
  let count = 0;
  function parse(min = 0, depth = 0): Quantity {
    const ch = token(),
      start = at;
    if (++count > 64 || depth > 16) fail("too complex / 表达式过复杂");
    let left: Quantity;
    if (ch === "(") {
      at++;
      left = parse(0, depth + 1);
      take(")");
    } else if (ch === "-" || ch === "+") {
      at++;
      const q = parse(3, depth + 1);
      left = record(start, {
        unit: q.unit,
        value: q.value === undefined ? undefined : ch === "-" ? -q.value : q.value,
      });
    } else if (/[A-Z]/.test(ch)) {
      const i = symbols.indexOf(ch),
        unit = units[i];
      if (unit === undefined) fail("unknown field / 未知字段");
      used.add(i);
      at++;
      const reading = read?.(i);
      const value = reading?.value;
      if (reading?.unit !== undefined && reading.unit !== unit)
        unitError("unit changed / 单位变化 " + unit + " → " + reading.unit, start);
      if (read && value === undefined) fail("missing or invalid field / 字段缺失或无效", start);
      left = record(start, { value, unit });
    } else if (/[a-z]/.test(ch)) {
      const name = /^[a-z]+/.exec(c.expression.slice(at))![0];
      const fn = functions.get(name);
      if (!fn) fail("unknown function / 未知函数");
      at += name.length;
      take("(");
      const args: Quantity[] = [],
        positions: number[] = [];
      for (let i = 0; i < fn[0]; i++) {
        if (i) take(",");
        token();
        positions.push(at);
        args.push(parse(0, depth + 1));
      }
      take(")");
      const [a, lower, upper] = args;
      const unit =
        name === "ratio"
          ? divide(a!, lower!, positions[1]!)
          : args.reduce<string | undefined>(
              (u, q, i) => compatible(u, q.unit, positions[i]!),
              undefined,
            );
      if (
        name === "clamp" &&
        lower?.value !== undefined &&
        upper?.value !== undefined &&
        lower.value > upper.value
      )
        fail("invalid bounds / 限幅范围错误", positions[2]);
      left = record(start, {
        unit,
        value: args.every((q) => q.value !== undefined)
          ? fn[1](...args.map((q) => q.value!))
          : undefined,
      });
    } else {
      const n = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(c.expression.slice(at));
      if (!n) fail("expected number or field / 需要数字或字段");
      at += n[0].length;
      left = record(start, { value: Number(n[0]) });
    }
    while (true) {
      const op = token(),
        rank = precedence.get(op);
      if (!rank || rank < min) return left;
      at++;
      token();
      const pos = at;
      const right = parse(rank + 1, depth + 1);
      if (op === "*" && left.unit && right.unit)
        unitError("compound units unsupported / 不支持复合单位", pos);
      const unit =
        op === "/"
          ? divide(left, right, pos)
          : op === "*"
            ? left.unit || right.unit || (left.unit ?? right.unit)
            : compatible(left.unit, right.unit, pos);
      const a = left.value,
        b = right.value;
      const value =
        a === undefined || b === undefined
          ? undefined
          : op === "+"
            ? a + b
            : op === "-"
              ? a - b
              : op === "*"
                ? a * b
                : a / b;
      left = record(start, { unit, value });
    }
  }
  try {
    if (c.expression.length > 512 || units.length > symbols.length)
      fail("too complex / 表达式过复杂");
    const q = parse();
    if (token()) fail("unexpected token / 非法字符");
    for (let i = 0; i < units.length; i++)
      if (!used.has(i)) fail("unused field / 未使用字段 " + symbols[i]);
    return { ...q, steps };
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    return { steps, unit: "", error: e.message, failure };
  }
}
