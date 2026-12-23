import type Konva from "konva";

import type {
  CanvasConfig,
  MaterialItem,
  NodeInstance,
  PipePoint,
  RotationRule,
  TopologicalConnection,
  TopologicalConnectionEndpoint,
} from "../../types/schema";
import type { ConnectionRouteWaypoint } from "../../geometry/connectionRouter";
import type {
  EditorMode as EditorModeValue,
  EditorTool as EditorToolValue,
  SnappingConfig,
} from "../../types/interaction";
import type {
  BindingValues,
  BindingRuntimeValue,
  NodeBindingEnumLabels,
  FeedbackIssues,
  NodeBindingValues,
  PipeBindingValues,
} from "../../types/runtime";
import type { ResolveUnderlaySrc, UnderlayRenderer } from "../../underlay/rendererPort";

import type { StageSize, StageUiMessages, StageUiTheme } from "../types";

export type SelectedBindingTarget = { readonly nodeId: string; readonly bindingId: string } | null;

export interface EditBindingOverlaysPayload {
  nodeDeviceLabels?: Readonly<Record<string, string>>;
  missingBindingIdsByNode?: Readonly<Record<string, readonly string[]>>;
  editPreviewValues?: NodeBindingValues;
  editPreviewEnumLabels?: NodeBindingEnumLabels;
}

export interface CreateStageOptions {
  onRotationEnd?: (nodeId: string, reason: "completed" | "stopped" | "interrupted") => void;
  mode?: EditorModeValue;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  underlayRenderer?: UnderlayRenderer;
  resolveUnderlaySrc?: ResolveUnderlaySrc;
  onBindingSelectionChange?: (target: SelectedBindingTarget) => void;
  onBindingPositionCommit?: (payload: {
    nodeId: string;
    bindingId: string;
    x: number;
    y: number;
  }) => void;
  onSelectionChange?: (selectedNodeIds: string[]) => void;
  onNodesVisualPatch?: (
    patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
  ) => void;
  onNodeTextPatch?: (payload: { id: string; text: string }) => void;
  onPipeDrawCommit?: (payload: { pointsWorld: PipePoint[] }) => void;
  onPipeEditCommit?: (payload: { id: string; pointsWorld: PipePoint[] }) => void;
  onTopologyConnectionCreateCommit?: (payload: CreateTopologyConnectionCommitPayload) => void;
  onTopologyReconnectCommit?: (payload: TopologyReconnectCommitPayload) => void;
  onConnectionRouteWaypointsCommit?: (payload: ConnectionRouteWaypointsCommitPayload) => void;
  onConnectionRerouteRequest?: (payload: ConnectionRerouteRequestPayload) => void;
  onConnectionPortEditIntent?: (intent: ConnectionPortEditIntent) => void;
  onToolRequest?: (tool: EditorToolValue) => void;
  resolveMaterialByType?: (type: string) => MaterialItem | null;
}

export interface CreateTopologyConnectionCommitPayload {
  source: TopologicalConnectionEndpoint;
  target: TopologicalConnectionEndpoint;
  routeMode: "orthogonal" | "free";
  waypoints: readonly ConnectionRouteWaypoint[];
}

export interface TopologyReconnectCommitPayload {
  connectionId: string;
  endpoint: "source" | "target";
  replacement: TopologicalConnectionEndpoint;
}

export interface ConnectionRouteWaypointsCommitPayload {
  connectionId: string;
  routeMode: "orthogonal" | "free";
  waypoints: readonly ConnectionRouteWaypoint[];
}

export type ConnectionRerouteRequestPayload = ConnectionRouteWaypointsCommitPayload;

export type ExportPngOptions = {
  /** A fresh identity for each sequence. The first capture fixes geometry and dimensions. */
  batch?: object;
  maxPixels?: number;
  pixelRatio: number;
  transparent?: boolean;
  signal?: AbortSignal;
} & (
  | { source?: "current" | "design" }
  | { source: "simulation"; frames: Parameters<StageHandle["seekSimulation"]>[0]; at: number }
);

export interface AgentHighlightCandidate {
  targetId: string;
  label: string;
}

export type ConnectionPortAvailability =
  | "available"
  | "occupied"
  | "invalid-route"
  | "invalid-direction"
  | "incompatible-category"
  | "incompatible-medium";

export interface ConnectionPortOverlayTarget {
  nodeId: string;
  portId?: string;
  label?: string;
  availability?: ConnectionPortAvailability;
}

export interface ConnectionPortOverlayContext {
  targets: readonly ConnectionPortOverlayTarget[];
}

export interface ConnectionPortEditTarget {
  nodeId: string;
  selectedPortId?: string;
  placement?: "placing" | ConnectionPortPlacementProposal;
}

export interface ConnectionPortPlacementProposal {
  position: PipePoint;
  outward: PipePoint;
}

export type ConnectionPortEditIntent =
  | { kind: "select"; nodeId: string; portId: string }
  | ({ kind: "place"; nodeId: string } & ConnectionPortPlacementProposal)
  | {
      kind: "update-geometry";
      nodeId: string;
      portId: string;
      patch: { position?: PipePoint; outward?: PipePoint };
    }
  | { kind: "cancel-placement"; nodeId: string }
  | {
      kind: "exit";
      nodeId: string;
      reason: "escape" | "selection-change" | "mode-change" | "tool-change" | "target-lost";
    };

export interface ConnectionPortClarificationCandidate {
  nodeId: string;
  portId: string;
  label: string;
  availability?: ConnectionPortAvailability;
}

export const MOTION_PREVIEW_SCOPES = ["rule", "object", "canvas"] as const;
export const MOTION_PREVIEW_RATES = [0.5, 1, 2] as const;

export type MotionPreview = (
  | { rotation?: never; transform?: never; mechanical: import("../../types/schema").Mechanical }
  | { rotation?: never; transform?: never; rangeFill: import("../../types/schema").RangeFill }
  | {
      rotation?: never;
      transform?: never;
      styles: readonly import("../../types/schema").StyleRule[];
      styleValues: BindingValues;
    }
  | { rotation: RotationRule; transform?: never; onPivot?: (x: number, y: number) => void }
  | {
      rotation?: never;
      transformIndex?: number;
      transform: import("../../types/schema").BodyTransform;
    }
) & {
  sample?: BindingRuntimeValue;
  directionSample?: number;
  numericSample?: number;
  limitSample?: "openLimit" | "closedLimit" | "unconfirmed" | "conflict" | "empty";
  nodeId: string;
  scope: (typeof MOTION_PREVIEW_SCOPES)[number];

  paused: boolean;
  rate: (typeof MOTION_PREVIEW_RATES)[number];
};

export interface MotionPreference {
  paused?: boolean;
  mode?: "full" | "reduced" | "static";
  rate?: MotionPreview["rate"];
}
export type HostAlarms = Readonly<Record<string, { active: boolean; acknowledged: boolean }>>;
export type MotionQuality = "auto" | "high" | "balanced" | "performance" | "static";
export interface MotionMetrics {
  level: Exclude<MotionQuality, "auto"> | "transitions";
  reason: "manual" | "slow" | "zoom" | "hidden" | "offscreen" | null;
  activeCount: number;
  frameIntervalMs: number | null;
  updateLatencyMs: number | null;
  degradations: number;
}
export interface MotionViewer extends MotionPreference {
  quality?: MotionQuality;
  previewSource?: "none" | "live";
  objects?: Readonly<Record<string, MotionPreference>>;
}
export interface StageHandle {
  getMotionMetrics?: () => MotionMetrics;
  observeMotionMetrics?: (listener: (metrics: MotionMetrics) => void) => () => void;
  inspectMotion?: (
    nodeId: string,
  ) => import("../../runtime/motionDiagnostics").MotionReport | undefined;
  setMotionSources?: (sources: import("../../runtime/motionDiagnostics").MotionSources) => void;
  motionEvents: import("../../runtime/motionEvents").MotionEvents;
  /** Seek immutable, time-ordered simulation packets in milliseconds. Ignored in display. */
  seekSimulation: (
    frames: readonly {
      at: number;
      frame: NonNullable<Parameters<StageHandle["setMotionSimulation"]>[0]>;
      sampleStep?: number;
      sample?: (time: number) => NonNullable<Parameters<StageHandle["setMotionSimulation"]>[0]>;
    }[],
    at: number,
  ) => void;
  /** Pass null to release simulation and resume the underlying source. */
  setMotionSimulation: (
    frame: {
      nodeBindingValues: NodeBindingValues;
      pipeBindingValues: PipeBindingValues;
      feedbackIssues: FeedbackIssues;
    } | null,
  ) => void;
  /** Transient ordered connection IDs. Pass null to clear. */
  setProcessTrace?: (
    ids: readonly string[] | null,
    dwellMs?: number,
    onEnd?: () => void,
  ) => boolean;
  /** Omit alarms to retain the last host snapshot, pass {} to clear it. */
  setMotionViewer: (viewer: MotionViewer, alarms?: HostAlarms) => void;
  stage: Konva.Stage;
  setMode: (mode: EditorModeValue) => void;
  /** Pause motion for this display session only. Telemetry continues to update. */
  setMotionPaused: (paused: boolean) => void;
  /** Temporary edit-mode projection. Pass null to restore the design. */
  setMotionPreview: (preview: MotionPreview | null, action?: "trigger" | "stop") => void;
  setTool: (tool: EditorToolValue) => void;
  setSize: (size: StageSize) => void;
  setCanvasConfig: (canvas: CanvasConfig) => void;
  setSnappingConfig: (config: SnappingConfig) => void;
  setNodes: (nodes: NodeInstance[]) => void;
  setTopologicalConnections: (connections: TopologicalConnection[]) => void;
  setSelectedBinding: (target: SelectedBindingTarget) => void;
  setEditBindingOverlays: (payload: EditBindingOverlaysPayload | null) => void;
  setSelection: (selectedNodeIds: string[]) => void;
  setConnectionPortContext: (context: ConnectionPortOverlayContext | null) => void;
  setConnectionPortClarification: (
    candidates: readonly ConnectionPortClarificationCandidate[] | null,
  ) => void;
  setConnectionPortEditTarget: (target: ConnectionPortEditTarget | null) => void;
  setAgentHighlights: (candidates: readonly AgentHighlightCandidate[]) => void;
  clearAgentHighlights: () => void;
  setBindingValues: (
    bindingValues: BindingValues,
    nodeBindingValues?: NodeBindingValues,
    nodeEnumLabels?: NodeBindingEnumLabels,
    pipeBindingValues?: PipeBindingValues,
    feedbackIssues?: FeedbackIssues,
  ) => void;
  setUiTheme: (theme: StageUiTheme) => void;
  setUiMessages: (messages: StageUiMessages) => void;
  refreshMaterialDependentNodes: () => void;
  clientToWorldPoint: (client: { x: number; y: number }) => { x: number; y: number } | null;
  zoomBy: (multiplier: number) => void;
  resetView: () => void;
  fitToWorld: () => void;
  cancelActivePreview: () => void;
  exportPng: (options: ExportPngOptions) => Promise<Blob>;
  destroy: () => void;
}
