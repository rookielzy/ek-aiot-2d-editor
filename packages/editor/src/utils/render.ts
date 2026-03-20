import type { MaterialRenderType } from "../types/schema";

export const MIN_NODE_SIZE = 8;

export function fallbackRenderTypeForNodeType(type: string): MaterialRenderType | null {
  if (type === "rect") return "rect";
  if (type === "circle") return "circle";
  if (type === "polygon") return "polygon";
  if (type === "text_single" || type === "text_multi") return "text";
  if (type === "pipe_path") return "pipe_path";
  return null;
}

export function requiresMaterialDefinition(type: string): boolean {
  return fallbackRenderTypeForNodeType(type) === null;
}

export function shouldKeepRatioForRenderType(renderType: MaterialRenderType | null): boolean {
  return (
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "image" ||
    renderType === "svg"
  );
}
