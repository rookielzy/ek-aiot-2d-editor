import { mechanicalProperties } from "../runtime/mechanical";
import type { DeepReadonly } from "../commands/types";
import { leaves, type MotionCondition } from "../runtime/conditions";
import type {
  DataConnectionId,
  DataParameterValue,
  EditorDataSources,
} from "../data-sources/types";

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
  SIGNED: "signed",
} as const;

export type PipeFlowSpeedMode = (typeof PipeFlowSpeedMode)[keyof typeof PipeFlowSpeedMode];

export type HexColor = string;

export interface PipeDataFieldBinding {
  connectionId: DataConnectionId;
  deviceId: string;
  propertyId: string;
}

export interface PipeGeometryData extends PathStyle {
  kind: "pipe_path";
  points: PipePoint[];
  cornerRadius: number;
  dashed: boolean;
  arrowStart: boolean;
  arrowEnd: boolean;
}

export type InputFallback = Partial<Record<FallbackReason, FallbackAction>>;
export type MeterRule = {
  fallback?: InputFallback;
  device?: MotionDevice;
  kind: "meter";
  enabled: boolean;
  propertyId: string;
  min: number;
  max: number;
  unit: string;
  pivotX?: number;
  pivotY?: number;
  startAngle: number;
  endAngle: number;
  precision: number;
  durationMs: number;
  pointId?: string;
  bold?: boolean;
  rollMs?: number;
  pointPrefix?: string;
  pointColor?: string;
  pointSize?: number;
};
export type Mechanical = { device?: MotionDevice; enabled: boolean; propertyId: string } & (
  | {
      kind: "swing";
      pivotX: number;
      pivotY: number;
      baseAngle: number;
      amplitude: number;
      reverse: boolean;
      speed: number;
    }
  | {
      kind: "belt";
      axis: "x" | "y";
      texture: "bars" | "dots";
      spacing: number;
      reverse: boolean;
      speed: number;
      speedPropertyId?: string;
    }
  | { kind: "compressor"; loadPropertyId: string }
  | { kind: "dryer"; faultPropertyId: string }
);
export type LiquidPart = "wave" | "glass" | "ticks";
export type LiquidParts = Partial<
  Record<
    LiquidPart,
    {
      kind: "none" | "rect" | "circle" | "polygon" | "path" | "part";
      data: string;
      hidden?: boolean;
    }
  >
>;
export type RangeFill =
  | MeterRule
  | {
      device?: MotionDevice;
      fallback?: InputFallback;
      parts?: LiquidParts;
      reverse?: boolean;
      kind: "level" | "volume" | "horizontal" | "vertical" | "ring" | "segmented" | "pressure";
      enabled: boolean;
      propertyId: string;
      min: number;
      max: number;
      unit: string;
      amplitude: number;
      speed: number;
    };
export type Emphasis = { enabled?: boolean; color: string; frequency: number; count: number } & (
  | { kind: "glow"; target?: "marker" | "body" | "outline"; radius: number; intensity: number }
  | { kind: "blink"; mode: "visibility" | "color" }
  | { kind: "shake"; amplitude: number; direction: "horizontal" | "vertical" | "random" }
);
export type PathTravel = {
  enabled: boolean;
  pathId: string;
  follow: boolean;
  offset: number;
  end: number;
} & (
  | { mode: "demo"; durationMs: number; loop: boolean }
  | { mode: "measured"; device: MotionDevice; propertyId: string; max: number }
  | { mode: "measured"; enabled: false; device?: MotionDevice; propertyId: ""; max: number }
);

export type PathTrace = {
  enabled?: boolean;
  color: string;
  width: number;
  start: number;
  progress: number;
  length: number;
  reverse: boolean;
};
export type FlowStyle = {
  reverse?: boolean;
  kind: "dash" | "arrows" | "particles" | "pulse" | "glow";
  color: string;
  width: number;
  spacing: number;
};
export interface PathStyle {
  flowStyle?: FlowStyle;
  arrowStart?: boolean;
  arrowEnd?: boolean;
  flowPending?: true;
  flowEnabled?: boolean;
  flowBinding?: PipeDataFieldBinding;
  flowActiveValues?: PipeFlowControlValue[];
  flowReverseValues?: PipeFlowControlValue[];
  signedFlow?: {
    fullScale: number;
    start: number;
    stop: number;
    segments?: { at: number; speed: number }[];
  };
  flowSpeedMode?: PipeFlowSpeedMode;
  flowSpeed?: number;
  flowSpeedBinding?: PipeDataFieldBinding;
}

export interface ConnectionRouteWaypointData {
  id: string;
  position: PipePoint;
}

export interface ConnectionRouteGeometryData extends PathStyle {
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

export function allowsIllustration(purpose?: CanvasPurpose) {
  return purpose === "process" || purpose === "mixed";
}
export type CanvasPurpose = "monitoring" | "process" | "training" | "mixed";

/** A disabled draft may still need a field or a running value. */
export type MotionDevice = { connectionId: string; deviceId: string };
export type RotationFeedback = {
  device?: MotionDevice;
  propertyId?: string;
  running?: DataParameterValue;
  offline?: DataParameterValue;
};

export type RotationParameter =
  | { source: "constant"; target: "angle"; value: number }
  | ({
      device?: MotionDevice;
      target: "angle" | "rpm";
      propertyId: string;
      followMs: number;
      followEasing?: "easeInOut";
    } & (
      | { source: "direct" }
      | { source: "piecewise" | "curve"; points: string }
      | {
          source: "linear";
          inputStart: number;
          inputEnd: number;
          outputStart: number;
          outputEnd: number;
        }
    ));

export function motionIssueKey(id: string, input: { device?: MotionDevice; propertyId: string }) {
  return "\0motion.issue" + JSON.stringify([id, motionFieldKey(input)]);
}
export function rotationParameterIssueKey(id: string) {
  return "\0rotation.parameter:" + id;
}
export function rotationInputs(rule?: DeepReadonly<RotationRule>) {
  const parameter = rule?.parameter;
  return [
    {
      slot: "parameter",
      device: parameter?.source === "constant" ? undefined : parameter?.device,
      propertyId: rotationProperty(rule),
    },
    {
      slot: "feedback",
      device: rule?.target?.kind === "valve" ? rule.target.device : rule?.feedback?.device,
      propertyId: rotationFeedbackProperty(rule),
    },
  ] as const;
}
export function motionInputs(motion?: {
  custom?: import("../runtime/customEffect").CustomEffect;
  mechanical?: Mechanical;
  rotation?: DeepReadonly<RotationRule>;
  travel?: PathTravel;
  rangeFill?: RangeFill;
  styles?: readonly StyleRule[];
}) {
  const rotation = motion?.rotation;
  const inputs: {
    slot:
      | "parameter"
      | "feedback"
      | "direction"
      | "condition"
      | "style"
      | "travel"
      | "rangeFill"
      | "custom"
      | "mechanical";
    device?: MotionDevice;
    propertyId?: string;
    enabled: boolean;
    id?: string;
  }[] = [];
  if (rotation)
    for (const input of rotationInputs(rotation))
      inputs.push({
        ...input,
        enabled: rotation.enabled && !(input.slot === "parameter" && rotation.parameterPending),
      });
  if (rotation?.directionInput) {
    const { device, propertyId } = rotation.directionInput;
    inputs.push({ device, propertyId, slot: "direction", enabled: rotation.enabled });
  }
  if (rotation?.conditions)
    for (const { device, propertyId } of leaves(rotation.conditions))
      inputs.push({ device, propertyId, slot: "condition", enabled: rotation.enabled });
  for (const param of Object.values(motion?.custom?.params ?? {}))
    if (typeof param !== "number")
      inputs.push({ slot: "custom", propertyId: param.propertyId, enabled: true });
  if (motion?.mechanical?.device)
    for (const propertyId of mechanicalProperties(motion.mechanical))
      inputs.push({
        slot: "mechanical",
        propertyId,
        device: motion.mechanical.device,
        enabled: motion.mechanical.enabled,
      });
  if (motion?.travel?.mode === "measured") {
    const { device, propertyId, enabled } = motion.travel;
    inputs.push({ device, propertyId, enabled, slot: "travel" });
  }
  if (motion?.rangeFill) {
    const { device, enabled, propertyId } = motion.rangeFill;
    inputs.push({ device, enabled, propertyId, slot: "rangeFill" });
  }
  for (const { id, propertyId, enabled, device } of motion?.styles ?? [])
    inputs.push({ id, propertyId, enabled, device, slot: "style" });
  return inputs;
}
export function motionSampleKey(input: { device: MotionDevice; propertyId: string }) {
  return "\0sample." + motionFieldKey(input);
}
export function motionUnitKey(input: { device: MotionDevice; propertyId: string }) {
  return "\0unit." + motionFieldKey(input);
}
export function motionFieldKey(input: { device?: MotionDevice; propertyId: string }) {
  return input.device
    ? "\0motion." +
        JSON.stringify([input.device.connectionId, input.device.deviceId, input.propertyId])
    : input.propertyId;
}
// Field IDs cannot contain control characters. Keep independent slots out of local field space.
export function rotationReadingKey(slot: "parameter" | "feedback") {
  return "\0rotation." + slot;
}

export function rotationFeedbackProperty(rule?: DeepReadonly<RotationRule>) {
  return rule?.target?.kind === "valve" ? rule.target.closedPropertyId : rule?.feedback?.propertyId;
}

export function rotationProperty(rule?: Pick<RotationRule, "parameter">) {
  return rule?.parameter?.source === "constant" ? undefined : rule?.parameter?.propertyId;
}

export const ROTATION_EASINGS = [
  "linear",
  "easeIn",
  "easeOut",
  "easeInOut",
  "sine",
  "quadratic",
  "cubic",
  "quartic",
  "exponential",
  "steps",
] as const;
export const ROTATION_STOPS = [
  "hold",
  "reset",
  "decelerate",
  "cycle",
  "position",
  "transition",
] as const;

export const ROTATION_FINISHES = ["hold", "reset"] as const;
export const ROTATION_RETRIGGERS = ["restart", "ignore"] as const;
export const ROTATION_TIMING_LIMITS = {
  delayMs: [0, Number.MAX_SAFE_INTEGER],
  intervalMs: [0, Number.MAX_SAFE_INTEGER],
  iterations: [0, Number.MAX_SAFE_INTEGER],
  rate: [Number.MIN_VALUE, Number.MAX_SAFE_INTEGER],
  initialPercent: [0, 100],
  stopPercent: [0, 100],
  stopMs: [Number.MIN_VALUE, Number.MAX_SAFE_INTEGER],
} as const;

export type RotationTiming = {
  delayMs: number;
  intervalMs: number;
  rate: number;
  initialPercent: number;
  /** Zero means unlimited. Each leg counts once. */
  iterations: number;
  alternate: boolean;
  easing: (typeof ROTATION_EASINGS)[number];
  finish: (typeof ROTATION_FINISHES)[number];
  stop: (typeof ROTATION_STOPS)[number];
  stopPercent: number;
  stopMs: number;
  retrigger: (typeof ROTATION_RETRIGGERS)[number];
};

export const DEFAULT_ROTATION_TIMING: Readonly<RotationTiming> = Object.freeze({
  delayMs: 0,
  intervalMs: 0,
  rate: 1,
  initialPercent: 0,
  iterations: 0,
  alternate: false,
  easing: "linear",
  finish: "hold",
  stop: "hold",
  stopPercent: 0,
  stopMs: 500,
  retrigger: "restart",
});

/** The first effect keeps the original v6 shape. Additional effects share its playback clock. */
export type BodyTransform = TransformEffect & { additional?: TransformEffect[] };
export type TransformEffect = {
  composition?: "replace" | "add" | "multiply";
  priority?: number;
  enabled: boolean;
  target: "body" | "whole";
  periodMs: number;
  alternate: boolean;
} & (
  | { kind: "scale"; x: number; y: number; uniform: boolean; pivotX: number; pivotY: number }
  | {
      kind: "move";
      space: "relative" | "absolute";
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
    }
  | { kind: "opacity"; min: number; max: number }
  | { kind: "turn"; degrees: number }
  | { kind: "breathe" }
);
export function transformModes(kind: TransformEffect["kind"], space?: "relative" | "absolute") {
  if (kind === "move" && space === "absolute") return ["replace"] as const;
  return kind === "move" || kind === "turn"
    ? (["add", "replace"] as const)
    : (["multiply", "replace"] as const);
}
export function transformBounds(key: string, opacityMin = 0): readonly [number, number] {
  if (key === "min" || key === "max") return [key === "max" ? opacityMin : 0, 1];
  const min = key === "periodMs" ? 1 : key === "x" || key === "y" ? 0 : -Number.MAX_SAFE_INTEGER;
  return [min, Number.MAX_SAFE_INTEGER];
}
export function supportsBodyTransform(type: string) {
  return !["pipe_path", "connection_route", "pdf", "pdf_underlay"].includes(type);
}

export type StyleRule = {
  fallback?: InputFallback;
  device?: MotionDevice;
  lamp?: string;
  signalText?: string;
  signalIcon?: string;
  signalSlot?: "hot" | "cold" | "running" | "abnormal";
  stateImage?: string;
  panelVisible?: boolean;
  loadPercent?: boolean;
  id: string;
  name: string;
  priority: number;
  enabled: boolean;
  propertyId: string;
  equals?: string | number | boolean;
  min?: number;
  max?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  visible?: boolean;
  gradientTo?: string;
  alternateWith?: string;
  periodMs?: number;
};
const stateMaterials = [
  "chiller",
  "power_cabinet",
  "group_control_cabinet",
  "plate_heat_exchanger",
] as const;
export function supportsDeviceStates(type: string): type is (typeof stateMaterials)[number] {
  return stateMaterials.some((material) => material === type);
}
export function supportsStyleRules(type: string) {
  return (
    supportsDeviceStates(type) ||
    ["rect", "circle", "polygon", "text_single", "text_multi"].includes(type)
  );
}

export const fallbackReasons = [
  "missingDevice",
  "missingField",
  "empty",
  "wrongType",
  "expired",
  "unmatched",
] as const;
export type FallbackReason = (typeof fallbackReasons)[number];
export type FallbackAction =
  | "stop"
  | "restore"
  | "hold"
  | "alert"
  | { substitute: DataParameterValue };
export type RotationFallback = Partial<Record<"feedback" | "parameter", InputFallback>>;
export type DirectionInput = {
  device: MotionDevice;
  propertyId: string;
  source: "direct" | "linear" | "curve" | "piecewise";
  points: string;
};
export type RotationRule = {
  directionInput?: DirectionInput;
  fallback?: RotationFallback;
  parameterPending?: true;
  target?:
    | {
        kind: "valve";
        partId: string;
        version: string;
        mode: "limits" | "percent";
        device?: MotionDevice;
        closedPropertyId?: string;
      }
    | { kind: "impeller"; partId: string; version: string }
    | { kind: "marker" };
  timing?: RotationTiming;
  /** Omitted for the original fixed rpm rule. */
  parameter?: RotationParameter;
  conditions?: MotionCondition;
  trigger?: import("../runtime/temporal").TemporalTrigger;
  feedback?: RotationFeedback;
  enabled: boolean;
  direction: "clockwise" | "counterclockwise";
  rpm: number;
  pivotX: number;
  pivotY: number;
};

export function hasExternalPivot(target: RotationRule["target"]) {
  return target?.kind === "valve" || target?.kind === "impeller";
}

export function matchesImpeller(
  part: MaterialItem["impeller"],
  target: RotationRule["target"],
): part is NonNullable<MaterialItem["impeller"]> {
  return (
    !!part &&
    target?.kind === "impeller" &&
    target.partId === part.partId &&
    target.version === part.version
  );
}

export const ROTATION_LIMITS = { rpm: Number.MAX_SAFE_INTEGER, pivotX: 100, pivotY: 100 } as const;

export const flowKeys = [
  "flowPending",
  "flowEnabled",
  "flowStyle",
  "flowBinding",
  "flowSpeedBinding",
  "flowSpeedMode",
  "flowSpeed",
  "flowActiveValues",
  "flowReverseValues",
  "signedFlow",
] as const;
export type MotionEntry = {
  id: string;
  version: string;
  name: string;
  kind: "preset" | "template";
  type: string;
  device?: MotionDevice;
  motion?: NodeInstance["motion"];
  flow?: Omit<PathStyle, "arrowStart" | "arrowEnd">;
};
export interface CanvasConfig {
  motion?: {
    library?: readonly DeepReadonly<MotionEntry>[];
    purpose: CanvasPurpose;
    scenarios?: readonly import("./scenario").SimulationScenario[];
  };
  sizeMode: CanvasSizeMode;
  fixedSize: { width: number; height: number };
  backgroundColor: string;
  grid: CanvasGridConfig;
  snapping?: CanvasSnappingConfig;
  underlay?: CanvasUnderlay;
}

export type BitmapLayer = {
  role: "base" | "blade" | "cover";
  type: string;
  opacity: number;
  visible: boolean;
};
export interface MaterialItem {
  bitmapLayers?: readonly BitmapLayer[];
  frameAsset?: DeepReadonly<import("../materials/frameAsset").FrameAsset>;
  svgStaticOnly?: boolean;
  /** Local center in percent, radius in percent of the shorter side. */
  valveHandle?: { partId: string; version: string; pivotX: number; pivotY: number; radius: number };
  impeller?: {
    bitmap?: true;
    /** Confirmed SVG part and its original stacking order, in the whole image viewport. */
    svg?: {
      name: string;
      before: string;
      rotor: string;
      after: string;
      between?: readonly string[];
      definition?: DeepReadonly<import("../materials/svgPart").SvgPart>;
    };
    partId: string;
    version: string;
    pivotX: number;
    pivotY: number;
    radius: number;
    tilt?: number;
    aspect?: number;
    rpm?: number;
    direction?: RotationRule["direction"];
    feedback?: RotationFeedback;
  };
  type: string;
  name: string;
  category: MaterialCategory;
  thumbnail: string;
  defaultVisual: {
    width: number;
    height: number;
    renderType: MaterialRenderType;
    src?: string;
    panelOffSrc?: string;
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
    showLabel?: boolean;
  };
}

export interface NodeInstance {
  frameAsset?: import("../materials/frameAsset").FrameAsset;
  bitmapLayers?: BitmapLayer[];
  svgPart?: import("../materials/svgPart").SvgPart | null;
  sequence?: import("./scenario").SequenceStep;
  motionTemplate?: Pick<MotionEntry, "id" | "version">;
  motion?: {
    custom?: import("../runtime/customEffect").CustomEffect;
    mechanical?: Mechanical;
    rangeFill?: RangeFill;
    events?: import("../runtime/motionEvents").MotionEventRule[];
    emphasis?: Emphasis;
    travel?: PathTravel;
    trace?: PathTrace;
    styles?: StyleRule[];
    rotation?: RotationRule;
    transform?: BodyTransform;
  };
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
  businessData: {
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

export const EditorSchemaVersion = 6 as const;
export type EditorSchemaVersion = typeof EditorSchemaVersion;

export interface EditorDocument {
  schemaVersion: EditorSchemaVersion;
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  topologicalConnections: TopologicalConnection[];
  dataSources: EditorDataSources;
}
