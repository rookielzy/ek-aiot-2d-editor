import type { StageImage } from "../imageCache";
import { svgLayers, SVG_DATA_PREFIX } from "../../materials/svgImport";
import type { NodeRenderRef } from "../types";
import type { ImageCacheHandle } from "../imageCache";
import Konva from "konva";
import { matchesImpeller, type MaterialItem, type RotationRule } from "../../types/schema";

// The device image alone defines the selection bounds, even for an external axis.
export class RotorFace extends Konva.Group {
  override getClientRect(options: Parameters<Konva.Group["getClientRect"]>[0] = {}) {
    if (options.relativeTo === this.getParent()) return { x: 0, y: 0, width: 0, height: 0 };
    return super.getClientRect(options);
  }
}

function mountSvgLayers(
  render: NodeRenderRef,
  image: Konva.Image,
  face: RotorFace,
  pivot: { x: number; y: number },
  layers: ReturnType<typeof svgLayers>,
  cache: ImageCacheHandle,
) {
  const sources = layers.map((layer) => layer.src);
  face.hide();
  const rotor = new Konva.Image({
    name: "svg-rotor",
    ...image.size(),
    image: undefined,
    offset: pivot,
    x: pivot.x - face.x(),
    y: pivot.y - face.y(),
  });
  const front = new Konva.Image({
    name: "svg-front",
    ...image.size(),
    image: undefined,
    x: -face.x(),
    y: -face.y(),
  });
  const blades: Konva.Image[] = [];
  const middle = layers.slice(2, -1).map(({ rotating }) => {
    if (!rotating) return front.clone();
    const blade = rotor.clone();
    blades.push(blade);
    return blade;
  });
  const overlays = [rotor, ...middle, front];
  face.add(...overlays);
  if (blades.length)
    rotor.on("rotationChange", () => {
      for (const blade of blades) blade.rotation(rotor.rotation());
    });

  // Swap all layers together. A late decode must never overwrite a newer preview.
  function show([before, ...images]: StageImage[]) {
    if (!face.getParent()) return;
    render.setStateImage?.(before);
    overlays.forEach((layer, i) => layer.image(images[i]));
    face.show();
    face.getLayer()?.batchDraw();
  }
  const cached = sources.map((s) => cache.getCachedImage(s, render.group));
  if (cached.every((img) => img !== undefined)) show(cached);
  else
    void Promise.all(sources.map((s) => cache.loadHtmlImage(s, render.group))).then(show, () => {
      /* Keep the static image. */
    });

  return { face, rotor, pivot, restore: () => render.setStateImage?.() };
}
export function mountImpeller(
  render: NodeRenderRef,
  rule: RotationRule,
  part: MaterialItem["impeller"],
  cache?: ImageCacheHandle,
):
  | { face: RotorFace; rotor: Konva.Shape; pivot: { x: number; y: number }; restore?: () => void }
  | undefined {
  const image = render.imageShape;
  const parent = image?.getParent();
  if (!parent || !image || !matchesImpeller(part, rule.target)) return;
  if (part.bitmap) {
    if (!render.bitmap) return;
    const { face, rotor } = render.bitmap;
    const pivot = {
      x: (image.width() * rule.pivotX) / 100,
      y: (image.height() * rule.pivotY) / 100,
    };
    rotor.position(pivot);
    rotor.offset(pivot);
    return { face, rotor, pivot, restore: () => rotor.rotation(0) };
  }
  const layers = part.svg && svgLayers(part.svg);
  if (
    layers &&
    (!cache ||
      !layers.every(({ src }) => typeof src === "string" && src.startsWith(SVG_DATA_PREFIX)))
  )
    return;
  const pivot = { x: (image.width() * rule.pivotX) / 100, y: (image.height() * rule.pivotY) / 100 };
  const face = new RotorFace({
    listening: false,
    x: (image.width() * part.pivotX) / 100,
    y: (image.height() * part.pivotY) / 100,
  });
  parent.add(face);
  face.zIndex(image.zIndex() + 1);
  if (layers && cache) return mountSvgLayers(render, image, face, pivot, layers, cache);
  // Project the circular cutaway into the plane of the pump's front flange.
  const scale = (Math.min(image.width(), image.height()) * part.radius) / 1000;
  face.rotation(part.tilt ?? 0);
  face.scale({ x: scale * (part.aspect ?? 1), y: scale });
  const rotor = new Konva.Path({
    name: "pump-impeller",
    fill: "#67e8f9",
    data: "M0 0 Q-5 -4 -2 -9 Q2 -9 0 0 Q4 -5 9 -2 Q9 2 0 0 Q5 4 2 9 Q-2 9 0 0 Q-4 5 -9 2 Q-9 -2 0 0Z",
  });
  // Convert the image-local axis into the tilted, foreshortened blade plane.
  const offset = face.getTransform().copy().invert().point(pivot);
  rotor.position(offset);
  rotor.offset(offset);
  face.add(
    new Konva.Circle({ radius: 10, fill: "#142f49" }),
    rotor,
    new Konva.Circle({ name: "pump-cover", radius: 9.5, stroke: "#aad2ff", strokeWidth: 1.5 }),
    new Konva.Circle({ radius: 2, fill: "#e0f2fe" }),
  );
  return { face, rotor, pivot };
}
