import { describe, expect, it } from "vitest";

import { createEmptyDataSources } from "../data-sources/defaults";
import { EditorSchemaVersion, type EditorDocument } from "../types/schema";
import { collectRequiredBindingKeys } from "../runtime/requiredBindingKeys";

function buildDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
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
        id: "n-1",
        type: "rect",
        name: "锅炉",
        visual: {
          x: 10,
          y: 20,
          width: 120,
          height: 80,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#111111",
          stroke: "#222222",
          strokeWidth: 1,
        },
        runtimeStyle: {
          visualRules: [
            {
              id: "vr-1",
              propertyId: "alarm",
              target: "visible",
              mode: "boolean",
              cases: [{ when: true, value: true }],
            },
          ],
        },
        businessData: {
          deviceInfo: { isBound: true, deviceId: "dev-1", deviceName: "锅炉1" },
          dataBindings: [
            {
              id: "b-1",
              propertyId: "temp",
              propertyName: "温度",
              relativeVisual: {
                x: 0,
                y: 0,
                fontSize: 14,
                fill: "#111111",
                fontFamily: "Noto Sans",
                align: "left",
                visible: true,
              },
              format: {
                unit: "℃",
                precision: 1,
              },
            },
            {
              id: "b-2",
              propertyId: "temp",
              propertyName: "温度重复",
              relativeVisual: {
                x: 0,
                y: 0,
                fontSize: 14,
                fill: "#111111",
                fontFamily: "Noto Sans",
                align: "left",
                visible: true,
              },
              format: {
                unit: "℃",
                precision: 1,
              },
            },
          ],
        },
      },
      {
        id: "n-2",
        type: "pipe_path",
        name: "主水管",
        visual: {
          x: 0,
          y: 0,
          width: 100,
          height: 30,
          rotation: 0,
          zIndex: 2,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#111111",
          stroke: "#222222",
          strokeWidth: 1,
        },
        geometryData: {
          kind: "pipe_path",
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: false,
          flowEnabled: true,
          flowBindingKey: "dev-2:flow",
          flowSpeedMode: "value",
          flowSpeedBindingKey: "dev-2:speed",
        },
        businessData: {
          deviceInfo: { isBound: true, deviceId: "dev-2", deviceName: "水管设备" },
          dataBindings: [],
        },
      },
      {
        id: "n-3",
        type: "pipe_path",
        name: "支路水管",
        visual: {
          x: 0,
          y: 0,
          width: 100,
          height: 30,
          rotation: 0,
          zIndex: 3,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#111111",
          stroke: "#222222",
          strokeWidth: 1,
        },
        geometryData: {
          kind: "pipe_path",
          points: [
            { x: 0, y: 0 },
            { x: 0, y: 80 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: false,
          flowEnabled: true,
          flowBindingKey: " bad-key ",
          flowSpeedMode: "value",
          flowSpeedBindingKey: "bad:key:format",
        },
        businessData: {
          deviceInfo: { isBound: false },
          dataBindings: [],
        },
      },
    ],
  };
}

describe("collectRequiredBindingKeys", () => {
  it("聚合 dataBindings + visualRules + pipe flow key 并去重", () => {
    const keys = collectRequiredBindingKeys(buildDocument());
    expect(new Set(keys)).toEqual(
      new Set(["dev-1:temp", "dev-1:alarm", "dev-2:flow", "dev-2:speed"]),
    );
  });

  it("优先从 dataSources.bindings[node.id] 解析设备 ID", () => {
    const doc = buildDocument();
    doc.dataSources.bindings["n-1"] = {
      nodeId: "n-1",
      connectionId: "conn-1",
      deviceId: "ds-dev-9",
    };
    const keys = collectRequiredBindingKeys(doc);
    expect(new Set(keys)).toEqual(
      new Set(["ds-dev-9:temp", "ds-dev-9:alarm", "dev-2:flow", "dev-2:speed"]),
    );
  });

  it("节点结构异常时返回空列表", () => {
    const invalid = { nodes: "invalid" } as unknown as EditorDocument;
    expect(collectRequiredBindingKeys(invalid)).toEqual([]);
  });
});
