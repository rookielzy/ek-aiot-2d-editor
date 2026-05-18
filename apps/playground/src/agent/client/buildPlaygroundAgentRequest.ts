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
