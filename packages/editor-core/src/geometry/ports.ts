import type { MaterialPortDefinition, NodeInstance, PipePoint } from "../types/schema";

export type OrthogonalDirection = "left" | "right" | "up" | "down";

export type WorldRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type ResolvedNodePortWorldPoint = {
  readonly status: "resolved";
  readonly nodeId: string;
  readonly portId: string;
  readonly point: PipePoint;
  readonly exitDirection: OrthogonalDirection;
  readonly direction: MaterialPortDefinition["direction"];
  readonly medium: string;
  readonly role: string;
};

export type ResolveNodePortWorldPointResult =
  | ResolvedNodePortWorldPoint
  | {
      readonly status: "failed";
      readonly code: "PORT_NOT_FOUND";
      readonly nodeId: string;
      readonly portId: string;
    };

const COORDINATE_PRECISION = 1_000_000_000;

function canonicalCoordinate(value: number): number {
  const rounded = Math.round(value * COORDINATE_PRECISION) / COORDINATE_PRECISION;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function rotateVector(x: number, y: number, rotation: number): PipePoint {
  const radians = (rotation * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return {
    x: x * cosine - y * sine,
    y: x * sine + y * cosine,
  };
}

function resolveLocalExitVector(anchor: MaterialPortDefinition["anchor"]): PipePoint {
  const candidates = [
    { distance: anchor.x, x: -1, y: 0 },
    { distance: 1 - anchor.x, x: 1, y: 0 },
    { distance: anchor.y, x: 0, y: -1 },
    { distance: 1 - anchor.y, x: 0, y: 1 },
  ];
  candidates.sort((left, right) => left.distance - right.distance);
  const selected = candidates[0];
  return selected ? { x: selected.x, y: selected.y } : { x: 1, y: 0 };
}

function resolveWorldExitDirection(
  node: NodeInstance,
  anchor: MaterialPortDefinition["anchor"],
): OrthogonalDirection {
  const local = resolveLocalExitVector(anchor);
  const world = rotateVector(
    local.x * Math.sign(node.visual.scaleX || 1),
    local.y * Math.sign(node.visual.scaleY || 1),
    node.visual.rotation,
  );
  if (Math.abs(world.x) >= Math.abs(world.y)) return world.x < 0 ? "left" : "right";
  return world.y < 0 ? "up" : "down";
}

export function transformNodeLocalPointToWorld(node: NodeInstance, point: PipePoint): PipePoint {
  const scaledX = point.x * node.visual.scaleX;
  const scaledY = point.y * node.visual.scaleY;
  const rotated = rotateVector(scaledX, scaledY, node.visual.rotation);
  return {
    x: canonicalCoordinate(node.visual.x + rotated.x),
    y: canonicalCoordinate(node.visual.y + rotated.y),
  };
}

export function resolveNodeWorldBounds(node: NodeInstance): WorldRect {
  const corners = [
    transformNodeLocalPointToWorld(node, { x: 0, y: 0 }),
    transformNodeLocalPointToWorld(node, { x: node.visual.width, y: 0 }),
    transformNodeLocalPointToWorld(node, { x: 0, y: node.visual.height }),
    transformNodeLocalPointToWorld(node, { x: node.visual.width, y: node.visual.height }),
  ];
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: canonicalCoordinate(minX),
    y: canonicalCoordinate(minY),
    width: canonicalCoordinate(maxX - minX),
    height: canonicalCoordinate(maxY - minY),
  };
}

export function resolveNodePortWorldPoint(
  node: NodeInstance,
  portId: string,
): ResolveNodePortWorldPointResult {
  const port = node.ports?.find((candidate) => candidate.id === portId);
  if (!port) {
    return { status: "failed", code: "PORT_NOT_FOUND", nodeId: node.id, portId };
  }

  return {
    status: "resolved",
    nodeId: node.id,
    portId: port.id,
    point: transformNodeLocalPointToWorld(node, {
      x: port.anchor.x * node.visual.width,
      y: port.anchor.y * node.visual.height,
    }),
    exitDirection: resolveWorldExitDirection(node, port.anchor),
    direction: port.direction,
    medium: port.medium,
    role: port.role,
  };
}
