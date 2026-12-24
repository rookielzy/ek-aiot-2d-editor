import type {
  AgentEditorToolCall,
  AgentEditorToolResult,
  CanvasUnderlaySummary,
  MotionBatchPreviewResultData,
  MotionBatchReferenceChangeCounts,
  MotionAuditResultData,
  MotionFieldsListResultData,
  MotionInspectResultData,
  MotionRulesFindResultData,
  MotionScenarioPreviewResultData,
  MotionScenarioSaveResultData,
  MotionSequenceApplyResultData,
  MotionTemplatesListResultData,
} from "@ek-aiot/agent-protocol";

export interface AgentHighlightCandidate {
  candidateId: string;
  targetId: string;
  label: string;
  portId?: string;
  role?: EditorToolConnectionPort["role"];
  category?: string;
  medium?: string;
  occupied?: boolean;
  occupiedByConnectionId?: string;
  worldPosition?: { x: number; y: number };
}

export interface AgentHighlightRequest {
  toolCallId: string;
  documentRevision: number;
  candidates: readonly AgentHighlightCandidate[];
}

export function projectAgentHighlightCandidates(candidates: readonly AgentHighlightCandidate[]): {
  nodes: Array<{ targetId: string; label: string }>;
  ports: Array<{ nodeId: string; portId: string; label: string }>;
} {
  const nodes: Array<{ targetId: string; label: string }> = [];
  const ports: Array<{ nodeId: string; portId: string; label: string }> = [];
  for (const candidate of candidates) {
    if (candidate.portId === undefined) {
      nodes.push({ targetId: candidate.targetId, label: candidate.label });
    } else {
      ports.push({
        nodeId: candidate.targetId,
        portId: candidate.portId,
        label: String(ports.length + 1),
      });
    }
  }
  return { nodes, ports };
}

export interface EditorToolConnectionPort {
  nodeId: string;
  portId: string;
  name: string;
  description?: string;
  role: "inlet" | "outlet" | "bidirectional";
  category: string;
  medium?: string;
  worldPosition: { x: number; y: number };
  worldDirection: { x: number; y: number };
  occupied: boolean;
  occupiedByConnectionId?: string;
}

export function createEditorToolConnectionPortObservation(params: {
  nodeId: string;
  port: Readonly<{
    id: string;
    name: string;
    description?: string;
    role: EditorToolConnectionPort["role"];
    category: string;
    medium?: string;
  }>;
  worldPose: Readonly<{
    position: Readonly<{ x: number; y: number }>;
    direction: Readonly<{ x: number; y: number }>;
  }>;
  topologicalConnections: readonly Readonly<{
    id: string;
    source: Readonly<{ nodeId: string; portId: string }>;
    target: Readonly<{ nodeId: string; portId: string }>;
  }>[];
}): EditorToolConnectionPort {
  const occupiedBy = params.topologicalConnections.find((connection) =>
    [connection.source, connection.target].some(
      (endpoint) => endpoint.nodeId === params.nodeId && endpoint.portId === params.port.id,
    ),
  );
  return {
    nodeId: params.nodeId,
    portId: params.port.id,
    name: params.port.name,
    ...(params.port.description === undefined ? {} : { description: params.port.description }),
    role: params.port.role,
    category: params.port.category,
    ...(params.port.medium === undefined ? {} : { medium: params.port.medium }),
    worldPosition: { ...params.worldPose.position },
    worldDirection: { ...params.worldPose.direction },
    occupied: occupiedBy !== undefined,
    ...(occupiedBy === undefined ? {} : { occupiedByConnectionId: occupiedBy.id }),
  };
}

export interface EditorToolNode {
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
  geometryData?: unknown;
  connectionPorts?: readonly EditorToolConnectionPort[];
  businessData: unknown;
}

export interface EditorToolMaterial {
  type: string;
  name: string;
  category: string;
  thumbnail: string;
  defaultVisual: unknown;
}

export interface EditorToolTopologicalConnection {
  id: string;
  source: { nodeId: string; portId: string };
  target: { nodeId: string; portId: string };
  routeNodeId: string;
  routeMode: "orthogonal" | "free";
  waypoints: readonly {
    waypointId: string;
    worldPosition: { x: number; y: number };
  }[];
  routeWorldPoints: readonly { x: number; y: number }[];
}

export function createEditorToolTopologicalConnectionObservation(params: {
  connection: Readonly<{
    id: string;
    source: Readonly<{ nodeId: string; portId: string }>;
    target: Readonly<{ nodeId: string; portId: string }>;
    routeNodeId: string;
  }>;
  route: Readonly<{
    visual: Readonly<{
      x: number;
      y: number;
      rotation: number;
      scaleX: number;
      scaleY: number;
    }>;
    geometry: Readonly<{
      mode: "orthogonal" | "free";
      waypoints: readonly Readonly<{ id: string; position: Readonly<{ x: number; y: number }> }>[];
      points: readonly Readonly<{ x: number; y: number }>[];
    }>;
  }>;
}): EditorToolTopologicalConnection {
  const radians = (params.route.visual.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const toWorldPoint = (point: Readonly<{ x: number; y: number }>) => {
    const x = point.x * params.route.visual.scaleX;
    const y = point.y * params.route.visual.scaleY;
    return {
      x: params.route.visual.x + x * cos - y * sin,
      y: params.route.visual.y + x * sin + y * cos,
    };
  };
  return {
    id: params.connection.id,
    source: { ...params.connection.source },
    target: { ...params.connection.target },
    routeNodeId: params.connection.routeNodeId,
    routeMode: params.route.geometry.mode,
    waypoints: params.route.geometry.waypoints.map((waypoint) => ({
      waypointId: waypoint.id,
      worldPosition: { ...waypoint.position },
    })),
    routeWorldPoints: params.route.geometry.points.map(toWorldPoint),
  };
}

export type EditorToolCanvasUnderlay = CanvasUnderlaySummary;

export function createEditorToolCanvasUnderlayObservation(
  underlay: Readonly<EditorToolCanvasUnderlay>,
): EditorToolCanvasUnderlay {
  return {
    kind: underlay.kind,
    width: underlay.width,
    height: underlay.height,
    page: underlay.page,
    visible: underlay.visible,
  };
}

export interface EditorToolCanvasSettings {
  sizeMode: "fit" | "fixed";
  fixedSize: { width: number; height: number };
  backgroundColor: string;
  grid: {
    enabled: boolean;
    size: number;
    color: string;
    opacity: number;
    strokeWidth: number;
  };
  underlay?: EditorToolCanvasUnderlay;
}

export function createEditorToolCanvasSettingsObservation(
  canvas: Readonly<{
    sizeMode: "fit" | "fixed";
    fixedSize: Readonly<{ width: number; height: number }>;
    backgroundColor: string;
    grid: Readonly<{
      enabled: boolean;
      size: number;
      color: string;
      opacity: number;
      strokeWidth: number;
    }>;
    underlay?: Readonly<EditorToolCanvasUnderlay>;
  }>,
): EditorToolCanvasSettings {
  return {
    sizeMode: canvas.sizeMode,
    fixedSize: { width: canvas.fixedSize.width, height: canvas.fixedSize.height },
    backgroundColor: canvas.backgroundColor,
    grid: {
      enabled: canvas.grid.enabled,
      size: canvas.grid.size,
      color: canvas.grid.color,
      opacity: canvas.grid.opacity,
      strokeWidth: canvas.grid.strokeWidth,
    },
    ...(canvas.underlay === undefined
      ? {}
      : { underlay: createEditorToolCanvasUnderlayObservation(canvas.underlay) }),
  };
}

export interface EditorToolHistoryTarget {
  kind: "entry" | "batch";
  id: string;
  commandType: string;
}

export interface EditorToolSnapshot {
  documentRevision: number;
  snapshotRevision: number;
  nodes: readonly EditorToolNode[];
  topologicalConnections?: readonly EditorToolTopologicalConnection[];
  selectedNodeIds: readonly string[];
  materials: readonly EditorToolMaterial[];
  canvas: EditorToolCanvasSettings;
  snapping: { enabled: boolean };
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undoTarget: EditorToolHistoryTarget | null;
    redoTarget: EditorToolHistoryTarget | null;
  };
}

interface EditorToolCommandBase {
  batchId: string;
}

export interface EditorToolTopologyWaypoint {
  id: string;
  position: { x: number; y: number };
}

export type EditorToolTopologyBranchEndpoint =
  | { kind: "fitting"; portId: string }
  | { kind: "external"; nodeId: string; portId: string };

export interface EditorToolTopologyBranchConnection {
  source: EditorToolTopologyBranchEndpoint;
  target: EditorToolTopologyBranchEndpoint;
  routeMode?: "orthogonal" | "free";
  waypoints?: readonly EditorToolTopologyWaypoint[];
}

export interface EditorToolCommandDomainError {
  code: string;
  message: string;
  details: Readonly<Record<string, unknown>>;
}

export interface EditorToolCommandMotionOutput {
  targetId: string;
  ruleKind?: string;
  ruleId?: string;
  appliedSource?: string;
  templateRef?: { id: string; version: string } | null;
}

export interface EditorToolCommandMotionPresetSaveOutput {
  sourceNodeId: string;
  entryId: string;
  version: string;
  name: string;
  kind: "preset" | "template";
  templateRef: { id: string; version: string } | null;
}

export interface EditorToolCommandMotionBatchApplyOutput {
  appliedTargetIds: readonly string[];
  appliedCount: number;
  sourceKind: "node" | "library" | "template_publish";
  entryId?: string;
  entryVersion?: string;
  referenceChanges: MotionBatchReferenceChangeCounts;
  skippedTargetIds?: readonly string[];
}

export type EditorToolCommandMotionSequenceApplyOutput = Omit<
  MotionSequenceApplyResultData,
  "previousDocumentRevision" | "documentRevision"
>;

export type EditorToolCommandMotionScenarioSaveOutput = Omit<
  MotionScenarioSaveResultData,
  "previousDocumentRevision" | "documentRevision"
>;

export interface EditorToolCommandOutput {
  nodeId?: string;
  pipeId?: string;
  nodeIds?: readonly string[];
  fittingNodeId?: string;
  connectionIds?: readonly string[];
  routeNodeIds?: readonly string[];
  affectedNodeIds?: readonly string[];
  affectedConnectionIds?: readonly string[];
  affectedRouteNodeIds?: readonly string[];
  motion?: EditorToolCommandMotionOutput;
  motionPresetSave?: EditorToolCommandMotionPresetSaveOutput;
  motionBatchApply?: EditorToolCommandMotionBatchApplyOutput;
  motionSequenceApply?: EditorToolCommandMotionSequenceApplyOutput;
  motionScenarioSave?: EditorToolCommandMotionScenarioSaveOutput;
}

export type EditorToolCommand =
  | { kind: "selection.set"; targetIds: readonly string[] }
  | (EditorToolCommandBase & {
      kind: "nodes.create";
      materialType: string;
      worldPosition: { x: number; y: number };
      initialText?: string;
    })
  | (EditorToolCommandBase & {
      kind: "pipes.create";
      points: readonly { x: number; y: number }[];
      name?: string;
    })
  | (EditorToolCommandBase & {
      kind: "connections.create";
      source: { nodeId: string; portId: string };
      target: { nodeId: string; portId: string };
      routeMode?: "orthogonal" | "free";
      waypoints?: readonly EditorToolTopologyWaypoint[];
    })
  | (EditorToolCommandBase & {
      kind: "connections.promote";
      visualPipeNodeId: string;
      source: { nodeId: string; portId: string };
      target: { nodeId: string; portId: string };
      routeMode?: "orthogonal" | "free";
      waypoints?: readonly EditorToolTopologyWaypoint[];
    })
  | (EditorToolCommandBase & {
      kind: "connections.reconnect";
      connectionId: string;
      endpoint: "source" | "target";
      replacement: { nodeId: string; portId: string };
      routeMode?: "orthogonal" | "free";
      waypoints?: readonly EditorToolTopologyWaypoint[];
    })
  | (EditorToolCommandBase & {
      kind: "connections.reroute";
      connectionId: string;
      routeMode?: "orthogonal" | "free";
      waypoints?: readonly EditorToolTopologyWaypoint[];
    })
  | (EditorToolCommandBase & {
      kind: "connections.create_branch";
      fittingMaterialType: string;
      worldPosition: { x: number; y: number };
      connections: readonly EditorToolTopologyBranchConnection[];
    })
  | (EditorToolCommandBase & {
      kind: "nodes.duplicate";
      targetIds: readonly string[];
    })
  | (EditorToolCommandBase & {
      kind: "nodes.delete";
      targetIds: readonly string[];
    })
  | (EditorToolCommandBase & {
      kind: "nodes.move";
      patches: readonly {
        id: string;
        patch: Partial<Pick<EditorToolNode["visual"], "x" | "y">>;
      }[];
    })
  | (EditorToolCommandBase & {
      kind: "nodes.transform";
      patches: readonly { id: string; patch: Partial<EditorToolNode["visual"]> }[];
    })
  | (EditorToolCommandBase & {
      kind: "nodes.reorder";
      targetIds: readonly string[];
      order: "front" | "back" | "forward" | "backward";
    })
  | (EditorToolCommandBase & {
      kind: "nodes.align";
      targetIds: readonly string[];
      alignment: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
    })
  | (EditorToolCommandBase & {
      kind: "nodes.distribute";
      targetIds: readonly string[];
      distribution: "hspace" | "vspace";
    })
  | (EditorToolCommandBase & {
      kind: "nodes.set_name";
      targetIds: readonly string[];
      name: string;
    })
  | (EditorToolCommandBase & {
      kind: "nodes.set_text";
      targetIds: readonly string[];
      text: string;
    })
  | (EditorToolCommandBase & {
      kind: "nodes.set_appearance";
      targetIds: readonly string[];
      appearance: Partial<Pick<EditorToolNode["visual"], "fill" | "stroke" | "opacity">>;
    })
  | (EditorToolCommandBase & {
      kind: "nodes.set_visibility";
      targetIds: readonly string[];
      visible: boolean;
    })
  | (EditorToolCommandBase & {
      kind: "canvas.update_settings";
      settings: Extract<
        AgentEditorToolCall,
        { name: "canvas.update_settings" }
      >["arguments"]["settings"];
    })
  | (EditorToolCommandBase & {
      kind: "history.undo";
      target: EditorToolHistoryTarget;
    })
  | (EditorToolCommandBase & {
      kind: "history.redo";
      target: EditorToolHistoryTarget;
    })
  | (EditorToolCommandBase &
      Omit<
        Extract<AgentEditorToolCall, { name: "motion.rotation.set" }>["arguments"],
        "expectedRevision" | "fencingToken"
      > & { kind: "motion.rotation.set" })
  | (EditorToolCommandBase &
      Omit<
        Extract<AgentEditorToolCall, { name: "motion.style.upsert" }>["arguments"],
        "expectedRevision" | "fencingToken"
      > & { kind: "motion.style.upsert" })
  | (EditorToolCommandBase &
      Omit<
        Extract<AgentEditorToolCall, { name: "motion.preset.apply" }>["arguments"],
        "expectedRevision" | "fencingToken"
      > & { kind: "motion.preset.apply" })
  | (EditorToolCommandBase &
      Omit<
        Extract<AgentEditorToolCall, { name: "motion.rule.delete" }>["arguments"],
        "expectedRevision" | "fencingToken"
      > & { kind: "motion.rule.delete" })
  | (EditorToolCommandBase & {
      kind: "motion.preset.save";
      sourceNodeId: string;
      name: string;
      entryKind: "preset" | "template";
    })
  | (EditorToolCommandBase &
      Omit<
        Extract<AgentEditorToolCall, { name: "motion.batch.apply" }>["arguments"],
        "expectedRevision" | "fencingToken"
      > & { kind: "motion.batch.apply" })
  | (EditorToolCommandBase &
      Omit<
        Extract<AgentEditorToolCall, { name: "motion.sequence.apply" }>["arguments"],
        "expectedRevision" | "fencingToken"
      > & { kind: "motion.sequence.apply" })
  | (EditorToolCommandBase &
      Omit<
        Extract<AgentEditorToolCall, { name: "motion.scenario.save" }>["arguments"],
        "expectedRevision" | "fencingToken"
      > & { kind: "motion.scenario.save" });

export type EditorToolCommandResult =
  | {
      status: "changed";
      output?: EditorToolCommandOutput;
    }
  | { status: "no-op"; output?: EditorToolCommandOutput }
  | {
      status: "failed";
      reason: string;
      message: string;
      domainError?: EditorToolCommandDomainError;
    };

export type EditorToolMotionInspectObservation = Omit<MotionInspectResultData, "documentRevision">;
export type EditorToolMotionRuleObservation = MotionRulesFindResultData["items"][number];
export type EditorToolMotionRulesQuery = NonNullable<
  Extract<AgentEditorToolCall, { name: "motion.rules.find" }>["arguments"]["query"]
>;
export type EditorToolMotionFieldsQuery = {
  nodeId?: string;
  connectionId?: string;
  deviceId?: string;
  includeConnections?: boolean;
};
export type EditorToolMotionFieldsObservation = Omit<
  MotionFieldsListResultData,
  "documentRevision" | "total" | "nextCursor"
>;
export type EditorToolMotionTemplatesQuery = Omit<
  Extract<AgentEditorToolCall, { name: "motion.templates.list" }>["arguments"],
  "cursor" | "limit"
>;
export type EditorToolMotionTemplatesObservation = Omit<
  MotionTemplatesListResultData,
  "documentRevision" | "total" | "nextCursor"
>;
export type EditorToolMotionBatchPreviewQuery = Extract<
  AgentEditorToolCall,
  { name: "motion.batch.preview" }
>["arguments"] & {
  selectedNodeIds?: readonly string[];
};
export type EditorToolMotionBatchPreviewObservation = Omit<
  MotionBatchPreviewResultData,
  "documentRevision"
>;
export type EditorToolMotionBatchPreviewResult =
  | { ok: true; summary: string; data: EditorToolMotionBatchPreviewObservation }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: EditorToolCommandDomainError;
    };

export type EditorToolMotionScenarioPreviewQuery = Extract<
  AgentEditorToolCall,
  { name: "motion.scenario.preview" }
>["arguments"]["plan"];
export type EditorToolMotionScenarioPreviewObservation = Omit<
  MotionScenarioPreviewResultData,
  "documentRevision"
>;
export type EditorToolMotionScenarioPreviewResult =
  | { ok: true; summary: string; data: EditorToolMotionScenarioPreviewObservation }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: EditorToolCommandDomainError;
    };

export type EditorToolMotionAuditQuery = Extract<
  AgentEditorToolCall,
  { name: "motion.audit" }
>["arguments"];
export type EditorToolMotionAuditObservation = Omit<MotionAuditResultData, "documentRevision">;
export type EditorToolMotionAuditResult =
  | { ok: true; summary: string; data: EditorToolMotionAuditObservation }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: EditorToolCommandDomainError;
    };

export interface EditorToolMotionPort {
  inspectNode(nodeId: string): EditorToolMotionInspectObservation | null;
  findRules(query: EditorToolMotionRulesQuery): readonly EditorToolMotionRuleObservation[];
  listFields(input: EditorToolMotionFieldsQuery): EditorToolMotionFieldsObservation;
  listTemplates(filter: EditorToolMotionTemplatesQuery): EditorToolMotionTemplatesObservation;
  previewBatch?(input: EditorToolMotionBatchPreviewQuery): EditorToolMotionBatchPreviewResult;
  previewScenario?(
    input: EditorToolMotionScenarioPreviewQuery,
  ): EditorToolMotionScenarioPreviewResult;
  audit?(input: EditorToolMotionAuditQuery): EditorToolMotionAuditResult;
}

export interface EditorToolPort<TDocument = unknown> {
  getSnapshot(): EditorToolSnapshot;
  canWrite?(): boolean;
  motion?: EditorToolMotionPort;
  executeCommand(command: EditorToolCommand): EditorToolCommandResult;
  breakHistoryMerge(): void;
  exportDocument(): TDocument;
  restoreDocument(document: TDocument): boolean;
  rollbackLatestBatchEntry(batchId: string): boolean;
  canUndoBatch(batchId: string): boolean;
  undoBatch(batchId: string): boolean;
  showHighlights(request: AgentHighlightRequest): void;
  clearHighlights(): void;
}

export interface AgentClientToolExecutionContext {
  batchId?: string;
}

export interface AgentClientToolPort<TDocument = unknown> {
  execute(
    candidate: AgentEditorToolCall,
    context?: AgentClientToolExecutionContext,
  ): AgentEditorToolResult;
  canWrite?(): boolean;
  getDocumentRevision?(): number;
  getDocumentNodeCount(): number;
  exportDocument?(): TDocument;
  restoreDocument?(document: TDocument): boolean;
  rollbackLatestBatchEntry?(batchId: string): boolean;
  canUndoBatch?(batchId: string): boolean;
  undoBatch?(batchId: string): boolean;
  clearHighlights(): void;
}

export type EditorToolExecutorPort<TDocument = unknown> = AgentClientToolPort<TDocument>;
