import type Konva from "konva";

import { classifyTopologyConnectionPort } from "../../commands/topologyCompatibility";
import { projectConnectionPortPose } from "../../geometry/connectionPortProjection";
import type {
  ConnectionPort,
  NodeInstance,
  PipePoint,
  TopologicalConnection,
  TopologicalConnectionEndpoint,
} from "../../types/schema";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../types/interaction";
import type { ConnectionPortOverlaysHandle } from "./connectionPortOverlays";
import type { CreateTopologyConnectionCommitPayload } from "./publicTypes";

interface ResolvedPort {
  node: NodeInstance;
  port: ConnectionPort;
}

export interface TopologyConnectionDraftHandle {
  activate(): void;
  isVisible(): boolean;
  hasSource(): boolean;
  onPointerDownWorld(point: PipePoint): void;
  onPointerMoveWorld(point: PipePoint): void;
  refresh(): void;
  cancel(): void;
  clear(): void;
}

export function createTopologyConnectionDraft(params: {
  previewLine: Konva.Line;
  connectionPortOverlays: ConnectionPortOverlaysHandle;
  nodeIdToNode: ReadonlyMap<string, NodeInstance>;
  getTopologicalConnections: () => readonly TopologicalConnection[];
  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  getWorldScale: () => number;
  requestWorldDraw: () => void;
  requestToolChange: (tool: EditorToolValue) => boolean;
  onCommit?: (payload: CreateTopologyConnectionCommitPayload) => void;
}): TopologyConnectionDraftHandle {
  let active = false;
  let sourceEndpoint: TopologicalConnectionEndpoint | null = null;
  let pointerWorld: PipePoint | null = null;

  function resolvePort(endpoint: TopologicalConnectionEndpoint): ResolvedPort | null {
    const node = params.nodeIdToNode.get(endpoint.nodeId);
    const port = node?.connectionPorts?.find((candidate) => candidate.id === endpoint.portId);
    return node && port ? { node, port } : null;
  }

  function getSource(): ResolvedPort | null {
    return sourceEndpoint ? resolvePort(sourceEndpoint) : null;
  }

  function connectionTargets() {
    const source = getSource() ?? undefined;
    const connections = params.getTopologicalConnections();
    return [...params.nodeIdToNode.values()].flatMap((node) =>
      (node.connectionPorts ?? []).map((port) => ({
        nodeId: node.id,
        portId: port.id,
        availability: classifyTopologyConnectionPort({
          candidate: { node, port },
          connections,
          ...(source ? { source } : {}),
        }),
      })),
    );
  }

  function renderPreview(target: PipePoint): void {
    const source = getSource();
    if (!source) {
      params.previewLine.points([]);
      params.previewLine.visible(false);
      params.requestWorldDraw();
      return;
    }
    const start = projectConnectionPortPose(source.port, source.node.visual).position;
    const points = [start.x, start.y];
    if (start.x !== target.x && start.y !== target.y) points.push(target.x, start.y);
    points.push(target.x, target.y);
    params.previewLine.points(points);
    params.previewLine.visible(true);
    params.requestWorldDraw();
  }

  function activate(): void {
    if (params.getMode() !== EditorMode.EDIT || params.getTool() !== EditorTool.CONNECT_TOPOLOGY) {
      clear();
      return;
    }
    active = true;
    sourceEndpoint = null;
    pointerWorld = null;
    params.previewLine.points([]);
    params.previewLine.visible(false);
    params.connectionPortOverlays.setConnectionContext({ targets: connectionTargets() });
    params.requestWorldDraw();
  }

  function clear(): void {
    active = false;
    sourceEndpoint = null;
    pointerWorld = null;
    params.previewLine.points([]);
    params.previewLine.visible(false);
    params.connectionPortOverlays.setConnectionContext(null);
    params.requestWorldDraw();
  }

  function cancel(): void {
    clear();
    try {
      params.requestToolChange(EditorTool.SELECT);
    } catch {
      // The draft is already restored even if the host rejects the tool request.
    }
  }

  function resolveHit(point: PipePoint) {
    const scale = Math.abs(params.getWorldScale());
    const radius = scale > 0 && Number.isFinite(scale) ? 10 / scale : 10;
    return params.connectionPortOverlays.resolvePortAtWorldPoint(point, radius);
  }

  function onPointerDownWorld(point: PipePoint): void {
    if (!active || params.getTool() !== EditorTool.CONNECT_TOPOLOGY) return;
    const hit = resolveHit(point);
    if (!hit || hit.availability !== "available") {
      cancel();
      return;
    }

    if (!sourceEndpoint) {
      sourceEndpoint = { nodeId: hit.nodeId, portId: hit.portId };
      pointerWorld = { ...point };
      params.connectionPortOverlays.setConnectionContext({ targets: connectionTargets() });
      const source = getSource();
      if (!source) {
        cancel();
        return;
      }
      renderPreview(projectConnectionPortPose(source.port, source.node.visual).position);
      return;
    }

    const payload: CreateTopologyConnectionCommitPayload = {
      source: { ...sourceEndpoint },
      target: { nodeId: hit.nodeId, portId: hit.portId },
      routeMode: "orthogonal",
      waypoints: [],
    };
    clear();
    try {
      params.requestToolChange(EditorTool.SELECT);
      params.onCommit?.(payload);
    } catch {
      // Callback failures must not resurrect a disposable canvas preview.
    }
  }

  function onPointerMoveWorld(point: PipePoint): void {
    if (!active || !sourceEndpoint || params.getTool() !== EditorTool.CONNECT_TOPOLOGY) return;
    pointerWorld = { ...point };
    const hit = resolveHit(point);
    if (hit?.availability === "available") {
      const target = resolvePort(hit);
      if (target) {
        renderPreview(projectConnectionPortPose(target.port, target.node.visual).position);
        return;
      }
    }
    renderPreview(pointerWorld);
  }

  function refresh(): void {
    if (!active || params.getTool() !== EditorTool.CONNECT_TOPOLOGY) return;
    if (sourceEndpoint && !getSource()) {
      cancel();
      return;
    }
    params.connectionPortOverlays.setConnectionContext({ targets: connectionTargets() });
    if (sourceEndpoint && pointerWorld) onPointerMoveWorld(pointerWorld);
  }

  return {
    activate,
    isVisible: () => active,
    hasSource: () => sourceEndpoint !== null,
    onPointerDownWorld,
    onPointerMoveWorld,
    refresh,
    cancel,
    clear,
  };
}
