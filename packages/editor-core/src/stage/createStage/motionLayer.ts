import Konva from "konva";

// Transformer, marquee and highlights measure the parent group in design space.
export class MotionLayer extends Konva.Group {
  override getClientRect(options: Parameters<Konva.Group["getClientRect"]>[0] = {}) {
    return super.getClientRect(
      options.relativeTo === this.getParent() ? { ...options, skipTransform: true } : options,
    );
  }
}

// Snapping and binding badges query individual shapes instead of their parent.
export function designRect(shape: Konva.Shape, relativeTo?: Konva.Group) {
  const layer = shape.getParent();
  if (!(layer instanceof MotionLayer)) return shape.getClientRect({ relativeTo });
  const { x, y, width, height } = shape.getClientRect({ relativeTo: layer });
  const transform = layer.getParent()!.getAbsoluteTransform(relativeTo);
  const points = [
    { x, y },
    { x: x + width, y },
    { x, y: y + height },
    { x: x + width, y: y + height },
  ].map((point) => transform.point(point));
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}
