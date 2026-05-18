import { EditorSchemaVersion } from "@ek-aiot/2d-editor-core";
import type {
  DataBindingItem,
  EditorDocument,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeVisualRule,
} from "@ek-aiot/2d-editor-core";

export function createBinding(overrides: Partial<DataBindingItem> = {}): DataBindingItem {
  return {
    id: "binding-temp",
    propertyId: "temp",
    propertyName: "温度",
    relativeVisual: {
      x: 0,
      y: 0,
      fontSize: 14,
      fill: "#111111",
      fontFamily: "Arial",
      align: "left",
      visible: true,
    },
    format: {
      unit: "℃",
      precision: 1,
    },
    ...overrides,
  };
}

export function createRule(overrides: Partial<RuntimeVisualRule> = {}): RuntimeVisualRule {
  return {
    id: "rule-alarm",
    propertyId: "alarm",
    target: "visible",
    mode: "boolean",
    cases: [{ when: true, value: true }],
    ...overrides,
  } as RuntimeVisualRule;
}

export function createNode(overrides: Partial<NodeInstance> = {}): NodeInstance {
  return {
    id: "node-boiler",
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
      visualRules: [createRule()],
    },
    businessData: {
      deviceInfo: { isBound: true, deviceId: "dev-1", deviceName: "锅炉1" },
      dataBindings: [createBinding()],
    },
    ...overrides,
  };
}

export function createPipeNode(overrides: Partial<NodeInstance> = {}): NodeInstance {
  return createNode({
    id: "node-pipe",
    type: "pipe_path",
    name: "主管道",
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
      strokeWidth: 4,
    },
    runtimeStyle: undefined,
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
    ...overrides,
  });
}

export function createDataset(overrides: Partial<RuntimeHttpDataset> = {}): RuntimeHttpDataset {
  return {
    id: "dataset-1",
    name: "运行数据",
    enabled: true,
    request: {
      method: "GET",
      url: "https://example.test/runtime?tenant={{tenant}}",
      query: [{ id: "q-1", key: "tenant", value: "{{tenant}}", enabled: true }],
      headers: [{ id: "h-1", key: "Authorization", value: "Bearer secret-token", enabled: true }],
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
    ...overrides,
  };
}

export function createDocument(overrides: Partial<EditorDocument> = {}): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fixed",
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
    nodes: [createNode(), createPipeNode()],
    runtimeDatasets: [createDataset()],
    ...overrides,
  };
}
