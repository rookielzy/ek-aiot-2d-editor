import {
  collectBoundDataConnectionIds,
  createCoreDataService,
  projectDataSourceRuntimeValues,
  type BindingValues,
  type CoreDataService,
  type DataCredentialDescriptor,
  type DataDeviceRealtimeState,
  type DataRequestExecutor,
  type DataResponseDescriptor,
  type EditorDocument,
  type ProjectedDataSourceRuntimeValues,
} from "@ek-aiot/2d-editor-core";

export interface FetchDataRequestExecutorOptions {
  readonly credentials?: Readonly<Record<string, string>>;
  readonly fetch?: typeof globalThis.fetch;
}

/**
 * Reference browser `fetch` executor for `@ek-aiot/2d-editor-core`'s
 * `CoreDataService`. Plaintext secrets stay in host memory and are injected by
 * `credentialRef` onto a cloned header map before dispatching the request.
 */
export function createFetchDataRequestExecutor(
  options: FetchDataRequestExecutorOptions = {},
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
      if (!Object.keys(headers).some((name) => name.toLowerCase() === "content-type")) {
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

export interface DataSourceRuntimeBridge {
  readonly service: CoreDataService;
  start(): void;
  stop(): void;
  setDocument(document: EditorDocument): void;
  setHostBindingValues(values: BindingValues): void;
  setCredentials(credentials: readonly DataCredentialDescriptor[]): void;
  setAuthRevision(revision: number): void;
  dispose(): void;
}

export interface DataSourceRuntimeBridgeOptions {
  readonly initialDocument: EditorDocument;
  readonly executor: DataRequestExecutor | null;
  readonly credentials?: readonly DataCredentialDescriptor[];
  readonly authRevision?: number;
  readonly hostBindingValues?: BindingValues;
  readonly onUpdate: (projected: ProjectedDataSourceRuntimeValues) => void;
}

/**
 * Core-only display-mode bridge connecting `EditorDocument.dataSources` to
 * `StageHandle.setBindingValues(bindingValues, nodeBindingValues, nodeEnumLabels)`.
 */
export function createDataSourceRuntimeBridge(
  options: DataSourceRuntimeBridgeOptions,
): DataSourceRuntimeBridge {
  let currentDocument = options.initialDocument;
  let hostBindingValues: BindingValues = { ...(options.hostBindingValues ?? {}) };
  let active = false;
  const documentListeners = new Set<() => void>();
  const realtimeStates = new Map<string, DataDeviceRealtimeState>();
  const subscriptions = new Map<string, () => void>();

  const service = createCoreDataService({
    getSnapshot: () => ({ dataSources: currentDocument.dataSources }),
    subscribeSnapshot: (listener) => {
      documentListeners.add(listener);
      return () => {
        documentListeners.delete(listener);
      };
    },
    executor: options.executor,
    credentials: options.credentials,
    authRevision: options.authRevision,
  });

  function emitProjection(): void {
    options.onUpdate(
      projectDataSourceRuntimeValues({
        snapshot: currentDocument,
        realtimeByConnectionId: active ? realtimeStates : undefined,
        hostBindingValues,
      }),
    );
  }

  function collectActiveConnectionIds(): string[] {
    const ids = new Set<string>(collectBoundDataConnectionIds(currentDocument));
    const hasPipeFlowBinding = currentDocument.nodes.some(
      (node) =>
        node.geometryData?.kind === "pipe_path" &&
        node.geometryData.flowEnabled &&
        (Boolean(node.geometryData.flowBindingKey?.trim()) ||
          Boolean(node.geometryData.flowSpeedBindingKey?.trim())),
    );
    if (hasPipeFlowBinding) {
      for (const [connectionId, connection] of Object.entries(
        currentDocument.dataSources.connections,
      )) {
        if (connection.deviceEndpoints?.deviceRealtime) {
          ids.add(connectionId);
        }
      }
    }
    return [...ids].sort((left, right) => left.localeCompare(right));
  }

  function reconcileSubscriptions(): void {
    const desired = active ? new Set(collectActiveConnectionIds()) : new Set<string>();
    for (const [connectionId, unsubscribe] of subscriptions.entries()) {
      if (!desired.has(connectionId)) {
        unsubscribe();
        subscriptions.delete(connectionId);
        realtimeStates.delete(connectionId);
      }
    }
    for (const connectionId of desired) {
      if (subscriptions.has(connectionId)) continue;
      const unsubscribe = service.subscribeDeviceRealtime(connectionId, (state) => {
        realtimeStates.set(connectionId, state);
        emitProjection();
      });
      subscriptions.set(connectionId, unsubscribe);
    }
    emitProjection();
  }

  return {
    service,
    start() {
      if (active) return;
      active = true;
      reconcileSubscriptions();
    },
    stop() {
      if (!active) return;
      active = false;
      reconcileSubscriptions();
    },
    setDocument(document) {
      currentDocument = document;
      for (const listener of documentListeners) {
        listener();
      }
      reconcileSubscriptions();
    },
    setHostBindingValues(values) {
      hostBindingValues = { ...values };
      emitProjection();
    },
    setCredentials(credentials) {
      service.setHostCapabilities({ credentials });
    },
    setAuthRevision(authRevision) {
      service.setHostCapabilities({ authRevision });
    },
    dispose() {
      active = false;
      reconcileSubscriptions();
      service.dispose();
    },
  };
}
