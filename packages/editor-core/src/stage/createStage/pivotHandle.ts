import Konva from "konva";
import { designRect } from "./motionLayer";
import { resolveSnapOffset } from "../snapping";
import type { NodeRenderRef } from "../types";

export function mountPivot(
  layer: Konva.Layer,
  image: Konva.Image,
  { pivot, face }: { pivot: { x: number; y: number }; face: Konva.Group },
  commit: (x: number, y: number) => void,
  renders: Map<string, NodeRenderRef>,
) {
  const overlay = new Konva.Group();
  layer.add(overlay);
  const { width, height } = image.size();

  const grip = new Konva.Circle({
    name: "motion-pivot",
    ...pivot,
    radius: 7,
    stroke: "#ea580c",
    strokeWidth: 2,
    fill: "rgba(249,115,22,0.18)",
    draggable: true,
  });
  function sync() {
    const attrs = image.getAbsoluteTransform().copy().decompose();
    overlay.setAttrs(attrs);
    grip.scale({ x: 1 / (Math.abs(attrs.scaleX) || 1), y: 1 / (Math.abs(attrs.scaleY) || 1) });
  }
  sync();
  image.on("absoluteTransformChange", sync);
  const guides = new Konva.Group({ listening: false });
  overlay.add(
    new Konva.Rect({
      width,
      height,
      listening: false,
      stroke: "#0891b2",
      strokeScaleEnabled: false,
      dash: [4, 4],
    }),
    new Konva.Circle({
      ...face.position(),
      scale: face.scale(),
      rotation: face.rotation(),
      radius: 11,
      stroke: "#0891b2",
      strokeWidth: 1.5,
      strokeScaleEnabled: false,
      listening: false,
    }),
    guides,
    grip,
  );
  grip.on("mousedown touchstart pointerdown click tap dragstart", (e) => {
    e.cancelBubble = true;
  });
  grip.on("dragmove", (e) => {
    e.cancelBubble = true;
    guides.destroyChildren();
    const line = (points: number[]) =>
      guides.add(
        new Konva.Line({ points, stroke: "#f97316", strokeWidth: 1, strokeScaleEnabled: false }),
      );
    const nearest = (value: number, length: number, zoom: number) => {
      const closest = [0, length / 2, length].sort(
        (a, b) => Math.abs(a - value) - Math.abs(b - value),
      )[0]!;
      return Math.abs(value - closest) * zoom <= 6 ? closest : undefined;
    };
    const transform = overlay.getTransform();
    const inverse = transform.copy().invert();
    const sx = Math.abs(overlay.scaleX()),
      sy = Math.abs(overlay.scaleY());
    const x = nearest(grip.x(), width, sx),
      y = nearest(grip.y(), height, sy);
    const pos = transform.point({ x: x ?? grip.x(), y: y ?? grip.y() });
    if (x === undefined || y === undefined) {
      const referenceRects = Array.from(renders, ([id, r]) => ({
        id,
        shape: r.primaryShape,
        own: r.imageShape === image,
      }))
        .filter((r) => !r.own && r.shape.isVisible())
        .map(({ id, shape }) => ({ id, rect: designRect(shape) }));
      const snap = resolveSnapOffset({
        dragRect: { ...pos, width: 0, height: 0 },
        referenceRects,
        gridSize: null,
        thresholdWorld: 6,
      });
      let showX = !!snap.matchX,
        showY = !!snap.matchY;
      if (x === undefined && y === undefined) {
        pos.x += snap.dx;
        pos.y += snap.dy;
      } else {
        // One local axis is locked. Intersect the other with the nearest reachable guide.
        const m = transform.getMatrix();
        const i = x === undefined ? 0 : 2;
        const ux = m[i]!,
          uy = m[i + 1]!;
        const tx = showX && Math.abs(ux) > 1e-9 ? snap.dx / ux : Infinity;
        const ty = showY && Math.abs(uy) > 1e-9 ? snap.dy / uy : Infinity;
        const t = Math.abs(tx) <= Math.abs(ty) ? tx : ty;
        const near = Math.abs(t) * Math.hypot(ux, uy) <= 6;
        showX = near && t === tx;
        showY = near && t === ty;
        if (near) {
          pos.x += ux * t;
          pos.y += uy * t;
        }
      }
      const worldLine = (a: typeof pos, b: typeof pos) => {
        const p = inverse.point(a),
          q = inverse.point(b);
        line([p.x, p.y, q.x, q.y]);
      };
      if (showX) worldLine({ ...pos, y: 0 }, { ...pos, y: layer.height() });
      if (showY) worldLine({ ...pos, x: 0 }, { ...pos, x: layer.width() });
    }
    const local = inverse.point(pos);
    grip.position({ x: x ?? local.x, y: y ?? local.y });
    if (x !== undefined) line([x, Math.min(0, grip.y()), x, Math.max(height, grip.y())]);
    if (y !== undefined) line([Math.min(0, grip.x()), y, Math.max(width, grip.x()), y]);
  });
  grip.on("dragend", (e) => {
    e.cancelBubble = true;
    guides.destroyChildren();
    commit((grip.x() * 100) / width, (grip.y() * 100) / height);
  });
  return () => {
    image.off("absoluteTransformChange", sync);
    overlay.destroy();
  };
}
