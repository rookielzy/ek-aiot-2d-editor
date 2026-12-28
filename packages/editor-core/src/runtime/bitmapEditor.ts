import { bitmapSource, bitmapSources } from "../materials/bitmapLayers";
import type { DeepReadonly } from "../commands/types";
import type { BitmapLayer, MaterialItem, NodeInstance } from "../types/schema";

export const BITMAP_LAYER_ROLES: readonly BitmapLayer["role"][] = ["base", "blade", "cover"];

export const BITMAP_COMPATIBILITY_HINT = {
  "zh-CN":
    "GIF / 动态 WebP 仅显示静态封面。需要控播时，请使用帧序列。单图可整体变换或叠加运行标记。裁剪无法还原遮挡处。独转需三张对齐的图片，按从后到前排列。",
  "en-US":
    "GIF and animated WebP display a static cover only. Use a frame sequence for playback. Transform a single image or overlay a running marker. Cropping cannot recover hidden pixels. For rotation, supply three aligned images, back to front.",
} as const;

export function canEditBitmapNode(
  node: DeepReadonly<NodeInstance>,
  materials: readonly DeepReadonly<MaterialItem>[],
): boolean {
  const source = materials.find((item) => item.type === node.type);
  return Boolean(
    source?.defaultVisual.renderType === "image" &&
    (!source.impeller || source.impeller.bitmap) &&
    !source.valveHandle,
  );
}

export function listBitmapMaterialOptions(
  materials: readonly DeepReadonly<MaterialItem>[],
): DeepReadonly<MaterialItem>[] {
  return materials.filter(
    (item) => item.defaultVisual.renderType === "image" && Boolean(item.defaultVisual.src),
  );
}

export function createBitmapLayersDraft(node: DeepReadonly<NodeInstance>): BitmapLayer[] {
  if (node.bitmapLayers && node.bitmapLayers.length > 0) {
    return node.bitmapLayers.map((layer) => ({ ...layer }));
  }
  return BITMAP_LAYER_ROLES.map((role) => ({
    role,
    type: "",
    opacity: 1,
    visible: true,
  }));
}

export function moveBitmapLayer(
  layers: readonly BitmapLayer[],
  index: number,
  delta: -1 | 1,
): BitmapLayer[] {
  const target = index + delta;
  if (index < 0 || index >= layers.length || target < 0 || target >= layers.length) {
    return layers.map((layer) => ({ ...layer }));
  }
  const next = layers.map((layer) => ({ ...layer }));
  const [moved] = next.splice(index, 1);
  if (!moved) return next;
  next.splice(target, 0, moved);
  return next;
}

export function isBitmapLayerOptionDisabled(
  role: BitmapLayer["role"],
  candidate: DeepReadonly<MaterialItem>,
  sourceMaterial: DeepReadonly<MaterialItem> | undefined,
): boolean {
  return role === "blade" && candidate.defaultVisual.src === sourceMaterial?.defaultVisual.src;
}

export function validateBitmapLayersDraft(
  layers: readonly BitmapLayer[],
  sourceMaterial: DeepReadonly<MaterialItem> | undefined,
  options: readonly DeepReadonly<MaterialItem>[],
): boolean {
  return Boolean(
    bitmapSources(layers, sourceMaterial?.defaultVisual.src, (type) => bitmapSource(options, type)),
  );
}
