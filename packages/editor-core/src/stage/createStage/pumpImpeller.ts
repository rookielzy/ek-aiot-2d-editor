import Konva from "konva";
import type { MaterialItem, RotationRule } from "../../types/schema";

// The image stays intact. Project the circular cutaway into the plane of its front flange.
export function mountImpeller(
  image: Konva.Image | undefined,
  rule: RotationRule,
  part: MaterialItem["impeller"],
) {
  const parent = image?.getParent();
  const target = rule.target;
  if (
    !parent ||
    !image ||
    !part ||
    target?.kind !== "impeller" ||
    part.partId !== target.partId ||
    part.version !== target.version
  )
    return;
  const scale = (Math.min(image.width(), image.height()) * part.radius) / 1000;
  const face = new Konva.Group({
    listening: false,
    x: (image.width() * rule.pivotX) / 100,
    y: (image.height() * rule.pivotY) / 100,
    rotation: part.tilt ?? 0,
    scaleX: scale * (part.aspect ?? 1),
    scaleY: scale,
  });
  const rotor = new Konva.Path({
    name: "pump-impeller",
    fill: "#67e8f9",
    data: "M0 0 Q-5 -4 -2 -9 Q2 -9 0 0 Q4 -5 9 -2 Q9 2 0 0 Q5 4 2 9 Q-2 9 0 0 Q-4 5 -9 2 Q-9 -2 0 0Z",
  });
  face.add(
    new Konva.Circle({ radius: 10, fill: "#142f49" }),
    rotor,
    new Konva.Circle({ name: "pump-cover", radius: 9.5, stroke: "#aad2ff", strokeWidth: 1.5 }),
    new Konva.Circle({ radius: 2, fill: "#e0f2fe" }),
  );
  parent.add(face);
  face.zIndex(image.zIndex() + 1);
  return { face, rotor };
}
