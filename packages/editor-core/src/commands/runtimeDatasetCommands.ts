import { RuntimeHttpDatasetMethod, type RuntimeHttpDataset } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  commandInputTypeError,
  requireNonBlankIdentity,
} from "./contentCommandSupport";
import {
  areRuntimeHttpDatasetsEqual,
  cloneRuntimeHttpDataset,
  normalizeRuntimeHttpDataset,
} from "./documentOperations";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_RUNTIME_DATASET_NAME = "HTTP Dataset";
const DEFAULT_RUNTIME_DATASET_COPY_SUFFIX = " Copy";
const MAX_IDENTITY_ALLOCATION_ATTEMPTS = 1024;

type RuntimeDatasetIntentValue = {
  id: string;
  name: string;
  enabled: boolean;
  request: {
    method: "GET" | "POST";
    url: string;
    query: { id: string; key: string; value: string; enabled: boolean }[];
    headers: { id: string; key: string; value: string; enabled: boolean }[];
    bodyJson?: string;
    includeRequiredKeys: boolean;
    requiredKeysParamName: string;
    intervalMs: number;
    timeoutMs: number;
  };
  mapping:
    | { mode: "v1" }
    | { mode: "object"; objectPath: string }
    | { mode: "array"; arrayPath: string; keyField: string; valueField: string };
};

type RuntimeDatasetValueIntent = {
  readonly dataset: RuntimeDatasetIntentValue;
};

type RuntimeDatasetTargetIntent = {
  readonly datasetId: string;
};

type RuntimeDatasetEnabledIntent = RuntimeDatasetTargetIntent & {
  readonly enabled: boolean | null;
};

type RuntimeDatasetReorderIntent = RuntimeDatasetTargetIntent & {
  readonly toIndex: number | null;
};

export type RuntimeDatasetDuplicateIntent = {
  readonly sourceId: string;
  readonly copy: RuntimeDatasetIntentValue;
};

export type AddRuntimeHttpDatasetCommandOutput = { readonly datasetId: string };
export type DuplicateRuntimeHttpDatasetCommandOutput = { readonly datasetId: string };

function resolveDatasetName(params: {
  readonly name?: string;
  readonly fallbackName?: string;
}): string {
  if (typeof params.name === "string" && params.name.trim().length > 0) {
    return params.name.trim();
  }
  if (typeof params.fallbackName === "string" && params.fallbackName.trim().length > 0) {
    return params.fallbackName.trim();
  }
  return DEFAULT_RUNTIME_DATASET_NAME;
}

function hasValidEntryIdentityNamespace(
  entries: readonly DeepReadonly<RuntimeHttpDataset["request"]["query"][number]>[],
): boolean {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (typeof entry.id !== "string" || entry.id.trim().length === 0 || ids.has(entry.id)) {
      return false;
    }
    ids.add(entry.id);
  }
  return true;
}

function validateEntryIdentityNamespace(
  entries: readonly RuntimeHttpDataset["request"]["query"][number][],
  label: string,
): void {
  const ids = new Set<string>();
  for (const entry of entries) {
    const id = requireNonBlankIdentity(entry.id, `${label} entry ID`);
    if (ids.has(id)) {
      throw commandInputTypeError(`${label} entry IDs`, `duplicate identity ${id}`);
    }
    ids.add(id);
  }
}

function hasValidDatasetValueIdentity(dataset: DeepReadonly<RuntimeHttpDataset>): boolean {
  return (
    typeof dataset.id === "string" &&
    dataset.id.trim().length > 0 &&
    hasValidEntryIdentityNamespace(dataset.request.query) &&
    hasValidEntryIdentityNamespace(dataset.request.headers)
  );
}

function allocateUniqueIdentity(label: string, unavailableIds: Set<string>): string {
  for (let attempt = 0; attempt < MAX_IDENTITY_ALLOCATION_ATTEMPTS; attempt += 1) {
    const id = allocateCommandIdentity(label);
    if (unavailableIds.has(id)) continue;
    unavailableIds.add(id);
    return id;
  }
  throw commandInputTypeError(label, "could not allocate a unique identity");
}

export function createDefaultRuntimeHttpDatasetWithIdentity(
  datasetId: string,
  params: { readonly name?: string; readonly fallbackName?: string } = {},
): RuntimeHttpDataset {
  return {
    id: requireNonBlankIdentity(datasetId, "Runtime dataset ID"),
    name: resolveDatasetName(params),
    enabled: true,
    request: {
      method: RuntimeHttpDatasetMethod.POST,
      url: "",
      query: [],
      headers: [],
      bodyJson: "{}",
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

export function projectRuntimeDatasetReplacement(dataset: RuntimeHttpDataset): RuntimeHttpDataset {
  const normalized = normalizeRuntimeHttpDataset(dataset);
  requireNonBlankIdentity(normalized.id, "Runtime dataset ID");
  validateEntryIdentityNamespace(normalized.request.query, "Query");
  validateEntryIdentityNamespace(normalized.request.headers, "Header");
  return normalized;
}

export function projectRuntimeDatasetDuplicateIntent(input: {
  readonly sourceDataset: RuntimeHttpDataset;
  readonly nameSuffix?: string;
}): RuntimeDatasetDuplicateIntent {
  const source = projectRuntimeDatasetReplacement(input.sourceDataset);
  if (input.nameSuffix !== undefined && typeof input.nameSuffix !== "string") {
    throw commandInputTypeError("runtime dataset name suffix", "expected a string");
  }

  const datasetIds = new Set([source.id]);
  const queryIds = new Set(source.request.query.map((entry) => entry.id));
  const headerIds = new Set(source.request.headers.map((entry) => entry.id));
  const copy = cloneRuntimeHttpDataset(source);
  copy.id = allocateUniqueIdentity("Runtime dataset ID", datasetIds);
  copy.name = `${copy.name}${input.nameSuffix ?? DEFAULT_RUNTIME_DATASET_COPY_SUFFIX}`;
  copy.request.query = copy.request.query.map((entry) => ({
    ...entry,
    id: allocateUniqueIdentity("Query entry ID", queryIds),
  }));
  copy.request.headers = copy.request.headers.map((entry) => ({
    ...entry,
    id: allocateUniqueIdentity("Header entry ID", headerIds),
  }));

  return { sourceId: source.id, copy: normalizeRuntimeHttpDataset(copy) };
}

export function resolveRuntimeDatasetsWithAddedDataset(
  datasets: readonly RuntimeHttpDataset[],
  intent: DeepReadonly<RuntimeDatasetValueIntent>,
): RuntimeHttpDataset[] | undefined {
  if (!hasValidDatasetValueIdentity(intent.dataset)) return undefined;
  if (datasets.some((dataset) => dataset.id === intent.dataset.id)) return undefined;
  return [...datasets, cloneRuntimeHttpDataset(intent.dataset)];
}

export function resolveRuntimeDatasetsWithUpdatedDataset(
  datasets: readonly RuntimeHttpDataset[],
  intent: DeepReadonly<RuntimeDatasetValueIntent>,
): RuntimeHttpDataset[] | undefined {
  if (!hasValidDatasetValueIdentity(intent.dataset)) return undefined;
  const index = datasets.findIndex((dataset) => dataset.id === intent.dataset.id);
  if (index < 0) return undefined;

  const previous = datasets[index];
  if (!previous || areRuntimeHttpDatasetsEqual(previous, intent.dataset)) return undefined;
  const next = [...datasets];
  next.splice(index, 1, cloneRuntimeHttpDataset(intent.dataset));
  return next;
}

export function resolveRuntimeDatasetsWithDuplicatedDataset(
  datasets: readonly RuntimeHttpDataset[],
  intent: DeepReadonly<RuntimeDatasetDuplicateIntent>,
): RuntimeHttpDataset[] | undefined {
  if (!hasValidDatasetValueIdentity(intent.copy)) return undefined;
  const sourceIndex = datasets.findIndex((dataset) => dataset.id === intent.sourceId);
  if (sourceIndex < 0 || datasets.some((dataset) => dataset.id === intent.copy.id)) {
    return undefined;
  }

  const next = [...datasets];
  next.splice(sourceIndex + 1, 0, cloneRuntimeHttpDataset(intent.copy));
  return next;
}

export function resolveRuntimeDatasetsWithRemovedDataset(
  datasets: readonly RuntimeHttpDataset[],
  intent: DeepReadonly<RuntimeDatasetTargetIntent>,
): RuntimeHttpDataset[] | undefined {
  const index = datasets.findIndex((dataset) => dataset.id === intent.datasetId);
  if (index < 0) return undefined;
  const next = [...datasets];
  next.splice(index, 1);
  return next;
}

export function resolveRuntimeDatasetsWithEnabledDataset(
  datasets: readonly RuntimeHttpDataset[],
  intent: DeepReadonly<RuntimeDatasetEnabledIntent>,
): RuntimeHttpDataset[] | undefined {
  if (intent.enabled === null) return undefined;
  const index = datasets.findIndex((dataset) => dataset.id === intent.datasetId);
  if (index < 0) return undefined;
  const previous = datasets[index];
  if (!previous || previous.enabled === intent.enabled) return undefined;

  const next = [...datasets];
  next.splice(index, 1, { ...previous, enabled: intent.enabled });
  return next;
}

export function resolveRuntimeDatasetsWithReorderedDataset(
  datasets: readonly RuntimeHttpDataset[],
  intent: DeepReadonly<RuntimeDatasetReorderIntent>,
): RuntimeHttpDataset[] | undefined {
  if (intent.toIndex === null || datasets.length === 0) return undefined;
  const fromIndex = datasets.findIndex((dataset) => dataset.id === intent.datasetId);
  if (fromIndex < 0) return undefined;
  const toIndex = Math.max(0, Math.min(intent.toIndex, datasets.length - 1));
  if (fromIndex === toIndex) return undefined;

  const dataset = datasets[fromIndex];
  if (!dataset) return undefined;
  const next = [...datasets];
  next.splice(fromIndex, 1);
  next.splice(toIndex, 0, dataset);
  return next;
}

export function createAddRuntimeHttpDatasetCommand(
  input: { readonly name?: string; readonly fallbackName?: string } = {},
): DocumentCommand<AddRuntimeHttpDatasetCommandOutput> {
  const intent: RuntimeDatasetValueIntent = {
    dataset: createDefaultRuntimeHttpDatasetWithIdentity(
      allocateCommandIdentity("Runtime dataset ID"),
      input,
    ),
  };
  return issueDocumentCommand({ type: "runtime-dataset.add" }, intent, (draft, frozenIntent) => {
    const next = resolveRuntimeDatasetsWithAddedDataset(draft.runtimeDatasets ?? [], frozenIntent);
    if (!next) return {};
    draft.runtimeDatasets = next;
    return { output: { datasetId: frozenIntent.dataset.id } };
  });
}

export function createUpdateRuntimeHttpDatasetCommand(input: {
  readonly dataset: RuntimeHttpDataset;
}): DocumentCommand {
  const intent: RuntimeDatasetValueIntent = {
    dataset: projectRuntimeDatasetReplacement(input.dataset),
  };
  return issueDocumentCommand({ type: "runtime-dataset.update" }, intent, (draft, frozenIntent) => {
    const next = resolveRuntimeDatasetsWithUpdatedDataset(
      draft.runtimeDatasets ?? [],
      frozenIntent,
    );
    if (next) draft.runtimeDatasets = next;
    return {};
  });
}

export function createDuplicateRuntimeHttpDatasetCommand(input: {
  readonly sourceDataset: RuntimeHttpDataset;
  readonly nameSuffix?: string;
}): DocumentCommand<DuplicateRuntimeHttpDatasetCommandOutput> {
  const intent = projectRuntimeDatasetDuplicateIntent(input);
  return issueDocumentCommand(
    { type: "runtime-dataset.duplicate" },
    intent,
    (draft, frozenIntent) => {
      const next = resolveRuntimeDatasetsWithDuplicatedDataset(
        draft.runtimeDatasets ?? [],
        frozenIntent,
      );
      if (!next) return {};
      draft.runtimeDatasets = next;
      return { output: { datasetId: frozenIntent.copy.id } };
    },
  );
}

export function createRemoveRuntimeHttpDatasetCommand(input: {
  readonly datasetId: string;
}): DocumentCommand {
  const intent: RuntimeDatasetTargetIntent = {
    datasetId: requireNonBlankIdentity(input.datasetId, "Runtime dataset ID"),
  };
  return issueDocumentCommand({ type: "runtime-dataset.remove" }, intent, (draft, frozenIntent) => {
    const next = resolveRuntimeDatasetsWithRemovedDataset(
      draft.runtimeDatasets ?? [],
      frozenIntent,
    );
    if (next) draft.runtimeDatasets = next;
    return {};
  });
}

export function createSetRuntimeHttpDatasetEnabledCommand(input: {
  readonly datasetId: string;
  readonly enabled: boolean;
}): DocumentCommand {
  const intent: RuntimeDatasetEnabledIntent = {
    datasetId: requireNonBlankIdentity(input.datasetId, "Runtime dataset ID"),
    enabled: typeof input.enabled === "boolean" ? input.enabled : null,
  };
  return issueDocumentCommand(
    { type: "runtime-dataset.set-enabled" },
    intent,
    (draft, frozenIntent) => {
      const next = resolveRuntimeDatasetsWithEnabledDataset(
        draft.runtimeDatasets ?? [],
        frozenIntent,
      );
      if (next) draft.runtimeDatasets = next;
      return {};
    },
  );
}

export function createReorderRuntimeHttpDatasetCommand(input: {
  readonly datasetId: string;
  readonly toIndex: number;
}): DocumentCommand {
  const intent: RuntimeDatasetReorderIntent = {
    datasetId: requireNonBlankIdentity(input.datasetId, "Runtime dataset ID"),
    toIndex: Number.isFinite(input.toIndex) ? Math.trunc(input.toIndex) : null,
  };
  return issueDocumentCommand(
    { type: "runtime-dataset.reorder" },
    intent,
    (draft, frozenIntent) => {
      const next = resolveRuntimeDatasetsWithReorderedDataset(
        draft.runtimeDatasets ?? [],
        frozenIntent,
      );
      if (next) draft.runtimeDatasets = next;
      return {};
    },
  );
}
