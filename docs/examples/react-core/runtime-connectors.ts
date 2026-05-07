import {
  collectRequiredBindingKeys,
  createHttpPollingBindingValuesConnector,
  createRuntimeHttpDatasetConnector,
  createWebSocketBindingValuesConnector,
  type BindingValues,
  type BindingValuesConnector,
  type EditorDocument,
  type HttpPollingConnectorError,
  type RuntimeDatasetVariableValues,
  type RuntimeHttpDatasetConnector,
  type RuntimeHttpDatasetConnectorError,
  type WebSocketConnectorError,
} from "@ek-aiot/2d-editor-core";

export interface RuntimeBindingBridge {
  start: () => void;
  stop: () => void;
  setDocument: (document: EditorDocument) => void;
}

export interface RuntimeDatasetBindingBridge extends RuntimeBindingBridge {
  setVariables: (variables: RuntimeDatasetVariableValues) => void;
}

export interface HttpRuntimeBindingBridgeOptions {
  url: string;
  initialDocument?: EditorDocument;
  intervalMs?: number;
  minFlushIntervalMs?: number;
  headers?: Record<string, string> | (() => Record<string, string>);
  onUpdate: (values: BindingValues) => void;
  onError?: (error: HttpPollingConnectorError) => void;
}

export interface WebSocketRuntimeBindingBridgeOptions {
  url: string | (() => string);
  initialDocument?: EditorDocument;
  protocols?: string | string[];
  minFlushIntervalMs?: number;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
  onUpdate: (values: BindingValues) => void;
  onError?: (error: WebSocketConnectorError) => void;
}

export interface HttpDatasetRuntimeBindingBridgeOptions {
  initialDocument: EditorDocument;
  variables?: RuntimeDatasetVariableValues;
  minFlushIntervalMs?: number;
  onUpdate: (values: BindingValues) => void;
  onError?: (error: RuntimeHttpDatasetConnectorError) => void;
}

function createRuntimeBindingBridge(params: {
  connector: BindingValuesConnector;
  initialDocument?: EditorDocument;
}): RuntimeBindingBridge {
  const { connector } = params;

  if (params.initialDocument) {
    connector.setKeys(collectRequiredBindingKeys(params.initialDocument));
  }

  return {
    start() {
      connector.start();
    },
    stop() {
      connector.stop();
    },
    setDocument(document) {
      connector.setKeys(collectRequiredBindingKeys(document));
    },
  };
}

export function createHttpRuntimeBindingBridge(
  options: HttpRuntimeBindingBridgeOptions,
): RuntimeBindingBridge {
  const connector = createHttpPollingBindingValuesConnector({
    url: options.url,
    intervalMs: options.intervalMs,
    minFlushIntervalMs: options.minFlushIntervalMs,
    headers: options.headers,
    onUpdate: options.onUpdate,
    onError: options.onError,
    keys: options.initialDocument ? collectRequiredBindingKeys(options.initialDocument) : undefined,
  });

  return createRuntimeBindingBridge({
    connector,
    initialDocument: options.initialDocument,
  });
}

export function createWebSocketRuntimeBindingBridge(
  options: WebSocketRuntimeBindingBridgeOptions,
): RuntimeBindingBridge {
  const connector = createWebSocketBindingValuesConnector({
    url: options.url,
    protocols: options.protocols,
    minFlushIntervalMs: options.minFlushIntervalMs,
    reconnectBaseDelayMs: options.reconnectBaseDelayMs,
    reconnectMaxDelayMs: options.reconnectMaxDelayMs,
    onUpdate: options.onUpdate,
    onError: options.onError,
    keys: options.initialDocument ? collectRequiredBindingKeys(options.initialDocument) : undefined,
  });

  return createRuntimeBindingBridge({
    connector,
    initialDocument: options.initialDocument,
  });
}

export function createHttpDatasetRuntimeBindingBridge(
  options: HttpDatasetRuntimeBindingBridgeOptions,
): RuntimeDatasetBindingBridge {
  const connector: RuntimeHttpDatasetConnector = createRuntimeHttpDatasetConnector({
    datasets: options.initialDocument.runtimeDatasets ?? [],
    variables: options.variables,
    keys: collectRequiredBindingKeys(options.initialDocument),
    minFlushIntervalMs: options.minFlushIntervalMs,
    onUpdate: options.onUpdate,
    onError: options.onError,
  });

  return {
    start() {
      connector.start();
    },
    stop() {
      connector.stop();
    },
    setDocument(document) {
      connector.setDatasets(document.runtimeDatasets ?? []);
      connector.setKeys(collectRequiredBindingKeys(document));
    },
    setVariables(variables) {
      connector.setVariables(variables);
    },
  };
}
