import type Konva from "konva";
export function alignLocalOverlay(mask: Konva.Group, body: Konva.Rect) {
  mask.position(body.position());
  mask.offset(body.offset());
  mask.rotation(body.rotation());
}
