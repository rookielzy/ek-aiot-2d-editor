import { extractRuntimeDatasetPlaceholders } from "@ek-aiot/2d-editor";
import type {
  EditorDocument,
  EditorModeType,
  MaterialItem,
  RuntimeDatasetVariableValues,
} from "@ek-aiot/2d-editor";

import type {
  PlaygroundAgentApprovalStatus,
  PlaygroundAgentContextInput,
  PlaygroundAgentCreationCatalogEntry,
  PlaygroundAgentCreationCatalogSummary,
  PlaygroundAgentMaterialSummary,
  PlaygroundAgentRequest,
} from "../types";

export interface BuildPlaygroundAgentRequestInput {
  kind: "audit" | "propose";
  prompt: string;
  document: EditorDocument;
  selectedNodeIds?: readonly string[];
  mode?: EditorModeType;
  materials?: readonly MaterialItem[];
  runtimeDatasetVariables?: RuntimeDatasetVariableValues;
  documentRevision?: string;
  requestId?: string;
}

export interface BuildPlaygroundAgentApprovalResponseInput {
  kind: "approval_response";
  proposalId: string;
  status: PlaygroundAgentApprovalStatus;
  reason?: string;
  document: EditorDocument;
  selectedNodeIds?: readonly string[];
  mode?: EditorModeType;
  materials?: readonly MaterialItem[];
  runtimeDatasetVariables?: RuntimeDatasetVariableValues;
  documentRevision?: string;
  requestId?: string;
}

export type BuildPlaygroundAgentInput =
  | BuildPlaygroundAgentRequestInput
  | BuildPlaygroundAgentApprovalResponseInput;

function createRequestId(): string {
  return `agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashString(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function summarizeMaterials(
  materials: readonly MaterialItem[] | undefined,
): PlaygroundAgentMaterialSummary[] {
  return (materials ?? []).map((material) => ({
    type: material.type,
    name: material.name,
    category: material.category,
    renderType: material.defaultVisual.renderType,
    defaultSize: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
    },
  }));
}

function summarizeMaterialCreationEntry(
  material: MaterialItem,
): PlaygroundAgentCreationCatalogEntry {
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

function createPipeCreationEntry(): PlaygroundAgentCreationCatalogEntry {
  return {
    type: "pipe_path",
    label: "管道",
    creationMode: "point_path",
    renderType: "pipe_path",
    category: "basic_shape",
    tools: ["draw-pipe", "edit-pipe"],
    minPointCount: 2,
    requiredNodeFields: ["type", "visual", "geometryData", "businessData"],
    geometryKind: "pipe_path",
    proposalHint:
      "Pipes are not created by material drag. To propose one, add a complete pipe_path node: visual is the world-space bounding box, geometryData.points are local points relative to visual.x/y, and geometryData.kind must be pipe_path.",
  };
}

function buildCreationCatalog(
  materials: readonly MaterialItem[] | undefined,
): PlaygroundAgentCreationCatalogSummary {
  const entries = new Map<string, PlaygroundAgentCreationCatalogEntry>();
  for (const material of materials ?? []) {
    entries.set(material.type, summarizeMaterialCreationEntry(material));
  }
  entries.set("pipe_path", createPipeCreationEntry());
  const items = [...entries.values()].sort((left, right) =>
    left.type.localeCompare(right.type, "en"),
  );
  return { total: items.length, items };
}

function collectDatasetTemplatePlaceholders(document: EditorDocument): string[] {
  const placeholders = new Set<string>();

  for (const dataset of document.runtimeDatasets ?? []) {
    const templateValues = [
      dataset.request.url,
      dataset.request.bodyJson,
      ...dataset.request.query.map((item) => item.value),
      ...dataset.request.headers.map((item) => item.value),
    ].filter((value): value is string => typeof value === "string");

    for (const value of templateValues) {
      for (const placeholder of extractRuntimeDatasetPlaceholders(value)) {
        placeholders.add(placeholder);
      }
    }
  }

  return [...placeholders].sort();
}

function buildContext(input: BuildPlaygroundAgentInput): PlaygroundAgentContextInput {
  const variableNames = Object.keys(input.runtimeDatasetVariables ?? {}).sort();

  return {
    document: input.document,
    selectedNodeIds: [...(input.selectedNodeIds ?? [])],
    mode: input.mode ?? "unknown",
    materials: summarizeMaterials(input.materials),
    creationCatalog: buildCreationCatalog(input.materials),
    runtimeDatasetPlaceholders: collectDatasetTemplatePlaceholders(input.document),
    runtimeDatasetVariableNames: variableNames,
    documentHash: hashString(stableStringify(input.document)),
    ...(input.documentRevision ? { documentRevision: input.documentRevision } : {}),
  };
}

export function buildPlaygroundAgentRequest(
  input: BuildPlaygroundAgentInput,
): PlaygroundAgentRequest {
  const base = {
    requestId: input.requestId ?? createRequestId(),
    context: buildContext(input),
  };

  if (input.kind === "approval_response") {
    return {
      ...base,
      kind: input.kind,
      approval: {
        proposalId: input.proposalId,
        status: input.status,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    };
  }

  return {
    ...base,
    kind: input.kind,
    prompt: input.prompt.trim(),
  };
}
