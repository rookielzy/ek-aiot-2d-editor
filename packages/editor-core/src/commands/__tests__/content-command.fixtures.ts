import { vi } from "vitest";

import {
  EditorSchemaVersion,
  MaterialCategory,
  RuntimeHttpDatasetMethod,
} from "../../types/schema";
import type {
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeVisualRule,
} from "../../types/schema";

export const CONTENT_COMMAND_IDS = {
  node: "00000000-0000-4000-8000-000000000001",
  binding: "00000000-0000-4000-8000-000000000002",
  rule: "00000000-0000-4000-8000-000000000003",
  dataset: "00000000-0000-4000-8000-000000000004",
  datasetCopy: "00000000-0000-4000-8000-000000000005",
  queryCopy: "00000000-0000-4000-8000-000000000006",
  headerCopy: "00000000-0000-4000-8000-000000000007",
} as const;

export const CONTENT_COMMAND_FACTORY_NAMES = [
  "createSetCanvasSizeModeCommand",
  "createSetCanvasFixedSizeCommand",
  "createSetCanvasBackgroundColorCommand",
  "createSetGridEnabledCommand",
  "createSetGridSizeCommand",
  "createSetGridColorCommand",
  "createSetGridOpacityCommand",
  "createSetGridStrokeWidthCommand",
  "createAddNodeFromMaterialCommand",
  "createSetNodeNameCommand",
  "createSetNodeTextCommand",
  "createSetNodeDeviceInfoCommand",
  "createAddNodeDataBindingCommand",
  "createUpdateNodeDataBindingCommand",
  "createRemoveNodeDataBindingCommand",
  "createUpsertNodeDataBindingCommand",
  "createUpsertNodePendingDataBindingCommand",
  "createRemoveNodePendingDataBindingCommand",
  "createResolveNodePendingDataBindingCommand",
  "createAddNodeVisualRuleCommand",
  "createUpdateNodeVisualRuleCommand",
  "createRemoveNodeVisualRuleCommand",
  "createAddRuntimeHttpDatasetCommand",
  "createUpdateRuntimeHttpDatasetCommand",
  "createDuplicateRuntimeHttpDatasetCommand",
  "createRemoveRuntimeHttpDatasetCommand",
  "createSetRuntimeHttpDatasetEnabledCommand",
  "createReorderRuntimeHttpDatasetCommand",
  "createReplaceDocumentCommand",
] as const;

export function buildContentMaterial(): MaterialItem {
  return {
    type: "text_single",
    name: "Sensor Label",
    category: MaterialCategory.SENSOR,
    thumbnail: "sensor-label.png",
    defaultVisual: { width: 180, height: 48, renderType: "text" },
  };
}

export function buildContentBinding(id = "binding-seed"): DataBindingItem {
  return {
    id,
    propertyId: "temperature",
    propertyName: "Temperature",
    relativeVisual: {
      x: 4,
      y: -20,
      fontSize: 13,
      fill: "#111827",
      fontFamily: "Arial",
      align: "left",
      visible: true,
    },
    format: { unit: "C", precision: 1, prefix: "T=" },
  };
}

export function buildContentRule(id = "rule-seed"): RuntimeVisualRule {
  return {
    id,
    propertyId: "temperature",
    target: "fill",
    mode: "threshold",
    cases: [
      { when: { max: 20 }, value: "#2563eb" },
      { when: { min: 30 }, value: "#dc2626" },
    ],
  };
}

export function buildContentNode(id = "node-seed"): NodeInstance {
  return {
    id,
    type: "text_single",
    name: "Seed Sensor",
    visual: {
      x: 80,
      y: 96,
      width: 180,
      height: 48,
      rotation: 0,
      zIndex: 2,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#94a3b8",
      strokeWidth: 1,
    },
    businessData: {
      deviceInfo: { isBound: true, deviceId: "device-seed", deviceName: "Seed Device" },
      dataBindings: [buildContentBinding()],
    },
    runtimeStyle: { visualRules: [buildContentRule()] },
  };
}

export function buildContentDataset(id = "dataset-seed"): RuntimeHttpDataset {
  return {
    id,
    name: `Dataset ${id}`,
    enabled: true,
    request: {
      method: RuntimeHttpDatasetMethod.POST,
      url: `https://example.com/${id}`,
      query: [{ id: `${id}-query`, key: "site", value: "plant-a", enabled: true }],
      headers: [{ id: `${id}-header`, key: "Authorization", value: "Bearer token", enabled: true }],
      bodyJson: "{}",
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

export function buildComplexContentDocument(): EditorDocument {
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
    nodes: [buildContentNode()],
    runtimeDatasets: [buildContentDataset(), buildContentDataset("dataset-other")],
  };
}

export function buildContentReplacementDocument(): EditorDocument {
  const node = buildContentNode("node-imported");
  node.name = "Imported Sensor";
  node.visual.x = 320;
  node.visual.y = 180;
  node.businessData.dataBindings[0]!.propertyName = "Imported Temperature";
  node.runtimeStyle!.visualRules![0]!.cases = [{ when: { min: 40 }, value: "#f97316" }];

  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 1920, height: 1080 },
      backgroundColor: "#f8fafc",
      grid: {
        enabled: false,
        size: 32,
        color: "#cbd5e1",
        opacity: 0.5,
        strokeWidth: 2,
      },
    },
    nodes: [node],
    runtimeDatasets: [buildContentDataset("dataset-imported")],
  };
}

export function mockContentCommandUuidSequence(ids: readonly string[]) {
  const spy = vi.spyOn(crypto, "randomUUID");
  let index = 0;
  spy.mockImplementation(() => {
    const next = ids[index] ?? `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
    index += 1;
    return next as `${string}-${string}-${string}-${string}-${string}`;
  });
  return spy;
}
