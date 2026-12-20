import Konva from "konva";
import type { MaterialItem, RotationRule } from "../../types/schema";
import { RotorFace } from "./pumpImpeller";

export function mountValveHandle(
  image: Konva.Image | undefined,
  rule: RotationRule,
  part: MaterialItem["valveHandle"],
) {
  const parent = image?.getParent();
  const target = rule.target;
  if (
    !parent ||
    !image ||
    !part ||
    target?.kind !== "valve" ||
    target.partId !== part.partId ||
    target.version !== part.version
  )
    return;
  const scale = (Math.min(image.width(), image.height()) * part.radius) / 1000;
  const pivot = { x: (image.width() * rule.pivotX) / 100, y: (image.height() * rule.pivotY) / 100 };
  const face = new RotorFace({ ...pivot, listening: false, scaleX: scale, scaleY: scale });
  const rotor = new Konva.Path({
    name: "valve-handle",
    data: "M-2 1 L-2 -9 Q0 -11 2 -9 L2 1 Z",
    fill: "#fbbf24",
    stroke: "#422006",
    strokeWidth: 0.6,
  });
  face.add(
    new Konva.Circle({ radius: 10, fill: "#15334c", stroke: "#bae6fd", strokeWidth: 1 }),
    rotor,
    new Konva.Circle({ radius: 1.6, fill: "#fff7ed" }),
  );
  parent.add(face);
  face.zIndex(image.zIndex() + 1);
  return { face, rotor, pivot };
}
