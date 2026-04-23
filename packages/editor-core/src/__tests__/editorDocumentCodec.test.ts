import { describe, expect, it } from "vitest";

import { parseEditorDocumentJson } from "../utils/editorDocumentCodec";
import { EditorSchemaVersion } from "../types/schema";

function buildValidDocument(): Record<string, unknown> {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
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
        id: "node-1",
        type: "text_single",
        name: "温度文本",
        visual: {
          x: 120,
          y: 80,
          width: 240,
          height: 64,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#0f172a",
          stroke: "#1e293b",
          strokeWidth: 1,
        },
        runtimeStyle: {
          visualRules: [
            {
              id: "rule-1",
              propertyId: "temp",
              target: "fill",
              mode: "threshold",
              cases: [{ when: { min: 25 }, value: "#ef4444" }],
            },
          ],
        },
        businessData: {
          deviceInfo: {
            isBound: true,
            deviceId: "device-1",
            deviceName: "温湿度传感器",
          },
          dataBindings: [
            {
              id: "binding-1",
              propertyId: "temp",
              propertyName: "温度",
              relativeVisual: {
                x: 4,
                y: 6,
                fontSize: 14,
                fill: "#111111",
                fontFamily: "Noto Sans",
                align: "left",
                visible: true,
              },
              format: {
                unit: "℃",
                precision: 1,
                prefix: "",
                suffix: "",
              },
            },
          ],
        },
      },
    ],
  };
}

describe("parseEditorDocumentJson", () => {
  it("能解析合法文档并保留关键字段", () => {
    const input = JSON.stringify(buildValidDocument());
    const result = parseEditorDocumentJson(input);
    expect(result.ok).toBe(true);

    if (!result.ok) return;

    expect(result.value.schemaVersion).toBe(EditorSchemaVersion);
    expect(result.value.canvas.fixedSize).toEqual({ width: 1280, height: 720 });
    expect(result.value.nodes).toHaveLength(1);

    const node = result.value.nodes[0];
    expect(node?.runtimeStyle?.visualRules?.[0]?.target).toBe("fill");
    expect(node?.businessData.dataBindings[0]?.propertyId).toBe("temp");
  });

  it("缺失必填字段时返回 Missing field 错误", () => {
    const invalid = buildValidDocument();
    delete invalid.canvas;

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toBe("Missing field: canvas");
  });

  it("非法 schemaVersion 时返回 Unsupported schemaVersion 错误", () => {
    const invalid = buildValidDocument();
    invalid.schemaVersion = 999;

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toBe("Unsupported schemaVersion: 999");
  });
});
