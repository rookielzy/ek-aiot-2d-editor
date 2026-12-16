import {
  CanvasSizeMode,
  EditorSchemaVersion,
  PipeFlowSpeedMode,
  RuntimeVisualRuleMode,
  RuntimeVisualRuleTarget,
  createEmptyDataSources,
  type BindingRuntimeValue,
  type BindingValues,
  type DataBindingItem,
  type EditorDocument,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

export const RUNTIME_BINDING_KEYS = [
  "AHU-1:temp_in",
  "AHU-1:temp_out",
  "AHU-1:status",
  "PUMP-7:rpm",
  "LOOP-1:flow",
  "LOOP-1:speed",
] as const;

export type RuntimeBindingKey = (typeof RUNTIME_BINDING_KEYS)[number];
export type RuntimeInputState = Record<RuntimeBindingKey, string>;

export const DEFAULT_RUNTIME_INPUTS: RuntimeInputState = {
  "AHU-1:temp_in": "22.4",
  "AHU-1:temp_out": "16.8",
  "AHU-1:status": "true",
  "PUMP-7:rpm": "1420",
  "LOOP-1:flow": "true",
  "LOOP-1:speed": "1.4",
};

function createVisual(params: {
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

function createDataBinding(params: {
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
      fontSize: 13,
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

const sampleDocument: EditorDocument = {
  schemaVersion: EditorSchemaVersion,
  topologicalConnections: [],
  dataSources: createEmptyDataSources(),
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
      id: "ahu-card",
      type: "rect",
      name: "Supply AHU",
      visual: createVisual({
        x: 96,
        y: 96,
        width: 260,
        height: 150,
        zIndex: 1,
        fill: "#e0f2fe",
        stroke: "#0369a1",
      }),
      runtimeStyle: {
        visualRules: [
          {
            id: "ahu-temp-fill",
            propertyId: "temp_in",
            target: RuntimeVisualRuleTarget.FILL,
            mode: RuntimeVisualRuleMode.THRESHOLD,
            cases: [
              { when: { max: 18 }, value: "#dbeafe" },
              { when: { min: 18, max: 26 }, value: "#dcfce7" },
              { when: { min: 26 }, value: "#fee2e2" },
            ],
          },
          {
            id: "ahu-status-stroke",
            propertyId: "status",
            target: RuntimeVisualRuleTarget.STROKE,
            mode: RuntimeVisualRuleMode.BOOLEAN,
            cases: [
              { when: true, value: "#15803d" },
              { when: false, value: "#b91c1c" },
            ],
          },
        ],
      },
      businessData: {
        deviceInfo: {
          isBound: true,
          deviceId: "AHU-1",
          deviceName: "Supply AHU",
        },
        dataBindings: [
          createDataBinding({
            id: "ahu-temp-in",
            propertyId: "temp_in",
            propertyName: "Temp In",
            x: 18,
            y: 168,
            unit: "degC",
            precision: 1,
          }),
          createDataBinding({
            id: "ahu-temp-out",
            propertyId: "temp_out",
            propertyName: "Temp Out",
            x: 18,
            y: 194,
            unit: "degC",
            precision: 1,
          }),
          createDataBinding({
            id: "ahu-status",
            propertyId: "status",
            propertyName: "Running",
            x: 18,
            y: 220,
            unit: "",
            precision: 0,
          }),
        ],
      },
    },
    {
      id: "react-title",
      type: "text_multi",
      name: "React shell validation\nfull editor surface",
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
        deviceInfo: {
          isBound: false,
        },
        dataBindings: [],
      },
    },
    {
      id: "react-pump",
      type: "react_pump",
      name: "Primary Pump",
      visual: createVisual({
        x: 470,
        y: 105,
        width: 190,
        height: 140,
        zIndex: 3,
        fill: "#ffffff",
        stroke: "#14532d",
      }),
      runtimeStyle: {
        visualRules: [
          {
            id: "pump-rpm-opacity",
            propertyId: "rpm",
            target: RuntimeVisualRuleTarget.OPACITY,
            mode: RuntimeVisualRuleMode.THRESHOLD,
            cases: [
              { when: { max: 1 }, value: 0.45 },
              { when: { min: 1 }, value: 1 },
            ],
          },
        ],
      },
      businessData: {
        deviceInfo: {
          isBound: true,
          deviceId: "PUMP-7",
          deviceName: "Primary Pump",
        },
        dataBindings: [
          createDataBinding({
            id: "pump-rpm",
            propertyId: "rpm",
            propertyName: "RPM",
            x: 20,
            y: 152,
            unit: "rpm",
            precision: 0,
          }),
        ],
      },
    },
    {
      id: "supply-loop",
      type: "pipe_path",
      name: "Supply Loop",
      visual: createVisual({
        x: 580,
        y: 160,
        width: 260,
        height: 220,
        zIndex: 4,
        fill: "#0f766e",
        stroke: "#0f766e",
        strokeWidth: 8,
      }),
      geometryData: {
        kind: "pipe_path",
        points: [
          { x: 0, y: 40 },
          { x: 125, y: 40 },
          { x: 125, y: 150 },
          { x: 245, y: 150 },
        ],
        cornerRadius: 12,
        dashed: false,
        arrowStart: false,
        arrowEnd: true,
        flowEnabled: true,
        flowBindingKey: "LOOP-1:flow",
        flowActiveValues: [true, "running"],
        flowReverseValues: ["reverse"],
        flowSpeedMode: PipeFlowSpeedMode.VALUE,
        flowSpeed: 1,
        flowSpeedBindingKey: "LOOP-1:speed",
      },
      businessData: {
        deviceInfo: {
          isBound: false,
        },
        dataBindings: [],
      },
    },
  ],
};

export function parseRuntimeInputValue(rawValue: string): BindingRuntimeValue {
  const trimmed = rawValue.trim();
  if (trimmed === "null") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;

  const numberValue = Number(trimmed);
  if (trimmed.length > 0 && Number.isFinite(numberValue)) return numberValue;

  return rawValue;
}

export function createDefaultRuntimeInputs(): RuntimeInputState {
  return { ...DEFAULT_RUNTIME_INPUTS };
}

export function createRuntimeBindingValues(
  inputs: RuntimeInputState = DEFAULT_RUNTIME_INPUTS,
): BindingValues {
  const values: BindingValues = {};

  for (const key of RUNTIME_BINDING_KEYS) {
    values[key] = parseRuntimeInputValue(inputs[key]);
  }

  return values;
}

export function createSampleDocument(): EditorDocument {
  return JSON.parse(JSON.stringify(sampleDocument)) as EditorDocument;
}
