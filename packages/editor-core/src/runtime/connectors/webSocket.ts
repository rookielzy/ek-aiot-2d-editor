import type { BindingValues } from "../../types/runtime";
import {
  parseBindingValuesServerMessageV1,
  reduceBindingValuesByServerMessageV1,
  type BindingValuesServerMessageV1,
} from "../protocolV1";
import { stringifyBindingValuesClientMessageV1 } from "../protocolV1Client";

import type { BindingValuesConnector } from "./httpPolling";

export type WebSocketConnectorError =
  | { kind: "ws"; message: string }
  | { kind: "parse"; message: string }
  | { kind: "protocol"; message: string; code?: string }
  | { kind: "client"; message: string };

export interface WebSocketBindingValuesConnectorOptions {
  url: string | (() => string);
  protocols?: string | string[];

  minFlushIntervalMs?: number;

  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;

  keys?: readonly string[];

  parseMessage?: (text: string) => BindingValuesServerMessageV1 | null;

  onUpdate: (values: BindingValues) => void;
  onError?: (error: WebSocketConnectorError) => void;
}

function resolveNonNegativeFiniteNumber(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return fallback;
  return value;
}

function resolveNonEmptyString(value: string, fallback: string): string {
  if (value.trim().length === 0) return fallback;
  return value;
}

export function createWebSocketBindingValuesConnector(
  options: WebSocketBindingValuesConnectorOptions,
): BindingValuesConnector {
  const minFlushIntervalMs = resolveNonNegativeFiniteNumber(options.minFlushIntervalMs, 200);

  const reconnectBaseDelayMs = resolveNonNegativeFiniteNumber(options.reconnectBaseDelayMs, 500);
  const reconnectMaxDelayMs = Math.max(
    reconnectBaseDelayMs,
    resolveNonNegativeFiniteNumber(options.reconnectMaxDelayMs, 30000),
  );

  const protocols = options.protocols;

  let keys = options.keys;

  let running = false;
  let runId = 0;

  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;

  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let lastFlushAt = 0;
  let dirty = false;

  let current: BindingValues = {};

  function isActive(targetRunId: number): boolean {
    return running && runId === targetRunId;
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  function clearFlushTimer(): void {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
  }

  function emitError(targetRunId: number, error: WebSocketConnectorError): void {
    if (!isActive(targetRunId)) return;
    options.onError?.(error);
  }

  function flushNow(targetRunId: number): void {
    if (!isActive(targetRunId)) return;
    if (!dirty) return;
    dirty = false;
    lastFlushAt = Date.now();
    options.onUpdate(current);
  }

  function scheduleFlush(targetRunId: number): void {
    if (!isActive(targetRunId)) return;
    dirty = true;

    const now = Date.now();
    const elapsed = now - lastFlushAt;

    if (elapsed >= minFlushIntervalMs && flushTimer === null) {
      flushNow(targetRunId);
      return;
    }

    if (flushTimer !== null) return;
    const delay = Math.max(0, minFlushIntervalMs - elapsed);

    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushNow(targetRunId);
    }, delay);
  }

  function resolveUrl(targetRunId: number): string | null {
    try {
      const url = typeof options.url === "function" ? options.url() : options.url;
      if (url.trim().length === 0) {
        emitError(targetRunId, { kind: "client", message: "Invalid url: non-empty string" });
        return null;
      }
      return url;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === "string" && error.length > 0
            ? error
            : "Invalid url";
      emitError(targetRunId, { kind: "client", message });
      return null;
    }
  }

  function resolveCloseMessage(event: CloseEvent): string {
    const reason =
      event.reason && event.reason.trim().length > 0 ? `, reason="${event.reason}"` : "";
    return resolveNonEmptyString(
      `WebSocket closed: code=${event.code}${reason}`,
      "WebSocket closed",
    );
  }

  function scheduleReconnect(targetRunId: number): void {
    if (!isActive(targetRunId)) return;
    if (reconnectTimer !== null) return;

    const delay = Math.min(
      reconnectMaxDelayMs,
      reconnectBaseDelayMs * 2 ** Math.max(0, reconnectAttempt),
    );
    reconnectAttempt += 1;

    reconnectTimer = setTimeout(
      () => {
        reconnectTimer = null;
        connect(targetRunId);
      },
      Math.max(0, delay),
    );
  }

  function sendClientMessage(
    targetRunId: number,
    kind: "subscribe" | "unsubscribe",
    keys: readonly string[],
  ): void {
    if (!isActive(targetRunId)) return;
    const socket = ws;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    if (keys.length === 0) return;

    const result = stringifyBindingValuesClientMessageV1({ kind, keys, ts: Date.now() });
    if (!result.ok) {
      emitError(targetRunId, { kind: "client", message: result.error });
      return;
    }

    try {
      socket.send(result.value);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === "string" && error.length > 0
            ? error
            : "WebSocket send failed";
      emitError(targetRunId, { kind: "ws", message });
    }
  }

  function onServerMessage(targetRunId: number, text: string): void {
    let message: BindingValuesServerMessageV1 | null = null;

    const parseMessage = options.parseMessage;
    if (parseMessage) {
      try {
        message = parseMessage(text);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : typeof error === "string" && error.length > 0
              ? error
              : "Invalid message";
        emitError(targetRunId, { kind: "parse", message });
        return;
      }

      if (message === null) {
        emitError(targetRunId, { kind: "parse", message: "Invalid message" });
        return;
      }
    } else {
      const result = parseBindingValuesServerMessageV1(text);
      if (!result.ok) {
        emitError(targetRunId, { kind: "parse", message: result.error });
        return;
      }
      message = result.value;
    }

    if (!isActive(targetRunId)) return;

    if (message.kind === "error") {
      emitError(targetRunId, { kind: "protocol", message: message.message, code: message.code });
      return;
    }

    current = reduceBindingValuesByServerMessageV1(current, message);
    scheduleFlush(targetRunId);
  }

  function connect(targetRunId: number): void {
    if (!isActive(targetRunId)) return;

    if (typeof WebSocket === "undefined") {
      emitError(targetRunId, { kind: "client", message: "WebSocket is not available" });
      scheduleReconnect(targetRunId);
      return;
    }

    if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return;

    const url = resolveUrl(targetRunId);
    if (!url) {
      scheduleReconnect(targetRunId);
      return;
    }

    try {
      const nextWs = protocols === undefined ? new WebSocket(url) : new WebSocket(url, protocols);
      ws = nextWs;

      nextWs.onopen = () => {
        if (!isActive(targetRunId)) return;
        reconnectAttempt = 0;
        clearReconnectTimer();
        const nextKeys = keys;
        if (nextKeys && nextKeys.length > 0) sendClientMessage(targetRunId, "subscribe", nextKeys);
      };

      nextWs.onmessage = (event) => {
        if (!isActive(targetRunId)) return;
        const data = event.data;
        if (typeof data !== "string") {
          emitError(targetRunId, { kind: "parse", message: "Invalid message: expected string" });
          return;
        }
        onServerMessage(targetRunId, data);
      };

      nextWs.onclose = (event) => {
        if (ws === nextWs) ws = null;
        if (!isActive(targetRunId)) return;
        emitError(targetRunId, { kind: "ws", message: resolveCloseMessage(event) });
        scheduleReconnect(targetRunId);
      };

      nextWs.onerror = () => {
        if (!isActive(targetRunId)) return;
        emitError(targetRunId, { kind: "ws", message: "WebSocket error" });
      };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === "string" && error.length > 0
            ? error
            : "WebSocket connect failed";
      emitError(targetRunId, { kind: "client", message });
      ws = null;
      scheduleReconnect(targetRunId);
    }
  }

  function start(): void {
    if (running) return;
    running = true;
    reconnectAttempt = 0;
    dirty = false;
    lastFlushAt = 0;
    const targetRunId = runId;
    connect(targetRunId);
  }

  function stop(): void {
    if (!running) return;
    running = false;
    runId += 1;
    clearReconnectTimer();
    clearFlushTimer();
    dirty = false;

    const socket = ws;
    ws = null;
    if (!socket) return;
    try {
      socket.close();
    } catch {
      void 0;
    }
  }

  function setKeys(nextKeys?: readonly string[]): void {
    const prevKeys = keys;
    keys = nextKeys;
    if (!running) return;

    const targetRunId = runId;
    const socket = ws;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    if (prevKeys && prevKeys.length > 0) sendClientMessage(targetRunId, "unsubscribe", prevKeys);
    if (nextKeys && nextKeys.length > 0) sendClientMessage(targetRunId, "subscribe", nextKeys);
  }

  return { start, stop, setKeys };
}
