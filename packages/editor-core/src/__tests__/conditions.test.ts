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
