import { describe, expect, it } from "vitest";

import { isEditableTarget } from "../utils/dom";
import {
  fallbackRenderTypeForNodeType,
  requiresMaterialDefinition,
  shouldKeepRatioForRenderType,
} from "../utils/render";
import {
  isSingleLineTextType,
  isTextNodeType,
  normalizeTextForNodeType,
  SINGLE_LINE_TEXT_TYPE,
} from "../utils/nodeTypes";

describe("nodeTypes + render + dom", () => {
  it("文本节点类型判定与单行归一化保持一致", () => {
    expect(isTextNodeType("text_single")).toBe(true);
    expect(isTextNodeType("text_multi")).toBe(true);
    expect(isTextNodeType("rect")).toBe(false);

    expect(isSingleLineTextType(SINGLE_LINE_TEXT_TYPE)).toBe(true);
    expect(normalizeTextForNodeType("text_single", "A\nB\r\nC")).toBe("A B C");
    expect(normalizeTextForNodeType("text_multi", "A\nB")).toBe("A\nB");
  });

  it("内置 node type 的 fallback render type 不出现断层", () => {
    expect(fallbackRenderTypeForNodeType("rect")).toBe("rect");
    expect(fallbackRenderTypeForNodeType("circle")).toBe("circle");
    expect(fallbackRenderTypeForNodeType("polygon")).toBe("polygon");
    expect(fallbackRenderTypeForNodeType("text_single")).toBe("text");
    expect(fallbackRenderTypeForNodeType("text_multi")).toBe("text");
    expect(fallbackRenderTypeForNodeType("pipe_path")).toBe("pipe_path");
    expect(fallbackRenderTypeForNodeType("custom-device")).toBeNull();
  });

  it("材质依赖与纵横比策略符合既有语义", () => {
    expect(requiresMaterialDefinition("custom-device")).toBe(true);
    expect(requiresMaterialDefinition("rect")).toBe(false);

    expect(shouldKeepRatioForRenderType("image")).toBe(true);
    expect(shouldKeepRatioForRenderType("svg")).toBe(true);
    expect(shouldKeepRatioForRenderType("polygon")).toBe(true);
    expect(shouldKeepRatioForRenderType("rect")).toBe(false);
    expect(shouldKeepRatioForRenderType("text")).toBe(false);
    expect(shouldKeepRatioForRenderType(null)).toBe(false);
  });

  it("可编辑目标识别覆盖 input/textarea/select/contenteditable", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const div = document.createElement("div");
    Object.defineProperty(div, "isContentEditable", { value: true });

    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(select)).toBe(true);
    expect(isEditableTarget(div)).toBe(true);
    expect(isEditableTarget(document.createElement("span"))).toBeFalsy();
    expect(isEditableTarget(null)).toBe(false);
  });
});
