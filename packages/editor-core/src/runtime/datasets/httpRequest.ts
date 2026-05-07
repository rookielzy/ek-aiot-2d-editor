import type {
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetRequest,
} from "../../types/schema";
import {
  type RuntimeDatasetVariableValues,
  resolveRuntimeDatasetStringTemplate,
} from "./placeholders";

export type RuntimeDatasetRequestBuildErrorKind =
  | "missing-variable"
  | "invalid-url"
  | "invalid-body";

export interface RuntimeDatasetRequestBuildError {
  kind: RuntimeDatasetRequestBuildErrorKind;
  path: string;
  message: string;
}

export interface RuntimeDatasetFetchRequest {
  url: string;
  init: RequestInit;
}

export type BuildRuntimeDatasetFetchRequestResult =
  | { ok: true; request: RuntimeDatasetFetchRequest }
  | { ok: false; error: RuntimeDatasetRequestBuildError };

function enabledEntries(entries: readonly RuntimeHttpDatasetEntry[]): RuntimeHttpDatasetEntry[] {
  return entries.filter((entry) => entry.enabled);
}

function resolveTemplate(params: {
  template: string;
  variables: RuntimeDatasetVariableValues;
  path: string;
}): { ok: true; value: string } | { ok: false; error: RuntimeDatasetRequestBuildError } {
  const result = resolveRuntimeDatasetStringTemplate(params);
  if (result.ok) return { ok: true, value: result.value };
  return {
    ok: false,
    error: { kind: "missing-variable", path: result.error.path, message: result.error.message },
  };
}

function resolveEntries(params: {
  entries: readonly RuntimeHttpDatasetEntry[];
  variables: RuntimeDatasetVariableValues;
  path: string;
}):
  | { ok: true; entries: Array<{ key: string; value: string }> }
  | {
      ok: false;
      error: RuntimeDatasetRequestBuildError;
    } {
  const entries: Array<{ key: string; value: string }> = [];
  for (const [index, entry] of enabledEntries(params.entries).entries()) {
    const key = entry.key.trim();
    if (key.length === 0) continue;
    const value = resolveTemplate({
      template: entry.value,
      variables: params.variables,
      path: `${params.path}[${index}].value`,
    });
    if (!value.ok) return value;
    entries.push({ key, value: value.value });
  }
  return { ok: true, entries };
}

function appendRequiredKeys(params: {
  request: RuntimeHttpDatasetRequest;
  target: URLSearchParams | Record<string, unknown>;
  keys: readonly string[];
}): void {
  if (!params.request.includeRequiredKeys) return;
  const key = params.request.requiredKeysParamName.trim();
  if (key.length === 0) return;
  if (params.target instanceof URLSearchParams) {
    params.target.set(key, params.keys.join(","));
    return;
  }
  params.target[key] = [...params.keys];
}

export function buildRuntimeDatasetFetchRequest(params: {
  dataset: RuntimeHttpDataset;
  variables?: RuntimeDatasetVariableValues;
  keys?: readonly string[];
  signal?: AbortSignal;
}): BuildRuntimeDatasetFetchRequestResult {
  const variables = params.variables ?? {};
  const keys = params.keys ?? [];
  const request = params.dataset.request;

  const resolvedUrl = resolveTemplate({
    template: request.url,
    variables,
    path: "request.url",
  });
  if (!resolvedUrl.ok) return resolvedUrl;

  let url: URL;
  try {
    url = new URL(resolvedUrl.value, globalThis.location?.href ?? "http://localhost/");
  } catch {
    return {
      ok: false,
      error: { kind: "invalid-url", path: "request.url", message: "Invalid dataset URL" },
    };
  }

  const query = resolveEntries({ entries: request.query, variables, path: "request.query" });
  if (!query.ok) return query;
  for (const entry of query.entries) url.searchParams.set(entry.key, entry.value);

  const headers = resolveEntries({ entries: request.headers, variables, path: "request.headers" });
  if (!headers.ok) return headers;

  const resolvedHeaders: Record<string, string> = {};
  for (const entry of headers.entries) resolvedHeaders[entry.key] = entry.value;

  const init: RequestInit = {
    method: request.method,
    headers: resolvedHeaders,
    signal: params.signal,
  };

  if (request.method === "GET") {
    appendRequiredKeys({ request, target: url.searchParams, keys });
    return { ok: true, request: { url: url.toString(), init } };
  }

  resolvedHeaders["content-type"] = resolvedHeaders["content-type"] ?? "application/json";
  const body: Record<string, unknown> = {};
  if (typeof request.bodyJson === "string" && request.bodyJson.trim().length > 0) {
    const bodyText = resolveTemplate({
      template: request.bodyJson,
      variables,
      path: "request.bodyJson",
    });
    if (!bodyText.ok) return bodyText;
    try {
      const parsed = JSON.parse(bodyText.value) as unknown;
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return {
          ok: false,
          error: {
            kind: "invalid-body",
            path: "request.bodyJson",
            message: "Dataset JSON body must be an object",
          },
        };
      }
      Object.assign(body, parsed);
    } catch (error) {
      return {
        ok: false,
        error: {
          kind: "invalid-body",
          path: "request.bodyJson",
          message: error instanceof Error ? error.message : "Invalid JSON body",
        },
      };
    }
  }

  appendRequiredKeys({ request, target: body, keys });
  init.body = JSON.stringify(body);

  return { ok: true, request: { url: url.toString(), init } };
}
