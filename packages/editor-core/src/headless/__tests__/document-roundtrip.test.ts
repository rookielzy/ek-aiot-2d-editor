import { describe, expect, it } from "vitest";

import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument } from "../../types/schema";
import { CommandManager, createReplaceDocumentCommand } from "../../commands";
import { applyHeadlessDocument, exportHeadlessDocument } from "../document";
import { createHeadlessState } from "../state";

function buildComplexDocument(): EditorDocument {
  return {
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
        id: "text-1",
        type: "text_single",
        name: "温度",
        visual: {
          x: 120,
          y: 64,
          width: 220,
          height: 48,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#0f172a",
          stroke: "#000000",
          strokeWidth: 0,
        },
        runtimeStyle: {
          visualRules: [
            {
              id: "rule-fill-1",
              propertyId: "temp",
              target: "fill",
              mode: "threshold",
              cases: [{ when: { min: 30 }, value: "#ef4444" }],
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
                x: 2,
                y: -18,
                fontSize: 13,
                fill: "#111111",
                fontFamily: "Arial",
                align: "left",
                visible: true,
              },
              format: {
                unit: "℃",
                precision: 1,
                prefix: "T=",
              },
            },
          ],
        },
      },
      {
        id: "pipe-1",
        type: "pipe_path",
        name: "主管道",
        visual: {
          x: 200,
          y: 220,
          width: 200,
          height: 80,
          rotation: 0,
          zIndex: 2,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#000000",
          stroke: "#0f172a",
          strokeWidth: 4,
        },
        geometryData: {
          kind: "pipe_path",
          points: [
            { x: 0, y: 40 },
            { x: 80, y: 40 },
            { x: 160, y: 0 },
            { x: 200, y: 40 },
          ],
          cornerRadius: 1,
          dashed: true,
          arrowStart: false,
          arrowEnd: true,
          flowEnabled: true,
          flowBindingKey: "flow_state",
          flowActiveValues: [1, "ON", true],
          flowReverseValues: [0, "OFF", false],
          flowSpeedMode: "value",
          flowSpeed: 480,
          flowSpeedBindingKey: "flow_speed",
        },
        businessData: {
          deviceInfo: {
            isBound: false,
          },
          dataBindings: [],
        },
      },
    ],
    runtimeDatasets: [
      {
        id: "dataset-1",
        name: "Runtime API",
        enabled: true,
        request: {
          method: "POST",
          url: "https://example.com/runtime/${tenant}",
          query: [{ id: "query-1", key: "site", value: "${siteId}", enabled: true }],
          headers: [
            { id: "header-1", key: "Authorization", value: "Bearer ${token}", enabled: true },
          ],
          bodyJson: '{"scope":"demo"}',
          includeRequiredKeys: true,
          requiredKeysParamName: "keys",
          intervalMs: 5000,
          timeoutMs: 3000,
        },
        mapping: {
          mode: "object",
          objectPath: "values",
        },
      },
    ],
  };
}

describe("headless document roundtrip", () => {
  it("export -> apply -> export 后结构保持稳定", () => {
    const seed = buildComplexDocument();

    const stateA = createHeadlessState();
    applyHeadlessDocument(stateA, seed);
    const first = exportHeadlessDocument(stateA);

    const stateB = createHeadlessState();
    applyHeadlessDocument(stateB, first);
    const second = exportHeadlessDocument(stateB);

    expect(second).toEqual(first);
    expect(second.schemaVersion).toBe(EditorSchemaVersion);
    expect(second.nodes).toHaveLength(2);
    expect(second.runtimeDatasets).toEqual(first.runtimeDatasets);
  });

  it("apply 后清空 selection，并保留 canvas/nodes 更新", () => {
    const seed = buildComplexDocument();
    const state = createHeadlessState();
    state.selectedNodeIds = ["text-1"];

    applyHeadlessDocument(state, seed);

    expect(state.selectedNodeIds).toEqual([]);
    expect(state.canvas.fixedSize).toEqual({ width: 1920, height: 1080 });
    expect(state.nodes.map((item) => item.id)).toEqual(["text-1", "pipe-1"]);
    expect(state.runtimeDatasets.map((item) => item.id)).toEqual(["dataset-1"]);
  });

  it("legacy apply 与 replacement command 产生相同 canonical document", () => {
    const seed = buildComplexDocument();
    const legacyState = createHeadlessState();
    legacyState.selectedNodeIds = ["stale-selection"];
    const manager = new CommandManager(exportHeadlessDocument(createHeadlessState()));

    applyHeadlessDocument(legacyState, seed);
    expect(manager.execute(createReplaceDocumentCommand(seed))).toEqual({ status: "changed" });

    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacyState));
    expect(legacyState.selectedNodeIds).toEqual([]);
  });

  it("legacy apply 清除 replacement 中缺失的旧 datasets", () => {
    const state = createHeadlessState({ initialDocument: buildComplexDocument() });
    const replacement = buildComplexDocument();
    delete replacement.runtimeDatasets;

    applyHeadlessDocument(state, replacement);

    expect(state.runtimeDatasets).toEqual([]);
    expect(exportHeadlessDocument(state)).not.toHaveProperty("runtimeDatasets");
  });

  it("无 runtimeDatasets 的旧文档导出时不增加空字段", () => {
    const seed = buildComplexDocument();
    delete seed.runtimeDatasets;

    const state = createHeadlessState({ initialDocument: seed });
    const doc = exportHeadlessDocument(state);

    expect("runtimeDatasets" in doc).toBe(false);
  });

  it("非法文档 apply 失败时保持 state 与 selection 原子不变", () => {
    const state = createHeadlessState({ initialDocument: buildComplexDocument() });
    state.selectedNodeIds = ["text-1"];
    const before = {
      canvas: structuredClone(state.canvas),
      nodes: structuredClone(state.nodes),
      runtimeDatasets: structuredClone(state.runtimeDatasets),
      selectedNodeIds: [...state.selectedNodeIds],
    };
    const invalid = buildComplexDocument();
    const binding = invalid.nodes[0]?.businessData.dataBindings[0];
    if (!binding) throw new Error("Expected binding fixture");
    binding.id = "   ";

    expect(() => applyHeadlessDocument(state, invalid)).toThrow(
      "nodes[0].businessData.dataBindings[0].id",
    );
    expect(state.canvas).toEqual(before.canvas);
    expect(state.nodes).toEqual(before.nodes);
    expect(state.runtimeDatasets).toEqual(before.runtimeDatasets);
    expect(state.selectedNodeIds).toEqual(before.selectedNodeIds);
  });

  it("拒绝 unsupported schemaVersion 且不把版本 normalize 为当前版本", () => {
    const state = createHeadlessState({ initialDocument: buildComplexDocument() });
    state.selectedNodeIds = ["text-1"];
    const before = {
      canvas: structuredClone(state.canvas),
      nodes: structuredClone(state.nodes),
      runtimeDatasets: structuredClone(state.runtimeDatasets),
      selectedNodeIds: [...state.selectedNodeIds],
    };
    const unsupported = buildComplexDocument();
    Reflect.set(unsupported, "schemaVersion", 2);

    expect(() => applyHeadlessDocument(state, unsupported)).toThrow("Unsupported schemaVersion: 2");
    expect(state.canvas).toEqual(before.canvas);
    expect(state.nodes).toEqual(before.nodes);
    expect(state.runtimeDatasets).toEqual(before.runtimeDatasets);
    expect(state.selectedNodeIds).toEqual(before.selectedNodeIds);
  });
});
