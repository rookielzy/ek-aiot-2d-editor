import { describe, expect, it } from "vitest";

import {
  parseBindingValuesServerMessageV1,
  reduceBindingValuesByServerMessageV1,
} from "../runtime/protocolV1";

describe("protocolV1", () => {
  it("解析 snapshot 消息并归约当前值", () => {
    const result = parseBindingValuesServerMessageV1(
      JSON.stringify({
        v: 1,
        kind: "snapshot",
        ts: 1710000000000,
        values: { "device-1:temp": 26.5, "device-1:online": true },
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const reduced = reduceBindingValuesByServerMessageV1(
      { "device-1:old": 0 },
      result.value,
    );
    expect(reduced).toEqual({ "device-1:temp": 26.5, "device-1:online": true });
  });

  it("patch 消息与当前值合并，error 消息不修改当前值", () => {
    const patch = parseBindingValuesServerMessageV1(
      JSON.stringify({
        v: 1,
        kind: "patch",
        values: { "device-1:temp": 28.2 },
      }),
    );
    expect(patch.ok).toBe(true);
    if (!patch.ok) return;

    const afterPatch = reduceBindingValuesByServerMessageV1(
      { "device-1:temp": 25, "device-1:hum": 60 },
      patch.value,
    );
    expect(afterPatch).toEqual({ "device-1:temp": 28.2, "device-1:hum": 60 });

    const error = parseBindingValuesServerMessageV1(
      JSON.stringify({
        v: 1,
        kind: "error",
        message: "no permission",
        code: "403",
      }),
    );
    expect(error.ok).toBe(true);
    if (!error.ok) return;

    expect(reduceBindingValuesByServerMessageV1(afterPatch, error.value)).toEqual(afterPatch);
  });

  it("非法消息返回可诊断错误", () => {
    const invalidKind = parseBindingValuesServerMessageV1(
      JSON.stringify({
        v: 1,
        kind: "snapshotx",
        values: {},
      }),
    );
    expect(invalidKind.ok).toBe(false);
    if (invalidKind.ok) return;
    expect(invalidKind.error).toContain("Invalid value: kind");

    const invalidVersion = parseBindingValuesServerMessageV1(
      JSON.stringify({
        v: 2,
        kind: "snapshot",
        values: {},
      }),
    );
    expect(invalidVersion.ok).toBe(false);
    if (invalidVersion.ok) return;
    expect(invalidVersion.error).toContain("Invalid value: v");
  });
});
