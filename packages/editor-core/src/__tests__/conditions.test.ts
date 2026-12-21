import { expect, it } from "vitest";
import { evaluateCondition, type MotionCondition } from "../index";
const leaf = (deviceId: string, value: number | boolean): MotionCondition => ({
  op: typeof value === "number" ? "gt" : "eq",
  device: { connectionId: "a", deviceId },
  propertyId: "v",
  type: typeof value === "number" ? "number" : "boolean",
  values: [value],
});
it("requires running, either limit exceeded and known non-maintenance", () => {
  const tree: MotionCondition = {
    op: "all",
    children: [
      leaf("run", true),
      { op: "any", children: [leaf("temperature", 80), leaf("pressure", 5)] },
      { op: "not", children: [leaf("service", true)] },
    ],
  };
  const check = (values: Record<string, number | boolean | string>) =>
    evaluateCondition(tree, (x) => ({ value: values[x.device.deviceId] })).result;
  expect(check({ run: true, pressure: 6, service: false })).toBe(true);
  expect(check({ run: true, pressure: 6 })).toBe(null);
  expect(check({ run: false })).toBe(false);
  expect(check({ run: true, temperature: "90", pressure: 5, service: false })).toBe(null);
});
it("keeps bounds, membership, text and explicit quality tests typed", () => {
  const base = { device: { connectionId: "a", deviceId: "pump" }, propertyId: "value" };
  const range = { ...base, type: "number", op: "inside", values: [0, 10], openLeft: true } as const;
  expect(evaluateCondition({ ...range, values: [0, 10] }, () => ({ value: 0 })).result).toBe(false);
  expect(evaluateCondition({ ...range, values: [0, 10] }, () => ({ value: 10 })).result).toBe(true);
  expect(
    evaluateCondition({ ...range, op: "outside", values: [0, 10] }, () => ({ value: 0 })).result,
  ).toBe(true);
  for (const op of ["starts", "ends", "contains", "excludes", "oneOf", "noneOf"] as const) {
    const values =
      op === "starts" ? ["A"] : op === "oneOf" || op === "noneOf" ? ["42", "A42"] : ["42"];
    expect(
      evaluateCondition({ ...base, type: "string", op, values }, () => ({ value: "A42" })).result,
    ).toBe(!["noneOf", "excludes"].includes(op));
  }
  for (const op of ["expired", "unavailable", "eq"] as const)
    expect(
      evaluateCondition({ ...base, type: "number", op, values: op === "eq" ? [42] : [] }, () => ({
        value: 42,
        issue: "expired",
      })).result,
    ).toBe(op === "eq" ? null : true);
});

const power = {
  device: { connectionId: "a", deviceId: "pump" },
  propertyId: "actual",
  type: "number",
  op: "gt",
  values: [0.5],
  calculation: {
    expression: "A/B",
    unit: "kW",
    inputs: [{ device: { connectionId: "b", deviceId: "pump" }, propertyId: "rated", unit: "kW" }],
  },
} as const;
it("compares load fraction and reports intermediate values", () => {
  const run = (expression: string) =>
    evaluateCondition({ ...power, calculation: { ...power.calculation, expression } }, (x) => ({
      value: x.propertyId === "actual" ? 60 : 80,
    }));
  expect(run("A/B")).toMatchObject({ result: true, value: 0.75, unit: "" });
  expect(run("round(clamp(max(abs(A-B),min(A,B))/B*100+1,0,100))")).toMatchObject({
    value: 76,
    steps: expect.arrayContaining(["A = 60 kW", "B = 80 kW"]),
  });
  expect(run("ratio(A,B)")).toMatchObject({ value: 0.75 });
});

it("locates failed operations and preserves unknown under negation", () => {
  for (const [expression, rated, unit, reason] of [
    ["A/B", 0, "kW", "除零"],
    ["A/B", 80, "bar", "单位"],
    ["A/B", Infinity, "kW", "有限"],
    ["A/B", undefined, "kW", "缺失"],
    ["A/Z", 80, "kW", "未知"],
    ["A/B" + "+1".repeat(70), 80, "kW", "复杂"],
    ["A/B*1e308*10", 80, "kW", "有限"],
  ] as const) {
    const calculation = {
      expression,
      unit: "kW",
      inputs: [{ ...power.calculation.inputs[0], unit }],
    };
    const r = evaluateCondition({ op: "not", children: [{ ...power, calculation }] }, (x) => ({
      value: x.propertyId === "actual" ? 60 : rated,
    }));
    expect(r.result).toBeNull();
    expect(r.children?.[0]?.error).toContain(reason);
  }
});

it("rejects mixing ratios with power and detects changed field units", () => {
  for (const expression of ["A/B+A", "A-A/B", "min(A/B,A)", "max(A,A/B)", "clamp(A/B,0,A)"]) {
    const result = evaluateCondition(
      { ...power, calculation: { ...power.calculation, expression } },
      () => ({ value: 80 }),
    );
    expect(result.result).toBeNull();
    expect(result.error).toContain("单位");
  }
  const drift = evaluateCondition(power, (x) => ({
    value: 80,
    unit: x.propertyId === "rated" ? "W" : "kW",
  }));
  expect(drift.result).toBeNull();
  expect(drift.error).toContain("[B]");
});
