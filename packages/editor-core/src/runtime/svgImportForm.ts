import type { DeepReadonly } from "../commands/types";
import type { MaterialItem } from "../types/schema";
import { inspectSvg, SVG_MAX_BYTES } from "../materials/svgImport";

export type SvgImportDraft = ReturnType<typeof inspectSvg>;

export interface SvgImportValidationError {
  readonly code: "file_too_large" | "parse_error";
  readonly detail: string;
}

export type SvgImportNoteKind =
  | "candidates"
  | "unsupported_fallback"
  | "group_on_canvas"
  | "no_paths";

export function validateSvgFileSize(
  sizeBytes: number,
  fileName: string,
): SvgImportValidationError | null {
  if (sizeBytes > SVG_MAX_BYTES) {
    return {
      code: "file_too_large",
      detail: `${fileName} > ${SVG_MAX_BYTES} bytes`,
    };
  }
  return null;
}

export function stripSvgFileExtension(fileName: string): string {
  return fileName.replace(/\.svg$/i, "");
}

export function defaultSvgPartName(draft: SvgImportDraft, candidateIndex: number): string {
  const candidate = draft.candidates[candidateIndex];
  return candidate ? candidate.label.replace(/^#/, "") : "";
}

export function canConfirmSvgImport(
  name: string,
  candidateIndex: number | null,
  partName: string,
): boolean {
  if (!name.trim()) return false;
  if (candidateIndex !== null && !partName.trim()) return false;
  return true;
}

export function resolveSvgImportNoteKind(draft: SvgImportDraft): SvgImportNoteKind {
  if (draft.candidates.length > 0) return "candidates";
  if (draft.unsupported) return "unsupported_fallback";
  if (draft.layers.length > 0) return "group_on_canvas";
  return "no_paths";
}

export function buildSvgImportPlacement(material: DeepReadonly<MaterialItem>): {
  readonly materialType: string;
  readonly dropWorld: { readonly x: number; readonly y: number };
} {
  return {
    materialType: material.type,
    dropWorld: {
      x: 24 + material.defaultVisual.width / 2,
      y: 24 + material.defaultVisual.height / 2,
    },
  };
}
