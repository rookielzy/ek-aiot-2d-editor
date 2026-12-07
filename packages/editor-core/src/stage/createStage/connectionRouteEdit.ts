import Konva from "konva";

import { allocateCommandIdentity } from "../../commands/contentCommandSupport";
import {
  canEndTopologyConnection,
  canStartTopologyConnection,
  haveCompatibleConnectionCategories,
  haveCompatibleConnectionMedia,
  isTopologyPortOccupied,
  type TopologyConnectionPortAvailability,
} from "../../commands/topologyCompatibility";
import { projectConnectionPortPose } from "../../geometry/connectionPortProjection";
import type {
  ConnectionPort,
  NodeInstance,
  PipePoint,
  TopologicalConnection,
  TopologicalConnectionEndpoint,
} from "../../types/schema";
import { EditorMode, type EditorMode as EditorModeValue } from "../../types/interaction";
import { getNearestPolylineSegment } from "../pipeVertexEdit";
import type { NodeRenderRef, StageUiTheme } from "../types";
import type { ConnectionPortOverlaysHandle } from "./connectionPortOverlays";
import type {
  ConnectionRouteWaypointsCommitPayload,
  TopologyReconnectCommitPayload,
} from "./publicTypes";

type HandleKind = "source" | "target" | "waypoint";

interface HandleDescriptor {
  kind: HandleKind;
  waypointIndex?: number;
}

interface RouteContext {
  node: NodeInstance;
  render: NodeRenderRef;
  connection: TopologicalConnection;
  pointsWorld: PipePoint[];
}

interface DragState {
  context: RouteContext;
  descriptor: HandleDescriptor;
  startWaypoints: ConnectionRouteWaypointsCommitPayload["waypoints"];
  pointerWorld: PipePoint;
}

export interface ConnectionRouteEditHandle {
  getHandles(): readonly Konva.Circle[];
  applyHandleScale(): void;
  applyHandleTheme(): void;
  syncHandles(): void;
  hasDrag(): boolean;
  restoreDrag(): void;
  discardDrag(): void;
  startDragFromHit(input: { hit: Konva.Node | null; pointerWorld: PipePoint }): boolean;
  updateDrag(input: { pointerWorld: PipePoint; shiftKey?: boolean }): void;
  commitDrag(input: { pointerWorld: PipePoint | null; shiftKey?: boolean }): void;
  onDoubleClickWorld(input: { hit: Konva.Node | null; pointerWorld: PipePoint }): boolean;
}

function endpointEquals(
  left: TopologicalConnectionEndpoint,
  right: TopologicalConnectionEndpoint,
): boolean {
  return left.nodeId === right.nodeId && left.portId === right.portId;
}

function routePointsWorld(node: NodeInstance): PipePoint[] | null {
  if (node.geometryData?.kind !== "connection_route") return null;
  const radians = (node.visual.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return node.geometryData.points.map((point) => {
    const x = point.x * node.visual.scaleX;
    const y = point.y * node.visual.scaleY;
    return {
      x: node.visual.x + x * cos - y * sin,
      y: node.visual.y + x * sin + y * cos,
    };
  });
}

function resolvePort(
  nodes: ReadonlyMap<string, NodeInstance>,
  endpoint: TopologicalConnectionEndpoint,
): { node: NodeInstance; port: ConnectionPort } | null {
  const node = nodes.get(endpoint.nodeId);
  const port = node?.connectionPorts?.find((candidate) => candidate.id === endpoint.portId);
  return node && port ? { node, port } : null;
}

export function createConnectionRouteEdit(params: {
  worldGroup: Konva.Group;
  worldLayer: Konva.Layer;
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  connectionPortOverlays: ConnectionPortOverlaysHandle;
  getTopologicalConnections: () => readonly TopologicalConnection[];
  getMode: () => EditorModeValue;
  getSelectedNodeIds: () => string[];
  isInteractionSuppressed?: () => boolean;
  getUiTheme: () => StageUiTheme;
  handleRadius: number;
  onReconnectCommit?: (payload: TopologyReconnectCommitPayload) => void;
  onWaypointsCommit?: (payload: ConnectionRouteWaypointsCommitPayload) => void;
}): ConnectionRouteEditHandle {
  const handles: Konva.Circle[] = [];
  const descriptors: HandleDescriptor[] = [];
  let handleNodeId: string | null = null;
  let drag: DragState | null = null;

  const isInteractionSuppressed = () => params.isInteractionSuppressed?.() === true;

  function getSelectedContext(): RouteContext | null {
    const selected = params.getSelectedNodeIds();
    if (selected.length !== 1) return null;
    const node = params.nodeIdToNode.get(selected[0]!);
    if (
      !node ||
      node.type !== "connection_route" ||
      node.geometryData?.kind !== "connection_route"
    ) {
      return null;
    }
    const geometry = node.geometryData;
    const render = params.nodeIdToRender.get(node.id);
    const connection = params
      .getTopologicalConnections()
      .find(
        (candidate) => candidate.id === geometry.connectionId && candidate.routeNodeId === node.id,
      );
    const pointsWorld = routePointsWorld(node);
    return render && connection && pointsWorld && pointsWorld.length >= 2
      ? { node, render, connection, pointsWorld }
      : null;
  }

  function clearHandles(): void {
    for (const handle of handles) handle.destroy();
    handles.length = 0;
    descriptors.length = 0;
    handleNodeId = null;
  }

  function applyHandleScale(): void {
    const scale = params.worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale <= 0) return;
    for (const handle of handles) handle.scale({ x: 1 / scale, y: 1 / scale });
  }

  function applyHandleTheme(): void {
    const theme = params.getUiTheme();
    for (const handle of handles) {
      handle.fill(theme.overlaySurface);
      handle.stroke(theme.accent);
    }
  }

  function descriptorPosition(
    context: RouteContext,
    descriptor: HandleDescriptor,
  ): PipePoint | null {
    if (descriptor.kind === "source") return context.pointsWorld[0] ?? null;
    if (descriptor.kind === "target")
      return context.pointsWorld[context.pointsWorld.length - 1] ?? null;
    const geometry = context.node.geometryData;
    return geometry?.kind === "connection_route" && descriptor.waypointIndex !== undefined
      ? (geometry.waypoints[descriptor.waypointIndex]?.position ?? null)
      : null;
  }

  function syncHandles(): void {
    const context = getSelectedContext();
    if (params.getMode() !== EditorMode.EDIT || isInteractionSuppressed() || !context) {
      if (handles.length > 0) {
        clearHandles();
        params.worldLayer.batchDraw();
      }
      return;
    }
    const geometry = context.node.geometryData;
    if (geometry?.kind !== "connection_route") return;
    const nextDescriptors: HandleDescriptor[] = [
      { kind: "source" },
      ...geometry.waypoints.map((_waypoint, waypointIndex) => ({
        kind: "waypoint" as const,
        waypointIndex,
      })),
      { kind: "target" },
    ];
    const rebuild =
      handleNodeId !== context.node.id ||
      descriptors.length !== nextDescriptors.length ||
      nextDescriptors.some(
        (descriptor, index) =>
          descriptor.kind !== descriptors[index]?.kind ||
          descriptor.waypointIndex !== descriptors[index]?.waypointIndex,
      );
    if (rebuild) {
      clearHandles();
      handleNodeId = context.node.id;
      const theme = params.getUiTheme();
      for (const descriptor of nextDescriptors) {
        const position = descriptorPosition(context, descriptor);
        if (!position) continue;
        const handle = new Konva.Circle({
          ...position,
          radius: params.handleRadius,
          fill: theme.overlaySurface,
          stroke: theme.accent,
          strokeWidth: descriptor.kind === "waypoint" ? 2 : 3,
          listening: true,
          name: `connection-route-${descriptor.kind}-handle`,
        });
        handles.push(handle);
        descriptors.push(descriptor);
        params.worldGroup.add(handle);
      }
    } else {
      descriptors.forEach((descriptor, index) => {
        const position = descriptorPosition(context, descriptor);
        if (position) handles[index]?.position(position);
      });
    }
    applyHandleScale();
    params.worldLayer.batchDraw();
  }

  function resolveHandleHit(hit: Konva.Node | null): HandleDescriptor | null {
    let current = hit;
    while (current) {
      const index = handles.indexOf(current as Konva.Circle);
      if (index >= 0) return descriptors[index] ?? null;
      current = current.getParent();
    }
    return null;
  }

  function applyPreview(context: RouteContext, pointsWorld: readonly PipePoint[]): void {
    if (!(context.render.primaryShape instanceof Konva.Line) || pointsWorld.length < 2) return;
    context.render.group.position({ x: 0, y: 0 });
    context.render.group.rotation(0);
    context.render.group.scale({ x: 1, y: 1 });
    context.render.primaryShape.points(pointsWorld.flatMap((point) => [point.x, point.y]));
    params.worldLayer.batchDraw();
  }

  function restoreContext(context: RouteContext): void {
    if (!(context.render.primaryShape instanceof Konva.Line)) return;
    context.render.group.position({ x: context.node.visual.x, y: context.node.visual.y });
    context.render.group.rotation(context.node.visual.rotation);
    context.render.group.scale({ x: context.node.visual.scaleX, y: context.node.visual.scaleY });
    context.render.primaryShape.points(
      context.node.geometryData?.kind === "connection_route"
        ? context.node.geometryData.points.flatMap((point) => [point.x, point.y])
        : [],
    );
    params.worldLayer.batchDraw();
  }

  function classifyCandidate(
    context: RouteContext,
    endpoint: "source" | "target",
    candidate: { node: NodeInstance; port: ConnectionPort },
  ): TopologyConnectionPortAvailability {
    const replacement = { nodeId: candidate.node.id, portId: candidate.port.id };
    const fixedEndpoint = context.connection[endpoint === "source" ? "target" : "source"];
    if (endpointEquals(replacement, fixedEndpoint)) return "occupied";
    const otherConnections = params
      .getTopologicalConnections()
      .filter((connection) => connection.id !== context.connection.id);
    if (isTopologyPortOccupied(otherConnections, replacement)) return "occupied";
    const fixed = resolvePort(params.nodeIdToNode, fixedEndpoint);
    if (!fixed) return "invalid-direction";
    const sourcePort = endpoint === "source" ? candidate.port : fixed.port;
    const targetPort = endpoint === "target" ? candidate.port : fixed.port;
    if (!canStartTopologyConnection(sourcePort) || !canEndTopologyConnection(targetPort)) {
      return "invalid-direction";
    }
    if (!haveCompatibleConnectionCategories(sourcePort, targetPort)) {
      return "incompatible-category";
    }
    if (!haveCompatibleConnectionMedia(sourcePort, targetPort)) return "incompatible-medium";
    return "available";
  }

  function showReconnectTargets(context: RouteContext, endpoint: "source" | "target"): void {
    params.connectionPortOverlays.setConnectionContext({
      targets: [...params.nodeIdToNode.values()].flatMap((node) =>
        (node.connectionPorts ?? []).map((port) => ({
          nodeId: node.id,
          portId: port.id,
          availability: classifyCandidate(context, endpoint, { node, port }),
        })),
      ),
    });
  }

  function previewDrag(active: DragState, pointerWorld: PipePoint): void {
    const points = active.context.pointsWorld.map((point) => ({ ...point }));
    if (active.descriptor.kind === "source") points[0] = { ...pointerWorld };
    else if (active.descriptor.kind === "target") points[points.length - 1] = { ...pointerWorld };
    else {
      const waypoints = active.startWaypoints.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      }));
      const index = active.descriptor.waypointIndex;
      if (index !== undefined && waypoints[index])
        waypoints[index] = { ...waypoints[index], position: { ...pointerWorld } };
      const first = active.context.pointsWorld[0];
      const last = active.context.pointsWorld[active.context.pointsWorld.length - 1];
      if (first && last)
        applyPreview(active.context, [first, ...waypoints.map((item) => item.position), last]);
      return;
    }
    applyPreview(active.context, points);
  }

  function startDragFromHit(input: { hit: Konva.Node | null; pointerWorld: PipePoint }): boolean {
    if (isInteractionSuppressed()) return false;
    const context = getSelectedContext();
    const descriptor = resolveHandleHit(input.hit);
    if (params.getMode() !== EditorMode.EDIT || !context || !descriptor) return false;
    const geometry = context.node.geometryData;
    if (geometry?.kind !== "connection_route") return false;
    drag = {
      context,
      descriptor,
      startWaypoints: geometry.waypoints.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      })),
      pointerWorld: { ...input.pointerWorld },
    };
    if (descriptor.kind !== "waypoint") showReconnectTargets(context, descriptor.kind);
    return true;
  }

  function updateDrag(input: { pointerWorld: PipePoint; shiftKey?: boolean }): void {
    if (isInteractionSuppressed()) {
      restoreDrag();
      return;
    }
    if (!drag) return;
    drag.pointerWorld = { ...input.pointerWorld };
    let previewPoint = input.pointerWorld;
    if (drag.descriptor.kind !== "waypoint") {
      const scale = Math.abs(params.worldGroup.scaleX());
      const hit = params.connectionPortOverlays.resolvePortAtWorldPoint(
        input.pointerWorld,
        scale > 0 && Number.isFinite(scale) ? 10 / scale : 10,
      );
      if (hit?.availability === "available") {
        const resolved = resolvePort(params.nodeIdToNode, hit);
        if (resolved)
          previewPoint = projectConnectionPortPose(resolved.port, resolved.node.visual).position;
      }
    }
    previewDrag(drag, previewPoint);
  }

  function restoreDrag(): void {
    const active = drag;
    if (!active) return;
    drag = null;
    params.connectionPortOverlays.setConnectionContext(null);
    restoreContext(active.context);
    syncHandles();
  }

  function discardDrag(): void {
    if (!drag) return;
    drag = null;
    params.connectionPortOverlays.setConnectionContext(null);
  }

  function commitDrag(input: { pointerWorld: PipePoint | null; shiftKey?: boolean }): void {
    if (isInteractionSuppressed()) {
      restoreDrag();
      return;
    }
    const active = drag;
    if (!active) return;
    drag = null;
    if (!input.pointerWorld) {
      params.connectionPortOverlays.setConnectionContext(null);
      restoreContext(active.context);
      return;
    }
    if (active.descriptor.kind === "waypoint") {
      params.connectionPortOverlays.setConnectionContext(null);
      const index = active.descriptor.waypointIndex;
      const geometry = active.context.node.geometryData;
      if (
        index === undefined ||
        geometry?.kind !== "connection_route" ||
        !params.onWaypointsCommit
      ) {
        restoreContext(active.context);
        return;
      }
      const waypoints = active.startWaypoints.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      }));
      const previous = waypoints[index];
      if (
        !previous ||
        (previous.position.x === input.pointerWorld.x &&
          previous.position.y === input.pointerWorld.y)
      ) {
        restoreContext(active.context);
        return;
      }
      waypoints[index] = { ...previous, position: { ...input.pointerWorld } };
      try {
        params.onWaypointsCommit({
          connectionId: active.context.connection.id,
          routeMode: geometry.mode,
          waypoints,
        });
      } catch {
        restoreContext(active.context);
      }
      return;
    }
    const scale = Math.abs(params.worldGroup.scaleX());
    const hit = params.connectionPortOverlays.resolvePortAtWorldPoint(
      input.pointerWorld,
      scale > 0 && Number.isFinite(scale) ? 10 / scale : 10,
    );
    params.connectionPortOverlays.setConnectionContext(null);
    if (!hit || hit.availability !== "available" || !params.onReconnectCommit) {
      restoreContext(active.context);
      return;
    }
    try {
      params.onReconnectCommit({
        connectionId: active.context.connection.id,
        endpoint: active.descriptor.kind,
        replacement: { nodeId: hit.nodeId, portId: hit.portId },
      });
    } catch {
      restoreContext(active.context);
    }
  }

  function onDoubleClickWorld(input: { hit: Konva.Node | null; pointerWorld: PipePoint }): boolean {
    if (isInteractionSuppressed()) return false;
    const context = getSelectedContext();
    const geometry = context?.node.geometryData;
    if (!context || geometry?.kind !== "connection_route" || !params.onWaypointsCommit)
      return false;
    const descriptor = resolveHandleHit(input.hit);
    if (descriptor?.kind === "waypoint" && descriptor.waypointIndex !== undefined) {
      const waypoints = geometry.waypoints.filter(
        (_waypoint, index) => index !== descriptor.waypointIndex,
      );
      params.onWaypointsCommit({
        connectionId: context.connection.id,
        routeMode: geometry.mode,
        waypoints,
      });
      return true;
    }
    const nodeHit = (() => {
      let current = input.hit;
      while (current) {
        if (current === context.render.group || current === context.render.primaryShape)
          return true;
        current = current.getParent();
      }
      return false;
    })();
    if (!nodeHit) return false;
    const scale = Math.abs(params.worldGroup.scaleX());
    const nearest = getNearestPolylineSegment({
      points: context.pointsWorld,
      pointer: input.pointerWorld,
      thresholdWorld: scale > 0 && Number.isFinite(scale) ? 10 / scale : 10,
    });
    if (!nearest) return false;
    const waypointRouteIndices = geometry.waypoints.map((waypoint) =>
      context.pointsWorld.findIndex(
        (point) =>
          Math.abs(point.x - waypoint.position.x) <= 0.001 &&
          Math.abs(point.y - waypoint.position.y) <= 0.001,
      ),
    );
    const insertionIndex = waypointRouteIndices.filter(
      (pointIndex) => pointIndex >= 0 && pointIndex <= nearest.index,
    ).length;
    const waypoints = geometry.waypoints.map((waypoint) => ({
      id: waypoint.id,
      position: { ...waypoint.position },
    }));
    waypoints.splice(insertionIndex, 0, {
      id: allocateCommandIdentity("Waypoint ID"),
      position: { ...nearest.projected },
    });
    params.onWaypointsCommit({
      connectionId: context.connection.id,
      routeMode: geometry.mode,
      waypoints,
    });
    return true;
  }

  return {
    getHandles: () => handles,
    applyHandleScale,
    applyHandleTheme,
    syncHandles,
    hasDrag: () => drag !== null,
    restoreDrag,
    discardDrag,
    startDragFromHit,
    updateDrag,
    commitDrag,
    onDoubleClickWorld,
  };
}
