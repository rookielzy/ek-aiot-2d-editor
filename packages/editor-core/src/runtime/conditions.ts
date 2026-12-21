import { calculate, type Calculation } from "./calculation";
import type { DeepReadonly } from "../commands/types";
import type { MotionDevice } from "../types/schema";
import type { BindingRuntimeValue, FeedbackIssues } from "../types/runtime";
import type { DataParameterValue } from "../data-sources/types";

export const operators = {
  eq: ["等于", "Equals"],
  ne: ["不等于", "Does not equal"],
  gt: ["大于", "Greater than"],
  gte: ["大于等于", "At least"],
  lt: ["小于", "Less than"],
  lte: ["小于等于", "At most"],
  inside: ["区间内", "Inside"],
  outside: ["区间外", "Outside"],
  oneOf: ["属于", "One of"],
  noneOf: ["不属于", "None of"],
  contains: ["包含", "Contains"],
  excludes: ["不包含", "Excludes"],
  starts: ["开头是", "Starts with"],
  ends: ["结尾是", "Ends with"],
  available: ["可用", "Available"],
  unavailable: ["不可用", "Unavailable"],
  missing: ["缺值", "Missing"],
  bad: ["质量差", "Bad quality"],
  expired: ["已过期", "Expired"],
} as const;
type Operator = keyof typeof operators;
export type ConditionLeaf = {
  calculation?: Calculation;
  device: MotionDevice;
  propertyId: string;
  type: "number" | "string" | "boolean";
  op: Operator;
  values: DataParameterValue[];
  openLeft?: boolean;
  openRight?: boolean;
};
export type MotionCondition =
  | ConditionLeaf
  | { op: "all" | "any" | "not"; children: MotionCondition[] };
type Reading = { unit?: string; value?: BindingRuntimeValue; issue?: FeedbackIssues[string] };
export interface ConditionResult extends Reading {
  steps?: string[];
  error?: string;
  result: boolean | null;
  children?: ConditionResult[];
}
export function evaluateCondition(
  node: DeepReadonly<MotionCondition>,
  read: (leaf: DeepReadonly<ConditionLeaf>, index: number) => Reading,
): ConditionResult {
  if ("children" in node) {
    const children = node.children.map((child) => evaluateCondition(child, read));
    return {
      result: combine(
        node.op,
        children.map((x) => x.result),
      ),
      children,
    };
  }
  if (node.calculation) {
    const inputs = leaves(node);
    const q = calculate(node.calculation, (i) => {
      const r = read(inputs[i]!, i);
      return { unit: r.unit, value: !r.issue && typeof r.value === "number" ? r.value : undefined };
    });
    return { ...q, result: q.error ? null : compare(node, q) };
  }
  const reading = read(node, 0);
  return { ...reading, result: compare(node, reading) };
}
export function combine(op: "all" | "any" | "not", results: (boolean | null)[]) {
  const first = results[0];
  if (op === "not") return first == null ? null : !first;
  const decisive = op === "any";
  return results.includes(decisive) ? decisive : results.includes(null) ? null : !decisive;
}
function compare(node: DeepReadonly<ConditionLeaf>, { value, issue }: Reading) {
  const valid =
    !issue &&
    value != null &&
    typeof value === node.type &&
    (typeof value !== "number" || Number.isFinite(value));
  const { op, values } = node;
  if (op === "available") return valid;
  if (op === "unavailable") return !valid;
  if (op === "missing")
    return issue ? issue === "missingField" || issue === "missingDevice" : value == null;
  if (op === "bad" || op === "expired") return issue === op;
  if (!valid || value == null) return null;
  const a = values[0]!,
    b = values[1]!;
  switch (op) {
    case "eq":
      return value === a;
    case "ne":
      return value !== a;
    case "oneOf":
      return values.includes(value);
    case "noneOf":
      return !values.includes(value);
    case "gt":
      return value > a;
    case "gte":
      return value >= a;
    case "lt":
      return value < a;
    case "lte":
      return value <= a;
    case "contains":
      return String(value).includes(String(a));
    case "excludes":
      return !String(value).includes(String(a));
    case "starts":
      return String(value).startsWith(String(a));
    case "ends":
      return String(value).endsWith(String(a));
    case "inside":
    case "outside": {
      const inside =
        (node.openLeft ? value > a : value >= a) && (node.openRight ? value < b : value <= b);
      return op === "inside" ? inside : !inside;
    }
  }
}

export const MAX_DEPTH = 8,
  MAX_NODES = 64,
  MAX_OPERANDS = 128;
export function copyRotation(rule: DeepReadonly<import("../types/schema").RotationRule>) {
  const { conditions, trigger, ...rest } = rule;
  return conditions
    ? {
        ...rest,
        ...(trigger ? { trigger: { ...trigger } } : {}),
        conditions: copyCondition(conditions),
      }
    : rest;
}
export function copyCondition(
  node: DeepReadonly<MotionCondition>,
  remap = (device: MotionDevice) => ({ ...device }),
): MotionCondition {
  if ("children" in node)
    return { op: node.op, children: node.children.map((child) => copyCondition(child, remap)) };
  const { calculation, ...rest } = node;
  return {
    ...rest,
    device: remap(node.device),
    ...(calculation
      ? {
          calculation: {
            ...calculation,
            inputs: calculation.inputs.map((x) => ({ ...x, device: remap(x.device) })),
          },
        }
      : {}),
    values: [...node.values],
  };
}
export function leaves(node: DeepReadonly<MotionCondition>): DeepReadonly<ConditionLeaf>[] {
  if ("children" in node) return node.children.flatMap(leaves);
  if (!node.calculation) return [node];
  const { calculation, ...first } = node;
  return [
    first,
    ...calculation.inputs.map(({ device, propertyId }) => ({ ...first, device, propertyId })),
  ];
}
export function operatorList(type: ConditionLeaf["type"]): Operator[] {
  const result: Operator[] = ["eq", "ne"];
  if (type !== "boolean") result.push("oneOf", "noneOf");
  if (type === "number") result.push("gt", "gte", "lt", "lte", "inside", "outside");
  if (type === "string") result.push("contains", "excludes", "starts", "ends");
  return [...result, "available", "unavailable", "missing", "bad", "expired"];
}
export function operandKind(op: Operator) {
  if (op === "inside" || op === "outside") return "range";
  if (op === "oneOf" || op === "noneOf") return "list";
  return ["missing", "available", "unavailable", "expired", "bad"].includes(op) ? "none" : "single";
}
export function validOperands({ op, values, type, openLeft, openRight }: ConditionLeaf) {
  if (values.some((v) => typeof v !== type || (typeof v === "number" && !Number.isFinite(v))))
    return false;
  const kind = operandKind(op);
  if (kind === "range")
    return (
      values.length === 2 &&
      (values[0]! < values[1]! || (values[0] === values[1] && !openLeft && !openRight))
    );
  return (
    openLeft === undefined &&
    openRight === undefined &&
    (kind === "list"
      ? values.length > 0 && values.length <= MAX_OPERANDS
      : values.length === (kind === "none" ? 0 : 1))
  );
}
