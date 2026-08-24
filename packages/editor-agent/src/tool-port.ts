import type { AgentEditorToolCall, AgentEditorToolResult } from "@ek-aiot/agent-protocol";

export interface AgentHighlightCandidate {
  candidateId: string;
  targetId: string;
  label: string;
}

export interface AgentHighlightRequest {
  toolCallId: string;
  documentRevision: number;
  candidates: readonly AgentHighlightCandidate[];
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
  runtimeStyle?: unknown;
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
    });

export type EditorToolCommandResult =
  | {
      status: "changed";
      output?: { nodeId?: string; pipeId?: string; nodeIds?: readonly string[] };
    }
  | { status: "no-op" }
  | { status: "failed"; reason: string; message: string };

export interface EditorToolPort<TDocument = unknown> {
  getSnapshot(): EditorToolSnapshot;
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
  getDocumentRevision?(): number;
  getDocumentNodeCount(): number;
  exportDocument?(): TDocument;
  restoreDocument?(document: TDocument): boolean;
  rollbackLatestBatchEntry?(batchId: string): boolean;
  canUndoBatch?(batchId: string): boolean;
  undoBatch?(batchId: string): boolean;
  clearHighlights(): void;
}
