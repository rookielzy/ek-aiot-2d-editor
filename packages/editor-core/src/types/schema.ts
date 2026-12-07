export const MaterialCategory = {
  HVAC: "hvac",
  ELECTRICAL: "electrical",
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

export const RuntimeHttpDatasetMethod = {
  GET: "GET",
  POST: "POST",
} as const;

export type RuntimeHttpDatasetMethod =
  (typeof RuntimeHttpDatasetMethod)[keyof typeof RuntimeHttpDatasetMethod];

export const RuntimeHttpDatasetMappingMode = {
  V1: "v1",
  OBJECT: "object",
  ARRAY: "array",
} as const;

export type RuntimeHttpDatasetMappingMode =
  (typeof RuntimeHttpDatasetMappingMode)[keyof typeof RuntimeHttpDatasetMappingMode];

export interface RuntimeHttpDatasetEntry {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export type RuntimeHttpDatasetMapping =
  | {
      mode: "v1";
    }
  | {
      mode: "object";
      objectPath: string;
    }
  | {
      mode: "array";
      arrayPath: string;
      keyField: string;
      valueField: string;
    };

export interface RuntimeHttpDatasetRequest {
  method: RuntimeHttpDatasetMethod;
  url: string;
  query: RuntimeHttpDatasetEntry[];
  headers: RuntimeHttpDatasetEntry[];
  bodyJson?: string;
  includeRequiredKeys: boolean;
  requiredKeysParamName: string;
  intervalMs: number;
  timeoutMs: number;
}

export interface RuntimeHttpDataset {
  id: string;
  name: string;
  enabled: boolean;
  request: RuntimeHttpDatasetRequest;
  mapping: RuntimeHttpDatasetMapping;
}

export interface PipePoint {
  x: number;
  y: number;
}

export const ConnectionPortRole = {
  INLET: "inlet",
  OUTLET: "outlet",
  BIDIRECTIONAL: "bidirectional",
} as const;

export type ConnectionPortRole = (typeof ConnectionPortRole)[keyof typeof ConnectionPortRole];

export interface ConnectionPort {
  id: string;
  name: string;
  description?: string;
  role: ConnectionPortRole;
  category: string;
  medium?: string;
  position: PipePoint;
  outward: PipePoint;
}

export type PipeFlowControlValue = string | number | boolean;

export const PipeFlowSpeedMode = {
  FIXED: "fixed",
  VALUE: "value",
} as const;

export type PipeFlowSpeedMode = (typeof PipeFlowSpeedMode)[keyof typeof PipeFlowSpeedMode];

export type HexColor = string;

export const RuntimeVisualRuleTarget = {
  FILL: "fill",
  STROKE: "stroke",
  OPACITY: "opacity",
  VISIBLE: "visible",
  BLINK: "blink",
} as const;

export type RuntimeVisualRuleTarget =
  (typeof RuntimeVisualRuleTarget)[keyof typeof RuntimeVisualRuleTarget];

export const RuntimeVisualRuleMode = {
  BOOLEAN: "boolean",
  ENUM: "enum",
  THRESHOLD: "threshold",
} as const;

export type RuntimeVisualRuleMode =
  (typeof RuntimeVisualRuleMode)[keyof typeof RuntimeVisualRuleMode];

type RuntimeEnumWhen = PipeFlowControlValue;
type RuntimeThresholdWhen = { min?: number; max?: number };

export type RuntimeVisualRule =
  | {
      id: string;
      propertyId: string;
      target: "fill";
      mode: "boolean";
      cases: Array<{ when: boolean; value: HexColor }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "fill";
      mode: "enum";
      cases: Array<{ when: RuntimeEnumWhen; value: HexColor }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "fill";
      mode: "threshold";
      cases: Array<{ when: RuntimeThresholdWhen; value: HexColor }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "stroke";
      mode: "boolean";
      cases: Array<{ when: boolean; value: HexColor }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "stroke";
      mode: "enum";
      cases: Array<{ when: RuntimeEnumWhen; value: HexColor }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "stroke";
      mode: "threshold";
      cases: Array<{ when: RuntimeThresholdWhen; value: HexColor }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "opacity";
      mode: "boolean";
      cases: Array<{ when: boolean; value: number }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "opacity";
      mode: "enum";
      cases: Array<{ when: RuntimeEnumWhen; value: number }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "opacity";
      mode: "threshold";
      cases: Array<{ when: RuntimeThresholdWhen; value: number }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "blink";
      mode: "boolean";
      cases: Array<{ when: boolean; value: number }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "blink";
      mode: "enum";
      cases: Array<{ when: RuntimeEnumWhen; value: number }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "blink";
      mode: "threshold";
      cases: Array<{ when: RuntimeThresholdWhen; value: number }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "visible";
      mode: "boolean";
      cases: Array<{ when: boolean; value: boolean }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "visible";
      mode: "enum";
      cases: Array<{ when: RuntimeEnumWhen; value: boolean }>;
    }
  | {
      id: string;
      propertyId: string;
      target: "visible";
      mode: "threshold";
      cases: Array<{ when: RuntimeThresholdWhen; value: boolean }>;
    };

export interface NodeRuntimeStyle {
  visualRules?: RuntimeVisualRule[];
}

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

export interface ConnectionRouteWaypointData {
  id: string;
  position: PipePoint;
}

export interface ConnectionRouteGeometryData {
  kind: "connection_route";
  connectionId: string;
  mode: "orthogonal" | "free";
  waypoints: ConnectionRouteWaypointData[];
  points: PipePoint[];
  clearance: number;
  leadLength: number;
}

export type NodeGeometryData = PipeGeometryData | ConnectionRouteGeometryData;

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

export interface CanvasSnappingConfig {
  enabled: boolean;
}

export const CanvasUnderlayKind = {
  PDF: "pdf",
} as const;

export type CanvasUnderlayKind = (typeof CanvasUnderlayKind)[keyof typeof CanvasUnderlayKind];

/** 画布底图：画布自身携带的一页外部图纸，绘制在所有画布对象之下（ADR-0072）。 */
export interface CanvasUnderlay {
  kind: CanvasUnderlayKind;
  /** 不透明引用：URL、宿主资源 id 或 dataURL（ADR-0076）。 */
  src: string;
  /** 从 1 开始的页码。 */
  page: number;
  /** 应用页面旋转后的 CropBox 尺寸，单位 pt。 */
  pageSize: { width: number; height: number };
  /** 底图以世界坐标 (0,0) 为原点绘制的世界尺寸，`1..16384`。 */
  width: number;
  height: number;
  opacity: number;
  visible: boolean;
  /** 仅用于界面展示。 */
  fileName?: string;
}

export interface CanvasConfig {
  sizeMode: CanvasSizeMode;
  fixedSize: { width: number; height: number };
  backgroundColor: string;
  grid: CanvasGridConfig;
  snapping?: CanvasSnappingConfig;
  underlay?: CanvasUnderlay;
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
  connectionPorts?: readonly ConnectionPort[];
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
  geometryData?: NodeGeometryData;
  connectionPorts?: ConnectionPort[];
  runtimeStyle?: NodeRuntimeStyle;
  businessData: {
    deviceInfo: {
      isBound: boolean;
      deviceId?: string;
      deviceName?: string;
    };
    dataBindings: DataBindingItem[];
  };
}

export interface TopologicalConnectionEndpoint {
  nodeId: string;
  portId: string;
}

export interface TopologicalConnection {
  id: string;
  source: TopologicalConnectionEndpoint;
  target: TopologicalConnectionEndpoint;
  routeNodeId: string;
}

export const EditorSchemaVersion = 3 as const;
export type EditorSchemaVersion = typeof EditorSchemaVersion;

export interface EditorDocument {
  schemaVersion: EditorSchemaVersion;
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  topologicalConnections: TopologicalConnection[];
  runtimeDatasets?: RuntimeHttpDataset[];
}
