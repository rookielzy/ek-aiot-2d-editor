import {
  CanvasSizeMode,
  EditorSchemaVersion,
  PipeFlowSpeedMode,
  type DataConnection,
  type DataBindingItem,
  type EditorDocument,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

function resolveLocalDataSourceBaseUrl(): string {
  if (
    typeof window !== "undefined" &&
    typeof window.location?.origin === "string" &&
    /^https?:\/\//i.test(window.location.origin)
  ) {
    return `${window.location.origin}/local-api`;
  }
  return "http://127.0.0.1:4310";
}

export function createDemoDataConnection(): DataConnection {
  return {
    id: "local-iot-mock",
    name: "Local IoT Mock",
    baseUrl: resolveLocalDataSourceBaseUrl(),
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 10_000,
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

export function createVisual(params: {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  fill: string;
  stroke: string;
  strokeWidth?: number;
}): NodeInstance["visual"] {
  return {
    x: params.x,
    y: params.y,
    width: params.width,
    height: params.height,
    rotation: 0,
    zIndex: params.zIndex,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
    visible: true,
    fill: params.fill,
    stroke: params.stroke,
    strokeWidth: params.strokeWidth ?? 2,
  };
}

export function createDataBinding(params: {
  id: string;
  propertyId: string;
  propertyName: string;
  x: number;
  y: number;
  unit: string;
  precision: number;
}): DataBindingItem {
  return {
    id: params.id,
    propertyId: params.propertyId,
    propertyName: params.propertyName,
    relativeVisual: {
      x: params.x,
      y: params.y,
      fontSize: 16,
      fill: "#0f172a",
      fontFamily: "Inter, Arial, sans-serif",
      align: "left",
      visible: true,
    },
    format: {
      unit: params.unit,
      precision: params.precision,
    },
  };
}

export function createSampleDocument(pumpType: "pump" | "react_pump"): EditorDocument {
  const connection = createDemoDataConnection();
  const connectionId = connection.id;
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    dataSources: {
      connections: { [connectionId]: connection },
      bindings: {
        chiller: { nodeId: "chiller", connectionId, deviceId: "chiller-1" },
        pump: { nodeId: "pump", connectionId, deviceId: "pump-1" },
      },
    },
    canvas: {
      sizeMode: CanvasSizeMode.FIT,
      fixedSize: {
        width: 1280,
        height: 720,
      },
      backgroundColor: "#f8fafc",
      grid: {
        enabled: true,
        size: 24,
        color: "#cbd5e1",
        opacity: 0.85,
        strokeWidth: 1,
      },
    },
    nodes: [
      {
        id: "chiller",
        type: "chiller",
        name: "冷水机组",
        visual: createVisual({
          x: 96,
          y: 96,
          width: 260,
          height: 150,
          zIndex: 1,
          fill: "#e0f2fe",
          stroke: "#0369a1",
        }),
        businessData: {
          dataBindings: [
            createDataBinding({
              id: "return",
              propertyId: "returnTemp",
              propertyName: "回水温度",
              x: 18,
              y: 168,
              unit: "°C",
              precision: 1,
            }),
            createDataBinding({
              id: "supply",
              propertyId: "supplyTemp",
              propertyName: "供水温度",
              x: 18,
              y: 194,
              unit: "°C",
              precision: 1,
            }),
            createDataBinding({
              id: "state",
              propertyId: "runningStatus",
              propertyName: "运行状态",
              x: 18,
              y: 220,
              unit: "",
              precision: 0,
            }),
          ],
        },
      },
      {
        id: "title",
        type: "text_multi",
        name: "冷冻水循环",
        visual: createVisual({
          x: 110,
          y: 360,
          width: 300,
          height: 90,
          zIndex: 2,
          fill: "#111827",
          stroke: "#111827",
          strokeWidth: 0,
        }),
        businessData: {
          dataBindings: [],
        },
      },
      {
        id: "pump",
        type: pumpType,
        name: "循环泵",
        visual: createVisual({
          x: 420,
          y: 105,
          width: 190,
          height: 140,
          zIndex: 3,
          fill: "#ffffff",
          stroke: "#14532d",
        }),
        businessData: {
          dataBindings: [
            createDataBinding({
              id: "pump-temp",
              propertyId: "temperature",
              propertyName: "温度",
              x: 20,
              y: 152,
              unit: "°C",
              precision: 1,
            }),
          ],
        },
      },
      {
        id: "supply-loop",
        type: "pipe_path",
        name: "供水管道",
        visual: createVisual({
          x: 610,
          y: 175,
          width: 164,
          height: 110,
          zIndex: 4,
          fill: "#0f766e",
          stroke: "#0f766e",
          strokeWidth: 8,
        }),
        geometryData: {
          kind: "pipe_path",
          points: [
            { x: 0, y: 0 },
            { x: 88, y: 0 },
            { x: 88, y: 110 },
            { x: 164, y: 110 },
          ],
          cornerRadius: 12,
          dashed: false,
          arrowStart: false,
          arrowEnd: true,
          flowEnabled: true,
          flowBinding: {
            connectionId,
            deviceId: "pump-1",
            propertyId: "runningStatus",
          },
          flowActiveValues: [42],
          flowReverseValues: [17],
          flowSpeedMode: PipeFlowSpeedMode.VALUE,
          flowSpeed: 100,
          flowSpeedBinding: {
            connectionId,
            deviceId: "pump-1",
            propertyId: "temperature",
          },
        },
        businessData: {
          dataBindings: [],
        },
      },
    ],
  };
}
