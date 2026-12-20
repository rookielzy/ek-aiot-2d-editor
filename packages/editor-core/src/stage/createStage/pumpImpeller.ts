import Konva from "konva";
import { matchesImpeller, type MaterialItem, type RotationRule } from "../../types/schema";

// The device image alone defines the selection bounds, even for an external axis.
export class RotorFace extends Konva.Group {
  override getClientRect(options: Parameters<Konva.Group["getClientRect"]>[0] = {}) {
    if (options.relativeTo === this.getParent()) return { x: 0, y: 0, width: 0, height: 0 };
    return super.getClientRect(options);
  }
}

// The image stays intact. Project the circular cutaway into the plane of its front flange.
export function mountImpeller(
  image: Konva.Image | undefined,
  rule: RotationRule,
  part: MaterialItem["impeller"],
) {
  const parent = image?.getParent();
  if (!parent || !image || !matchesImpeller(part, rule.target)) return;
  const scale = (Math.min(image.width(), image.height()) * part.radius) / 1000;
  const face = new RotorFace({
    listening: false,
    x: (image.width() * part.pivotX) / 100,
    y: (image.height() * part.pivotY) / 100,
    rotation: part.tilt ?? 0,
    scaleX: scale * (part.aspect ?? 1),
    scaleY: scale,
  });
  const rotor = new Konva.Path({
    name: "pump-impeller",
    fill: "#67e8f9",
    data: "M0 0 Q-5 -4 -2 -9 Q2 -9 0 0 Q4 -5 9 -2 Q9 2 0 0 Q5 4 2 9 Q-2 9 0 0 Q-4 5 -9 2 Q-9 -2 0 0Z",
  });
  // Convert the image-local axis into the tilted, foreshortened blade plane.
  const pivot = { x: (image.width() * rule.pivotX) / 100, y: (image.height() * rule.pivotY) / 100 };
  const offset = face.getTransform().copy().invert().point(pivot);
  rotor.position(offset);
  rotor.offset(offset);
  face.add(
    new Konva.Circle({ radius: 10, fill: "#142f49" }),
    rotor,
    new Konva.Circle({ name: "pump-cover", radius: 9.5, stroke: "#aad2ff", strokeWidth: 1.5 }),
    new Konva.Circle({ radius: 2, fill: "#e0f2fe" }),
  );
  parent.add(face);
  face.zIndex(image.zIndex() + 1);
  return { face, rotor, pivot };
}
