import type {
  DataCredentialDescriptor,
  DataRequestExecutor,
  DataResponseDescriptor,
} from "@ek-aiot/2d-editor-core";

export const PLAYGROUND_DATA_CREDENTIALS: readonly DataCredentialDescriptor[] = Object.freeze([
  Object.freeze({
    ref: "local-bearer",
    label: "Local Fixture Bearer Token",
    available: true,
  }),
  Object.freeze({
    ref: "local-api-key",
    label: "Local Fixture API Key",
    available: true,
  }),
]);

export const PLAYGROUND_CREDENTIAL_SECRETS: Readonly<Record<string, string>> = Object.freeze({
  "local-bearer": "local-fixture-token",
  "local-api-key": "local-fixture-key",
});

export interface CreateFetchDataRequestExecutorOptions {
  readonly credentials?: Readonly<Record<string, string>>;
  readonly fetch?: typeof globalThis.fetch;
}

export function resolveLocalDataSourceBaseUrl(): string {
  if (
    typeof window !== "undefined" &&
    typeof window.location?.origin === "string" &&
    /^https?:\/\//i.test(window.location.origin)
  ) {
    return `${window.location.origin}/local-api`;
  }
  return "http://127.0.0.1:4310";
}

function hasHeaderCaseInsensitive(
  headers: Readonly<Record<string, string>>,
  name: string,
): boolean {
  const lowered = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === lowered);
}

/**
 * Reference browser `fetch` implementation of `DataRequestExecutor`.
 *
 * Host applications own network execution and credential secret injection so
 * plaintext tokens never enter `EditorDocument` or `@ek-aiot/2d-editor-core`.
 */
export function createFetchDataRequestExecutor(
  options: CreateFetchDataRequestExecutorOptions = {},
): DataRequestExecutor {
  const secrets = options.credentials ?? {};
  const fetchImpl = options.fetch ?? globalThis.fetch;

  return async (request): Promise<DataResponseDescriptor> => {
    const headers: Record<string, string> = { ...request.headers };

    if (request.auth.kind === "bearer") {
      const secret = Object.prototype.hasOwnProperty.call(secrets, request.auth.credentialRef)
        ? secrets[request.auth.credentialRef]
        : undefined;
      if (secret !== undefined) {
        headers.Authorization = `Bearer ${secret}`;
      }
    } else if (request.auth.kind === "api-key") {
      const secret = Object.prototype.hasOwnProperty.call(secrets, request.auth.credentialRef)
        ? secrets[request.auth.credentialRef]
        : undefined;
      if (secret !== undefined) {
        headers[request.auth.headerName] = secret;
      }
    }

    let body: string | undefined;
    if (request.body !== null) {
      body = JSON.stringify(request.body);
      if (!hasHeaderCaseInsensitive(headers, "content-type")) {
        headers["Content-Type"] = "application/json";
      }
    }

    const response = await fetchImpl(request.url, {
      method: request.method,
      headers,
      body,
      signal: request.signal,
    });

    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      responseHeaders[name] = value;
    });

    return {
      status: response.status,
      body: await response.text(),
      contentType: response.headers.get("content-type"),
      headers: responseHeaders,
    };
  };
}
