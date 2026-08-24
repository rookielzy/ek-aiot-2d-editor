import type { ConnectionPort, NodeInstance, PipePoint } from "../types/schema";

export interface ConnectionPortProjectionInput {
  readonly position: Readonly<PipePoint>;
  readonly outward: Readonly<PipePoint>;
}

export type ConnectionPortNodeTransform = Pick<
  NodeInstance["visual"],
  "x" | "y" | "width" | "height" | "scaleX" | "scaleY" | "rotation"
>;

export interface ConnectionPortWorldPose {
  position: PipePoint;
  direction: PipePoint;
}

export function unprojectConnectionPortPosition(
  world: Readonly<PipePoint>,
  transform: ConnectionPortNodeTransform,
): PipePoint | null {
  const scaledWidth = transform.width * transform.scaleX;
  const scaledHeight = transform.height * transform.scaleY;
  if (
    !Number.isFinite(world.x) ||
    !Number.isFinite(world.y) ||
    !Number.isFinite(scaledWidth) ||
    !Number.isFinite(scaledHeight) ||
    scaledWidth === 0 ||
    scaledHeight === 0
  ) {
    return null;
  }
  const radians = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const deltaX = world.x - transform.x;
  const deltaY = world.y - transform.y;
  const position = {
    x: (deltaX * cos + deltaY * sin) / scaledWidth,
    y: (-deltaX * sin + deltaY * cos) / scaledHeight,
  };
  if (position.x < 0 || position.x > 1 || position.y < 0 || position.y > 1) return null;
  return position;
}

export function deriveInitialConnectionPortOutward(position: Readonly<PipePoint>): PipePoint {
  const edges = [
    { distance: position.x, outward: { x: -1, y: 0 } },
    { distance: 1 - position.x, outward: { x: 1, y: 0 } },
    { distance: position.y, outward: { x: 0, y: -1 } },
    { distance: 1 - position.y, outward: { x: 0, y: 1 } },
  ];
  let nearest = edges[0]!;
  for (const edge of edges.slice(1)) {
    if (edge.distance < nearest.distance) nearest = edge;
  }
  return { ...nearest.outward };
}

function rotate(point: Readonly<PipePoint>, cos: number, sin: number): PipePoint {
  return {
    x: point.x * cos - point.y * sin,
    y: point.x * sin + point.y * cos,
  };
}

export function projectConnectionPortPose(
  port: ConnectionPortProjectionInput | Pick<ConnectionPort, "position" | "outward">,
  transform: ConnectionPortNodeTransform,
): ConnectionPortWorldPose {
  const radians = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const localPosition = {
    x: port.position.x * transform.width * transform.scaleX,
    y: port.position.y * transform.height * transform.scaleY,
  };
  const rotatedPosition = rotate(localPosition, cos, sin);

  const scaledDirection = {
    x: port.outward.x * transform.width * transform.scaleX,
    y: port.outward.y * transform.height * transform.scaleY,
  };
  const rotatedDirection = rotate(scaledDirection, cos, sin);
  const directionLength = Math.hypot(rotatedDirection.x, rotatedDirection.y);
  if (!Number.isFinite(directionLength) || directionLength === 0) {
    throw new RangeError("Connection port direction collapses under the node transform");
  }

  return {
    position: {
      x: transform.x + rotatedPosition.x,
      y: transform.y + rotatedPosition.y,
    },
    direction: {
      x: rotatedDirection.x / directionLength,
      y: rotatedDirection.y / directionLength,
    },
  };
}
