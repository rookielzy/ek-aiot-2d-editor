import { describe, expect, it } from "vitest";

import { stringifyBindingValuesClientMessageV1 } from "../runtime/protocolV1Client";

describe("protocolV1Client", () => {
  it("合法 keys 可以序列化为 v1 client message", () => {
    const result = stringifyBindingValuesClientMessageV1({
      kind: "subscribe",
      keys: ["device-1:temp", "device-1:hum"],
      ts: 1710000000000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parsed = JSON.parse(result.value) as {
      v: number;
      kind: string;
      ts: number;
      keys: string[];
    };
    expect(parsed.v).toBe(1);
    expect(parsed.kind).toBe("subscribe");
    expect(parsed.keys).toEqual(["device-1:temp", "device-1:hum"]);
    expect(parsed.ts).toBe(1710000000000);
  });

  it("空 keys 与非法 key 格式会失败", () => {
    const empty = stringifyBindingValuesClientMessageV1({
      kind: "subscribe",
      keys: [],
    });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain("keys");

    const withSpace = stringifyBindingValuesClientMessageV1({
      kind: "subscribe",
      keys: [" device-1:temp "],
    });
    expect(withSpace.ok).toBe(false);
    if (!withSpace.ok) expect(withSpace.error).toContain("without surrounding whitespace");

    const multiSeparator = stringifyBindingValuesClientMessageV1({
      kind: "unsubscribe",
      keys: ["a:b:c"],
    });
    expect(multiSeparator.ok).toBe(false);
    if (!multiSeparator.ok) expect(multiSeparator.error).toContain('exactly one ":" separator');
  });

  it("ts 需为有限数值", () => {
    const result = stringifyBindingValuesClientMessageV1({
      kind: "subscribe",
      keys: ["device-1:temp"],
      ts: Number.NaN,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Invalid type: ts");
  });
});
