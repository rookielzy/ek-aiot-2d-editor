import type { MaterialItem, MaterialRenderType } from "../../../types/schema";
import { fallbackRenderTypeForNodeType } from "../../../utils/render";

export interface MaterialResolverHandle {
  resolveMaterialForNodeType: (nodeType: string) => MaterialItem | null;
  resolveRenderTypeForNodeType: (nodeType: string) => MaterialRenderType | null;
  resolveSrcForNodeType: (nodeType: string) => string | null;
}

export function createMaterialResolver(params: {
  resolveMaterialByType?: (type: string) => MaterialItem | null;
}): MaterialResolverHandle {
  function resolveMaterialForNodeType(nodeType: string): MaterialItem | null {
    return params.resolveMaterialByType?.(nodeType) ?? null;
  }

  function resolveRenderTypeForNodeType(nodeType: string): MaterialRenderType | null {
    const material = resolveMaterialForNodeType(nodeType);
    if (material) return material.defaultVisual.renderType;
    return fallbackRenderTypeForNodeType(nodeType);
  }

  function resolveSrcForNodeType(nodeType: string): string | null {
    const material = resolveMaterialForNodeType(nodeType);
    const src = material?.defaultVisual.src;
    if (typeof src !== "string" || src.length === 0) return null;
    return src;
  }

  return {
    resolveMaterialForNodeType,
    resolveRenderTypeForNodeType,
    resolveSrcForNodeType,
  };
}

