import { copyFrameAsset } from "./frameAsset";
import { cloneSvgPart } from "./svgPart";
import type { DeepReadonly } from "../commands/types";
import { decodeConnectionPortsValue } from "../commands/documentValidation";
import type { MaterialItem } from "../types/schema";

export function copyMaterialAssets(
  material: DeepReadonly<Pick<MaterialItem, "bitmapLayers" | "frameAsset">>,
) {
  return {
    ...(material.bitmapLayers
      ? { bitmapLayers: material.bitmapLayers.map((l) => ({ ...l })) }
      : {}),
    ...(material.frameAsset ? { frameAsset: copyFrameAsset(material.frameAsset) } : {}),
  };
}
export function cloneMaterialItem(
  material: DeepReadonly<MaterialItem>,
  path = "material",
): MaterialItem {
  const defaultVisual: MaterialItem["defaultVisual"] = {
    width: material.defaultVisual.width,
    height: material.defaultVisual.height,
    renderType: material.defaultVisual.renderType,
  };
  if (typeof material.defaultVisual.src === "string") {
    defaultVisual.src = material.defaultVisual.src;
  }

  if (typeof material.defaultVisual.panelOffSrc === "string")
    defaultVisual.panelOffSrc = material.defaultVisual.panelOffSrc;
  const connectionPorts = decodeConnectionPortsValue(
    material.connectionPorts ?? [],
    `${path}.connectionPorts`,
  );
  if (!connectionPorts.ok) {
    throw new TypeError(connectionPorts.error.message);
  }

  const next: MaterialItem = {
    ...(material.svgStaticOnly ? { svgStaticOnly: true } : {}),
    ...copyMaterialAssets(material),
    type: material.type,
    name: material.name,
    category: material.category,
    thumbnail: material.thumbnail,
    defaultVisual,
  };
  if (connectionPorts.value.length > 0) next.connectionPorts = connectionPorts.value;
  for (const key of ["impeller", "valveHandle"] as const) {
    const p: MaterialItem["impeller"] = material[key];
    if (!p) continue;
    const percent = (v: number) => Number.isFinite(v) && v >= 0 && v <= 100;
    if (
      !["image", "svg"].includes(defaultVisual.renderType) ||
      !p.partId.trim() ||
      !p.version.trim() ||
      (p.svg || p.bitmap
        ? !(
            Math.abs(p.pivotX) <= Number.MAX_SAFE_INTEGER &&
            Math.abs(p.pivotY) <= Number.MAX_SAFE_INTEGER
          )
        : !percent(p.pivotX) || !percent(p.pivotY)) ||
      !percent(p.radius) ||
      !p.radius ||
      !Number.isFinite(p.tilt ?? 0) ||
      !Number.isFinite(p.aspect ?? 1) ||
      (p.aspect ?? 1) <= 0 ||
      !Number.isFinite(p.rpm ?? 0) ||
      (p.rpm ?? 0) < 0
    )
      throw new TypeError(path + "." + key);
    next[key] = {
      ...p,
      ...(p.svg
        ? {
            svg: {
              ...p.svg,
              ...(p.svg.between ? { between: [...p.svg.between] } : {}),
              ...(p.svg.definition ? { definition: cloneSvgPart(p.svg.definition) } : {}),
            },
          }
        : {}),
      ...(p.feedback ? { feedback: { ...p.feedback } } : {}),
    };
  }
  return next;
}
