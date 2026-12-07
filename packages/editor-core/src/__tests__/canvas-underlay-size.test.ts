import { describe, expect, it } from "vitest";

import { resolveUnderlayWorldSize } from "../index";

describe("resolveUnderlayWorldSize", () => {
  it.each([
    ["A4 portrait", { width: 595.28, height: 841.89 }, { width: 794, height: 1123 }],
    ["A3 landscape", { width: 1190.55, height: 841.89 }, { width: 1587, height: 1123 }],
    ["A0 landscape", { width: 3370.39, height: 2383.94 }, { width: 4494, height: 3179 }],
    ["exactly at the limit", { width: 12288, height: 6144 }, { width: 16384, height: 8192 }],
  ])("converts %s points to world pixels at 96/72", (_label, pageSize, expected) => {
    expect(resolveUnderlayWorldSize(pageSize)).toEqual(expected);
  });

  it.each([
    ["2:1 landscape", { width: 24000, height: 12000 }, { width: 16384, height: 8192 }],
    ["13:1 landscape", { width: 13000, height: 1000 }, { width: 16384, height: 1260 }],
    ["1:13 portrait", { width: 1000, height: 13000 }, { width: 1260, height: 16384 }],
    ["needle keeps at least 1px", { width: 100000, height: 1 }, { width: 16384, height: 1 }],
  ])("shrinks an oversized %s page proportionally to 16384", (_label, pageSize, expected) => {
    const size = resolveUnderlayWorldSize(pageSize);

    expect(size).toEqual(expected);
  });

  it.each([
    { width: 13000, height: 1000 },
    { width: 30001, height: 17777 },
    { width: 2383.94, height: 3370.39 },
  ])("keeps the aspect ratio within rounding error for %o", (pageSize) => {
    const { width, height } = resolveUnderlayWorldSize(pageSize);
    const exactHeightForWidth = (width * pageSize.height) / pageSize.width;
    const exactWidthForHeight = (height * pageSize.width) / pageSize.height;

    expect(Math.max(width, height)).toBeLessThanOrEqual(16384);
    expect(
      Math.min(Math.abs(height - exactHeightForWidth), Math.abs(width - exactWidthForHeight)),
    ).toBeLessThanOrEqual(0.5);
  });

  it.each([
    ["zero width", { width: 0, height: 100 }, "pageSize.width"],
    ["negative width", { width: -10, height: 100 }, "pageSize.width"],
    ["NaN width", { width: Number.NaN, height: 100 }, "pageSize.width"],
    ["infinite height", { width: 100, height: Number.POSITIVE_INFINITY }, "pageSize.height"],
    ["zero height", { width: 100, height: 0 }, "pageSize.height"],
  ])("rejects invalid %s with a path-aware TypeError", (_label, pageSize, path) => {
    expect(() => resolveUnderlayWorldSize(pageSize)).toThrow(TypeError);
    expect(() => resolveUnderlayWorldSize(pageSize)).toThrow(path);
  });
});
