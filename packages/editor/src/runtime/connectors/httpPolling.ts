import type { BindingValues } from "../../types/runtime";
import {
  parseBindingValuesServerMessageV1,
  reduceBindingValuesByServerMessageV1,
  type BindingValuesServerMessageV1,
} from "../protocolV1";

export type HttpPollingConnectorError =
  | { kind: "network"; message: string }
  | { kind: "http"; message: string; status: number }
  | { kind: "parse"; message: string }
  | { kind: "protocol"; message: string; code?: string };

export interface BindingValuesConnector {
  start: () => void;
  stop: () => void;
  setKeys: (keys?: readonly string[]) => void;
}

export interface HttpPollingBindingValuesConnectorOptions {
  url: string;

  intervalMs?: number;
  minFlushIntervalMs?: number;

  keys?: readonly string[];

  headers?: Record<string, string> | (() => Record<string, string>);

  parseMessage?: (text: string) => BindingValuesServerMessageV1 | null;

  onUpdate: (values: BindingValues) => void;
  onError?: (error: HttpPollingConnectorError) => void;
}

function resolveNonNegativeFiniteNumber(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return fallback;
  return value;
}

export function createHttpPollingBindingValuesConnector(
  options: HttpPollingBindingValuesConnectorOptions,
): BindingValuesConnector {
  const url = options.url;
  const intervalMs = resolveNonNegativeFiniteNumber(options.intervalMs, 5000);
  const minFlushIntervalMs = resolveNonNegativeFiniteNumber(options.minFlushIntervalMs, 200);

  let keys = options.keys;

  let running = false;
  let runId = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let abort: AbortController | null = null;
  let inFlight = false;

  let current: BindingValues = {};

  let lastFlushAt = 0;
  let dirty = false;

  function isActive(targetRunId: number): boolean {
    return running && runId === targetRunId;
  }

  function clearTickTimer(): void {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function clearFlushTimer(): void {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
  }

  function emitError(targetRunId: number, error: HttpPollingConnectorError): void {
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

  function scheduleNextTick(targetRunId: number, delayMs: number): void {
    if (!isActive(targetRunId)) return;
    clearTickTimer();
    timer = setTimeout(
      () => {
        timer = null;
        void tick(targetRunId);
      },
      Math.max(0, delayMs),
    );
  }

  function resolveHeaders(): Record<string, string> {
    const headers = options.headers;
    if (!headers) return {};
    if (typeof headers === "function") return headers();
    return headers;
  }

  async function tick(targetRunId: number): Promise<void> {
    if (!isActive(targetRunId)) return;
    if (inFlight) return;

    inFlight = true;
    const controller = new AbortController();
    abort = controller;

    try {
      const resolvedHeaders = resolveHeaders();
      const headers: Record<string, string> = {
        "content-type": "application/json",
        ...resolvedHeaders,
      };

      const resolvedKeys = keys;
      const payload = resolvedKeys ? { keys: [...resolvedKeys] } : {};

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!isActive(targetRunId)) return;

      if (!response.ok) {
        emitError(targetRunId, {
          kind: "http",
          status: response.status,
          message: `HTTP error: ${response.status}`,
        });
        return;
      }

      const text = await response.text();
      if (!isActive(targetRunId)) return;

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
        emitError(targetRunId, {
          kind: "protocol",
          message: message.message,
          code: message.code,
        });
        return;
      }

      current = reduceBindingValuesByServerMessageV1(current, message);
      scheduleFlush(targetRunId);
    } catch (error) {
      if (!isActive(targetRunId)) return;
      const message =
        error instanceof Error
          ? error.message
          : typeof error === "string" && error.length > 0
            ? error
            : "Network error";
      emitError(targetRunId, { kind: "network", message });
    } finally {
      if (abort === controller) abort = null;
      inFlight = false;
      if (isActive(targetRunId)) scheduleNextTick(targetRunId, intervalMs);
    }
  }

  function start(): void {
    if (running) return;
    running = true;
    const targetRunId = runId;
    scheduleNextTick(targetRunId, 0);
  }

  function stop(): void {
    if (!running) return;
    running = false;
    runId += 1;
    clearTickTimer();
    clearFlushTimer();
    abort?.abort();
    abort = null;
    inFlight = false;
  }

  function setKeys(nextKeys?: readonly string[]): void {
    keys = nextKeys;
  }

  return { start, stop, setKeys };
}
