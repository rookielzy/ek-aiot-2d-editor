import { EditorTool } from "@ek-aiot/2d-editor-core";
import type { MaterialItem } from "@ek-aiot/2d-editor-core";

import type { AgentCreationCatalogEntry, AgentCreationCatalogSummary } from "../types";

function summarizeMaterialEntry(material: MaterialItem): AgentCreationCatalogEntry {
  return {
    type: material.type,
    label: material.name,
    creationMode: "material_drag",
    renderType: material.defaultVisual.renderType,
    category: material.category,
    defaultSize: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
    },
    proposalHint:
      "Create this object as a complete node using the material type and default visual size. In the UI it is normally created by dragging from the material panel.",
  };
}

function createPipeEntry(): AgentCreationCatalogEntry {
  return {
    type: "pipe_path",
    label: "管道",
    creationMode: "point_path",
    renderType: "pipe_path",
    category: "basic_shape",
    tools: [EditorTool.DRAW_PIPE, EditorTool.EDIT_PIPE],
    minPointCount: 2,
    requiredNodeFields: ["type", "visual", "geometryData", "businessData"],
    geometryKind: "pipe_path",
    proposalHint:
      "Pipes are not created by material drag. To propose one, add a complete pipe_path node: visual is the world-space bounding box, geometryData.points are local points relative to visual.x/y, and geometryData.kind must be pipe_path.",
  };
}

export function buildCreationCatalog(
  materials: readonly MaterialItem[] | undefined,
): AgentCreationCatalogSummary {
  const entries = new Map<string, AgentCreationCatalogEntry>();

  for (const material of materials ?? []) {
    entries.set(material.type, summarizeMaterialEntry(material));
  }

  entries.set("pipe_path", createPipeEntry());

  const items = [...entries.values()].sort((left, right) =>
    left.type.localeCompare(right.type, "en"),
  );

  return {
    total: items.length,
    items,
  };
}
