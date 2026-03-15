export const MaterialCategory = {
  HVAC: "hvac",
  SENSOR: "sensor",
  BASIC_SHAPE: "basic_shape",
} as const;

export type MaterialCategory = (typeof MaterialCategory)[keyof typeof MaterialCategory];

export type MaterialRenderType =
  | "image"
  | "svg"
  | "rect"
  | "circle"
  | "polygon"
  | "text"
  | "pipe_path";

export interface PipePoint {
  x: number;
  y: number;
}

export type PipeFlowControlValue = string | number | boolean;

export const PipeFlowSpeedMode = {
  FIXED: "fixed",
  VALUE: "value",
} as const;

export type PipeFlowSpeedMode = (typeof PipeFlowSpeedMode)[keyof typeof PipeFlowSpeedMode];

export interface PipeGeometryData {
  kind: "pipe_path";
  points: PipePoint[];
  cornerRadius: number;
  dashed: boolean;
  arrowStart: boolean;
  arrowEnd: boolean;
  flowEnabled?: boolean;
  flowBindingKey?: string;
  flowActiveValues?: PipeFlowControlValue[];
  flowReverseValues?: PipeFlowControlValue[];
  flowSpeedMode?: PipeFlowSpeedMode;
  flowSpeed?: number;
  flowSpeedBindingKey?: string;
}

export const CanvasSizeMode = {
  FIT: "fit",
  FIXED: "fixed",
} as const;

export type CanvasSizeMode = (typeof CanvasSizeMode)[keyof typeof CanvasSizeMode];

export interface CanvasGridConfig {
  enabled: boolean;
  size: number;
  color: string;
  opacity: number;
  strokeWidth: number;
}

export interface CanvasConfig {
  sizeMode: CanvasSizeMode;
  fixedSize: { width: number; height: number };
  backgroundColor: string;
  grid: CanvasGridConfig;
}

export interface MaterialItem {
  type: string;
  name: string;
  category: MaterialCategory;
  thumbnail: string;
  defaultVisual: {
    width: number;
    height: number;
    renderType: MaterialRenderType;
    src?: string;
  };
}

export interface DataBindingItem {
  id: string;
  propertyId: string;
  propertyName: string;
  relativeVisual: {
    x: number;
    y: number;
    fontSize: number;
    fill: string;
    fontFamily: string;
    align: "left" | "center" | "right";
    visible: boolean;
  };
  format: {
    unit: string;
    precision: number;
    prefix?: string;
    suffix?: string;
  };
}

export interface NodeInstance {
  id: string;
  type: string;
  name: string;
  visual: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    zIndex: number;
    scaleX: number;
    scaleY: number;
    opacity: number;
    visible: boolean;
    fill: string;
    stroke: string;
    strokeWidth: number;
  };
  geometryData?: PipeGeometryData;
  businessData: {
    deviceInfo: {
      isBound: boolean;
      deviceId?: string;
      deviceName?: string;
    };
    dataBindings: DataBindingItem[];
  };
}

export const EditorSchemaVersion = 1 as const;
export type EditorSchemaVersion = typeof EditorSchemaVersion;

export interface EditorDocument {
  schemaVersion: EditorSchemaVersion;
  canvas: CanvasConfig;
  nodes: NodeInstance[];
}
