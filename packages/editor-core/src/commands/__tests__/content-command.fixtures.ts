import { vi } from "vitest";

import type { DataConnection } from "../../data-sources/types";
import { EditorSchemaVersion, MaterialCategory } from "../../types/schema";
import type {
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
} from "../../types/schema";

export const CONTENT_COMMAND_IDS = {
  node: "00000000-0000-4000-8000-000000000001",
  binding: "00000000-0000-4000-8000-000000000002",
  rule: "00000000-0000-4000-8000-000000000003",
  connection: "00000000-0000-4000-8000-000000000004",
  connectionCopy: "00000000-0000-4000-8000-000000000005",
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
  "createSetNodeTextCommand",
  "createAddNodeDataBindingCommand",
  "createUpdateNodeDataBindingCommand",
  "createRemoveNodeDataBindingCommand",
  "createCreateDataConnectionCommand",
  "createUpdateDataConnectionCommand",
  "createDuplicateDataConnectionCommand",
  "createDeleteDataConnectionCommand",
  "createSaveDataDeviceEndpointCommand",
  "createSetNodeDeviceBindingCommand",
  "createClearNodeDeviceBindingCommand",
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
      dataBindings: [buildContentBinding()],
    },
  };
}

export function buildContentConnection(id = "conn-seed"): DataConnection {
  return {
    id,
    name: `Connection ${id}`,
    baseUrl: `https://example.com/${id}`,
    auth: { kind: "none" },
    headers: { "X-Site": "plant-a" },
    timeoutMs: 8_000,
    deviceEndpoints: {
      deviceList: {
        method: "GET",
        readOnly: true,
        path: "/api/devices",
        parameters: [],
      },
      deviceRealtime: {
        method: "GET",
        readOnly: true,
        path: "/api/devices/realtime",
        parameters: [],
      },
    },
  };
}

export function buildComplexContentDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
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
    dataSources: {
      connections: {
        "conn-seed": buildContentConnection("conn-seed"),
        "conn-other": buildContentConnection("conn-other"),
      },
      bindings: {
        "node-seed": {
          nodeId: "node-seed",
          connectionId: "conn-seed",
          deviceId: "device-seed",
        },
      },
    },
  };
}

export function buildContentReplacementDocument(): EditorDocument {
  const node = buildContentNode("node-imported");
  node.name = "Imported Sensor";
  node.visual.x = 320;
  node.visual.y = 180;
  node.businessData.dataBindings[0]!.propertyName = "Imported Temperature";

  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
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
    dataSources: {
      connections: {
        "conn-imported": buildContentConnection("conn-imported"),
      },
      bindings: {
        "node-imported": {
          nodeId: "node-imported",
          connectionId: "conn-imported",
          deviceId: "device-imported",
        },
      },
    },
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
