import type { DeepReadonly } from "../commands/types";
import { decodeConnectionPortsValue } from "../commands/documentValidation";
import type { MaterialItem } from "../types/schema";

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

  const connectionPorts = decodeConnectionPortsValue(
    material.connectionPorts ?? [],
    `${path}.connectionPorts`,
  );
  if (!connectionPorts.ok) {
    throw new TypeError(connectionPorts.error.message);
  }

  const next: MaterialItem = {
    type: material.type,
    name: material.name,
    category: material.category,
    thumbnail: material.thumbnail,
    defaultVisual,
  };
  if (connectionPorts.value.length > 0) next.connectionPorts = connectionPorts.value;
  return next;
}
