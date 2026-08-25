import Konva from "konva";

import {
  previewConnectionRouteForPortGeometry,
  type ConnectionPortGeometryRoutePreviewResult,
} from "../../commands/topologyCommands";
import { projectConnectionPortPose } from "../../geometry/connectionPortProjection";
import type { ConnectionPort, NodeInstance, TopologicalConnection } from "../../types/schema";
import type { PipePoint } from "../../types/schema";
import type { StageUiTheme } from "../types";
import type {
  ConnectionPortClarificationCandidate,
  ConnectionPortEditTarget,
  ConnectionPortOverlayContext,
  ConnectionPortOverlayTarget,
} from "./publicTypes";

const DIRECTION_LENGTH = 18;

interface VisiblePort {
  node: NodeInstance;
  port: ConnectionPort;
  availability: NonNullable<ConnectionPortOverlayTarget["availability"]>;
  label?: string;
  selected: boolean;
  showDetails: boolean;
  draft: boolean;
}

function supportsGeometryEditing(availability: VisiblePort["availability"]): boolean {
  return (
    availability === "available" || availability === "occupied" || availability === "invalid-route"
  );
}

export interface ConnectionPortOverlaysHandle {
  setSelection(nodeIds: readonly string[]): void;
  setConnectionContext(context: ConnectionPortOverlayContext | null): void;
  setClarificationCandidates(
    candidates: readonly ConnectionPortClarificationCandidate[] | null,
  ): void;
  setEditTarget(target: ConnectionPortEditTarget | null): void;
  setHoveredPort(target: { nodeId: string; portId: string } | null): void;
  refresh(): void;
  resolvePortAtWorldPoint(
    point: { x: number; y: number },
    radius: number,
  ): { nodeId: string; portId: string; availability: VisiblePort["availability"] } | null;
  resolveEditHandleAtWorldPoint(
    point: PipePoint,
    radius: number,
  ): { nodeId: string; portId: string; kind: "position" | "outward" } | null;
  setGeometryPreview(
    preview: { nodeId: string; portId: string; position?: PipePoint; outward?: PipePoint } | null,
  ): ConnectionPortGeometryRoutePreviewResult | null;
  clear(): void;
}

export function createConnectionPortOverlays(params: {
  group: Konva.Group;
  worldLayer: Konva.Layer;
  nodeIdToNode: ReadonlyMap<string, NodeInstance>;
  getUiTheme: () => StageUiTheme;
  getWorldScale?: () => number;
  isPortOccupied?: (nodeId: string, portId: string) => boolean;
  getTopologicalConnections?: () => readonly TopologicalConnection[];
}): ConnectionPortOverlaysHandle {
  let selectedNodeIds: readonly string[] = [];
  let connectionContext: ConnectionPortOverlayContext | null = null;
  let clarificationCandidates: readonly ConnectionPortClarificationCandidate[] = [];
  let editTarget: ConnectionPortEditTarget | null = null;
  let hoveredPort: { nodeId: string; portId: string } | null = null;
  let geometryPreview: {
    nodeId: string;
    portId: string;
    position?: PipePoint;
    outward?: PipePoint;
  } | null = null;
  let routePreview: ConnectionPortGeometryRoutePreviewResult | null = null;

  function collectNodePorts(
    target: ConnectionPortOverlayTarget,
    visiblePorts: Map<string, VisiblePort>,
    presentation: { selected?: boolean; showDetails?: boolean } = {},
  ): void {
    const node = params.nodeIdToNode.get(target.nodeId);
    if (!node?.visual.visible || !node.connectionPorts?.length) return;
    for (const canonicalPort of node.connectionPorts) {
      const port =
        geometryPreview?.nodeId === node.id && geometryPreview.portId === canonicalPort.id
          ? {
              ...canonicalPort,
              ...(geometryPreview.position ? { position: geometryPreview.position } : {}),
              ...(geometryPreview.outward ? { outward: geometryPreview.outward } : {}),
            }
          : canonicalPort;
      if (target.portId && target.portId !== port.id) continue;
      visiblePorts.set(`${node.id}\u0000${port.id}`, {
        node,
        port,
        availability:
          routePreview?.status === "invalid" &&
          geometryPreview?.nodeId === node.id &&
          geometryPreview.portId === port.id
            ? "invalid-route"
            : (target.availability ?? "available"),
        ...(target.label === undefined ? {} : { label: target.label }),
        selected: presentation.selected === true,
        showDetails: presentation.showDetails !== false,
        draft: false,
      });
    }
  }

  function collectVisiblePorts(): VisiblePort[] {
    const visiblePorts = new Map<string, VisiblePort>();
    for (const nodeId of selectedNodeIds) collectNodePorts({ nodeId }, visiblePorts);
    for (const target of connectionContext?.targets ?? []) collectNodePorts(target, visiblePorts);
    for (const candidate of clarificationCandidates) {
      collectNodePorts(
        {
          nodeId: candidate.nodeId,
          portId: candidate.portId,
          label: candidate.label,
          availability: candidate.availability,
        },
        visiblePorts,
      );
    }
    if (editTarget) {
      const node = params.nodeIdToNode.get(editTarget.nodeId);
      for (const port of node?.connectionPorts ?? []) {
        collectNodePorts(
          {
            nodeId: editTarget.nodeId,
            portId: port.id,
            availability: params.isPortOccupied?.(editTarget.nodeId, port.id)
              ? "occupied"
              : "available",
          },
          visiblePorts,
          {
            selected: port.id === editTarget.selectedPortId,
            showDetails:
              port.id === editTarget.selectedPortId ||
              (hoveredPort?.nodeId === editTarget.nodeId && hoveredPort.portId === port.id),
          },
        );
      }
      if (node && typeof editTarget.placement === "object") {
        visiblePorts.set(`${node.id}\u0000__draft__`, {
          node,
          port: {
            id: "__draft__",
            name: "",
            role: "bidirectional",
            category: "process-piping",
            position: { ...editTarget.placement.position },
            outward: { ...editTarget.placement.outward },
          },
          availability: "available",
          selected: true,
          showDetails: false,
          draft: true,
        });
      }
    }
    return [...visiblePorts.values()];
  }

  function formatDetails(item: VisiblePort): string {
    return [
      ...(item.label === undefined ? [] : [item.label]),
      item.port.name,
      `role: ${item.port.role}`,
      `category: ${item.port.category}`,
      `medium: ${item.port.medium ?? "any"}`,
      item.availability,
    ].join(" | ");
  }

  function renderPort(item: VisiblePort, detailStackIndex = 0): void {
    const pose = projectConnectionPortPose(item.port, item.node.visual);
    const theme = params.getUiTheme();
    const unavailable = item.availability !== "available";
    const worldScale = Math.abs(params.getWorldScale?.() ?? 1);
    const screenUnit = worldScale > 0 && Number.isFinite(worldScale) ? 1 / worldScale : 1;
    const color =
      item.availability === "available"
        ? theme.accent
        : item.availability === "occupied"
          ? theme.borderMuted
          : item.availability === "invalid-direction"
            ? theme.warning
            : item.availability === "invalid-route"
              ? theme.warning
              : item.availability === "incompatible-category"
                ? "#dc2626"
                : "#7c3aed";
    const directionEnd = {
      x: pose.position.x + pose.direction.x * DIRECTION_LENGTH * screenUnit,
      y: pose.position.y + pose.direction.y * DIRECTION_LENGTH * screenUnit,
    };
    const direction = new Konva.Line({
      name: "connection-port-direction",
      points: [pose.position.x, pose.position.y, directionEnd.x, directionEnd.y],
      stroke: color,
      strokeWidth: 2,
      strokeScaleEnabled: false,
      listening: false,
      opacity: unavailable ? 0.55 : 1,
    });
    const marker = new Konva.Circle({
      name: "connection-port-marker",
      x: pose.position.x,
      y: pose.position.y,
      radius: 6 * screenUnit,
      fill: theme.overlaySurface,
      stroke: color,
      strokeWidth: 2,
      strokeScaleEnabled: false,
      listening: false,
      opacity: unavailable ? 0.55 : 1,
    });
    marker.setAttrs({
      "data-node-id": item.node.id,
      "data-port-id": item.port.id,
      "data-availability": item.availability,
      "data-selected": item.selected,
      "data-draft": item.draft || undefined,
    });
    if (item.label !== undefined) marker.setAttr("data-label", item.label);

    const directionHandle =
      item.selected && !item.draft && supportsGeometryEditing(item.availability)
        ? new Konva.Circle({
            name: "connection-port-direction-handle",
            x: directionEnd.x,
            y: directionEnd.y,
            radius: 5 * screenUnit,
            fill: theme.overlaySurface,
            stroke: color,
            strokeWidth: 2,
            strokeScaleEnabled: false,
            listening: false,
          })
        : null;
    directionHandle?.setAttrs({
      "data-node-id": item.node.id,
      "data-port-id": item.port.id,
      "data-handle-kind": "outward",
    });

    if (!item.showDetails) {
      params.group.add(direction, marker);
      if (directionHandle) params.group.add(directionHandle);
      return;
    }
    const details = new Konva.Label({
      x: directionEnd.x + pose.direction.x * 4 * screenUnit,
      y: directionEnd.y + pose.direction.y * 4 * screenUnit + detailStackIndex * 28 * screenUnit,
      listening: false,
      scaleX: screenUnit,
      scaleY: screenUnit,
    });
    details.add(
      new Konva.Tag({
        fill: theme.overlaySurface,
        stroke: color,
        strokeWidth: 1,
        cornerRadius: 3,
      }),
    );
    details.add(
      new Konva.Text({
        name: "connection-port-details",
        text: formatDetails(item),
        fill: theme.overlayText,
        fontSize: 12,
        padding: 5,
      }),
    );
    params.group.add(direction, marker);
    if (directionHandle) params.group.add(directionHandle);
    params.group.add(details);
  }

  function renderRoutePreview(): void {
    if (!routePreview || routePreview.status === "unoccupied") return;
    const valid = routePreview.status === "valid";
    const line = new Konva.Line({
      name: "connection-port-route-preview",
      points: routePreview.points.flatMap((point) => [point.x, point.y]),
      stroke: valid ? params.getUiTheme().accent : params.getUiTheme().warning,
      strokeWidth: 5,
      strokeScaleEnabled: false,
      lineJoin: "round",
      lineCap: "round",
      dash: valid ? [] : [6, 4],
      opacity: 0.9,
      listening: false,
    });
    line.setAttr("data-route-valid", valid);
    line.setAttr("data-connection-id", routePreview.connectionId);
    line.setAttr("data-route-node-id", routePreview.routeNodeId);
    params.group.add(line);
  }

  function refresh(): void {
    params.group.destroyChildren();
    renderRoutePreview();
    const detailStacks = new Map<string, number>();
    for (const item of collectVisiblePorts()) {
      const pose = projectConnectionPortPose(item.port, item.node.visual);
      const detailKey = `${pose.position.x}:${pose.position.y}:${pose.direction.x}:${pose.direction.y}`;
      const detailStackIndex = item.showDetails ? (detailStacks.get(detailKey) ?? 0) : 0;
      if (item.showDetails) detailStacks.set(detailKey, detailStackIndex + 1);
      renderPort(item, detailStackIndex);
    }
    params.worldLayer.batchDraw();
  }

  function setSelection(nodeIds: readonly string[]): void {
    selectedNodeIds = [...new Set(nodeIds)];
    refresh();
  }

  function setConnectionContext(context: ConnectionPortOverlayContext | null): void {
    connectionContext = context
      ? { targets: context.targets.map((target) => ({ ...target })) }
      : null;
    refresh();
  }

  function setClarificationCandidates(
    candidates: readonly ConnectionPortClarificationCandidate[] | null,
  ): void {
    clarificationCandidates = candidates?.map((candidate) => ({ ...candidate })) ?? [];
    refresh();
  }

  function setEditTarget(target: ConnectionPortEditTarget | null): void {
    if (!target || target.nodeId !== editTarget?.nodeId) hoveredPort = null;
    editTarget = target ? { ...target } : null;
    geometryPreview = null;
    routePreview = null;
    refresh();
  }

  function setHoveredPort(target: { nodeId: string; portId: string } | null): void {
    const nextTarget =
      target && target.nodeId === editTarget?.nodeId
        ? { nodeId: target.nodeId, portId: target.portId }
        : null;
    if (nextTarget?.nodeId === hoveredPort?.nodeId && nextTarget?.portId === hoveredPort?.portId) {
      return;
    }
    hoveredPort = nextTarget;
    refresh();
  }

  function setGeometryPreview(
    preview: { nodeId: string; portId: string; position?: PipePoint; outward?: PipePoint } | null,
  ): ConnectionPortGeometryRoutePreviewResult | null {
    geometryPreview = preview
      ? {
          ...preview,
          ...(preview.position ? { position: { ...preview.position } } : {}),
          ...(preview.outward ? { outward: { ...preview.outward } } : {}),
        }
      : null;
    routePreview = geometryPreview
      ? previewConnectionRouteForPortGeometry({
          nodes: [...params.nodeIdToNode.values()],
          topologicalConnections: params.getTopologicalConnections?.() ?? [],
          endpoint: { nodeId: geometryPreview.nodeId, portId: geometryPreview.portId },
          patch: geometryPreview,
        })
      : null;
    refresh();
    return routePreview;
  }

  function resolveEditHandleAtWorldPoint(
    point: PipePoint,
    radius: number,
  ): { nodeId: string; portId: string; kind: "position" | "outward" } | null {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(radius)) {
      return null;
    }
    const maximumDistance = Math.max(0, radius);
    for (const item of collectVisiblePorts()) {
      if (!item.selected || item.draft || !supportsGeometryEditing(item.availability)) continue;
      const pose = projectConnectionPortPose(item.port, item.node.visual);
      const worldScale = Math.abs(params.getWorldScale?.() ?? 1);
      const screenUnit = worldScale > 0 && Number.isFinite(worldScale) ? 1 / worldScale : 1;
      const directionEnd = {
        x: pose.position.x + pose.direction.x * DIRECTION_LENGTH * screenUnit,
        y: pose.position.y + pose.direction.y * DIRECTION_LENGTH * screenUnit,
      };
      if (Math.hypot(point.x - directionEnd.x, point.y - directionEnd.y) <= maximumDistance) {
        return { nodeId: item.node.id, portId: item.port.id, kind: "outward" };
      }
      if (Math.hypot(point.x - pose.position.x, point.y - pose.position.y) <= maximumDistance) {
        return { nodeId: item.node.id, portId: item.port.id, kind: "position" };
      }
    }
    return null;
  }

  function resolvePortAtWorldPoint(
    point: { x: number; y: number },
    radius: number,
  ): { nodeId: string; portId: string; availability: VisiblePort["availability"] } | null {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(radius)) {
      return null;
    }
    const maximumDistance = Math.max(0, radius);
    let nearest:
      | {
          nodeId: string;
          portId: string;
          availability: VisiblePort["availability"];
          distance: number;
        }
      | undefined;
    for (const item of collectVisiblePorts()) {
      if (item.draft) continue;
      const pose = projectConnectionPortPose(item.port, item.node.visual);
      const distance = Math.hypot(point.x - pose.position.x, point.y - pose.position.y);
      if (distance > maximumDistance || (nearest && nearest.distance <= distance)) continue;
      nearest = {
        nodeId: item.node.id,
        portId: item.port.id,
        availability: item.availability,
        distance,
      };
    }
    if (!nearest) return null;
    return {
      nodeId: nearest.nodeId,
      portId: nearest.portId,
      availability: nearest.availability,
    };
  }

  function clear(): void {
    selectedNodeIds = [];
    connectionContext = null;
    clarificationCandidates = [];
    editTarget = null;
    hoveredPort = null;
    geometryPreview = null;
    routePreview = null;
    params.group.destroyChildren();
    params.worldLayer.batchDraw();
  }

  return {
    setSelection,
    setConnectionContext,
    setClarificationCandidates,
    setEditTarget,
    setHoveredPort,
    refresh,
    resolvePortAtWorldPoint,
    resolveEditHandleAtWorldPoint,
    setGeometryPreview,
    clear,
  };
}
