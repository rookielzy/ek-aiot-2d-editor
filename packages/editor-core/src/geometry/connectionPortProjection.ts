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
