import { describe, expect, it } from "vitest";

import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import { createReplaceDocumentCommand } from "../../commands";
import { applyHeadlessDocument, exportHeadlessDocument } from "../document";
import { createHeadlessState } from "../state";

function buildInvalidTextNode(): NodeInstance {
  return {
    id: "text-invalid",
    type: "text_single",
    name: "温度",
    visual: {
      x: 10,
      y: 20,
      width: 240,
      height: 64,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: Number.NaN,
      visible: true,
      fill: "",
      stroke: "",
      strokeWidth: 999,
    },
    runtimeStyle: {
      visualRules: [
        {
          id: "rule-invalid-fill",
          propertyId: " temp ",
          target: "fill",
          mode: "boolean",
          cases: [
            { when: true, value: "#112233" },
            { when: false, value: "bad" },
          ],
        },
      ],
    },
    businessData: {
      deviceInfo: {
        isBound: true,
        deviceId: "   ",
        deviceName: "  ",
      },
      dataBindings: [
        {
          id: "binding-fixed",
          propertyId: " temp ",
          propertyName: " Temp ",
          relativeVisual: {
            x: 0,
            y: -20,
            fontSize: 2,
            fill: "bad-color",
            fontFamily: "",
            align: "unknown" as "left",
            visible: true,
          },
          format: {
            unit: " C ",
            precision: 99,
            prefix: "",
            suffix: " suffix ",
          },
        },
      ],
    },
  };
}

describe("headless document normalize", () => {
  it("apply 时按既有规则归一化 visual/business/runtime 字段", () => {
    const invalidDocument: EditorDocument = {
      schemaVersion: EditorSchemaVersion,
      canvas: {
        sizeMode: "fit",
        fixedSize: { width: 1920, height: 1080 },
        backgroundColor: "#ffffff",
        grid: {
          enabled: true,
          size: 24,
          color: "#e2e8f0",
          opacity: 1,
          strokeWidth: 1,
        },
      },
      nodes: [buildInvalidTextNode()],
    };

    expect(() => createReplaceDocumentCommand(invalidDocument)).toThrow(TypeError);

    const state = createHeadlessState();
    applyHeadlessDocument(state, invalidDocument);

    const node = state.nodes[0];
    expect(node).toBeDefined();
    if (!node) return;

    expect(node.visual.opacity).toBe(1);
    expect(node.visual.fill).toBe("#0f172a");
    expect(node.visual.stroke).toBe("#000000");
    expect(node.visual.strokeWidth).toBe(16);

    expect(node.businessData.deviceInfo).toEqual({ isBound: false });
    expect(node.businessData.dataBindings).toHaveLength(1);
    const binding = node.businessData.dataBindings[0];
    expect(binding?.id).toBe("binding-fixed");
    expect(binding?.propertyId).toBe("temp");
    expect(binding?.propertyName).toBe("Temp");
    expect(binding?.relativeVisual.fontSize).toBe(8);
    expect(binding?.relativeVisual.fill).toBe("#0f172a");
    expect(binding?.relativeVisual.fontFamily).toBe("Arial");
    expect(binding?.relativeVisual.align).toBe("left");
    expect(binding?.format.precision).toBe(6);
    expect(binding?.format.unit).toBe("C");
    expect(binding?.format.prefix).toBeUndefined();
    expect(binding?.format.suffix).toBe("suffix");

    const rule = node.runtimeStyle?.visualRules?.[0];
    expect(rule).toBeDefined();
    expect(rule?.propertyId).toBe("temp");
    if (!rule || rule.mode !== "boolean") return;
    expect(rule.cases).toEqual([{ when: true, value: "#112233" }]);
  });

  it("导出结果可序列化且不含非有限数值", () => {
    const invalidDocument: EditorDocument = {
      schemaVersion: EditorSchemaVersion,
      canvas: {
        sizeMode: "fit",
        fixedSize: { width: 1920, height: 1080 },
        backgroundColor: "#ffffff",
        grid: {
          enabled: true,
          size: 24,
          color: "#e2e8f0",
          opacity: 1,
          strokeWidth: 1,
        },
      },
      nodes: [
        {
          ...buildInvalidTextNode(),
          visual: {
            ...buildInvalidTextNode().visual,
            opacity: -4,
          },
        },
      ],
    };

    const state = createHeadlessState();
    applyHeadlessDocument(state, invalidDocument);

    const doc = exportHeadlessDocument(state);
    const json = JSON.stringify(doc);
    expect(() => JSON.parse(json)).not.toThrow();
    expect(json.includes("NaN")).toBe(false);
  });
});
