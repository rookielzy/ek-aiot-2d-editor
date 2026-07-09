import type { MaterialItem } from "../types/schema";

import type { AgentRedactor } from "./redaction";
import type { AgentUnresolvedItem } from "./types";

export interface AgentMaterialSummary {
  type: string;
  name?: string;
  category?: string;
  defaultVisual: {
    width: number;
    height: number;
    renderType: string;
  };
}

export type AgentMaterialMatchResult =
  | {
      ok: true;
      materialType: string;
      summary: AgentMaterialSummary;
    }
  | {
      ok: false;
      unresolved: AgentUnresolvedItem;
    };

export function summarizeAgentMaterial(
  material: MaterialItem,
  redactor?: Pick<AgentRedactor, "redact">,
): AgentMaterialSummary {
  return {
    type: material.type,
    name: redactor?.redact("materialName", material.name) ?? material.name,
    category: redactor?.redact("materialCategory", material.category) ?? material.category,
    defaultVisual: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
      renderType: material.defaultVisual.renderType,
    },
  };
}

export function summarizeAgentMaterials(
  materials: readonly MaterialItem[],
  redactor?: Pick<AgentRedactor, "redact">,
): AgentMaterialSummary[] {
  return materials
    .slice()
    .sort((a, b) => a.type.localeCompare(b.type))
    .map((material) => summarizeAgentMaterial(material, redactor));
}

export function matchAgentMaterialType(
  materialType: string | undefined,
  summaries: readonly AgentMaterialSummary[],
): AgentMaterialMatchResult {
  if (typeof materialType !== "string" || materialType.trim().length === 0) {
    return {
      ok: false,
      unresolved: {
        code: "material_type_required",
        targetKind: "material",
        safeSummary: "A material intent must provide an executable material type.",
      },
    };
  }

  let match: AgentMaterialSummary | undefined;
  let matchCount = 0;
  for (const summary of summaries) {
    if (summary.type !== materialType) continue;
    match = summary;
    matchCount += 1;
  }

  if (matchCount === 1 && match) return { ok: true, materialType, summary: match };

  if (matchCount > 1) {
    return {
      ok: false,
      unresolved: {
        code: "material_ambiguous",
        targetKind: "material",
        safeSummary: "The requested material type matches multiple safe catalog entries.",
      },
    };
  }

  return {
    ok: false,
    unresolved: {
      code: "material_not_found",
      targetKind: "material",
      safeSummary: "The requested material type is not available in the safe catalog.",
    },
  };
}
