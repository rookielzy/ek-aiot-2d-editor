import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createHttpPollingBindingValuesConnector,
  type HttpPollingConnectorError,
} from "../runtime/connectors/httpPolling";
import {
  createWebSocketBindingValuesConnector,
  type WebSocketConnectorError,
} from "../runtime/connectors/webSocket";
import type { BindingValues } from "../types/runtime";

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readonly CONNECTING = FakeWebSocket.CONNECTING;
  readonly OPEN = FakeWebSocket.OPEN;
  readonly CLOSING = FakeWebSocket.CLOSING;
  readonly CLOSED = FakeWebSocket.CLOSED;

  binaryType: BinaryType = "blob";
  bufferedAmount = 0;
  extensions = "";
  protocol = "";
  readyState = FakeWebSocket.CONNECTING;
  url: string;

  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  sent: string[] = [];

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }

  pushMessage(data: unknown): void {
    this.onmessage?.(new MessageEvent("message", { data }));
  }

  send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
    this.sent.push(typeof data === "string" ? data : String(data));
  }

  close(code?: number, reason?: string): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.(new CloseEvent("close", { code: code ?? 1000, reason: reason ?? "" }));
  }
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("runtime connectors", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("httpPolling 能处理 snapshot + patch 并输出最新 binding values", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          v: 1,
          kind: "snapshot",
          values: { "device-1:temp": 25 },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          v: 1,
          kind: "patch",
          values: { "device-1:hum": 60 },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const updates: BindingValues[] = [];
    const errors: HttpPollingConnectorError[] = [];

    const connector = createHttpPollingBindingValuesConnector({
      url: "https://example.com/runtime",
      intervalMs: 5,
      minFlushIntervalMs: 0,
      keys: ["device-1:temp"],
      onUpdate: (values) => {
        updates.push({ ...values });
      },
      onError: (error) => {
        errors.push(error);
      },
    });

    connector.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5);
    connector.stop();

    expect(errors).toEqual([]);
    expect(updates).toContainEqual({ "device-1:temp": 25 });
    expect(updates.at(-1)).toEqual({ "device-1:temp": 25, "device-1:hum": 60 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("httpPolling 在响应不可解析时上报 parse 错误", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("not-json", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const errors: HttpPollingConnectorError[] = [];
    const connector = createHttpPollingBindingValuesConnector({
      url: "https://example.com/runtime",
      intervalMs: 10,
      minFlushIntervalMs: 0,
      onUpdate: () => {
        void 0;
      },
      onError: (error) => {
        errors.push(error);
      },
    });

    connector.start();
    await vi.advanceTimersByTimeAsync(0);
    connector.stop();

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ kind: "parse" });
  });

  it("webSocket 连接器可发送订阅消息、接收更新并上报协议错误", () => {
    vi.stubGlobal("WebSocket", FakeWebSocket as unknown as typeof WebSocket);

    const updates: BindingValues[] = [];
    const errors: WebSocketConnectorError[] = [];

    const connector = createWebSocketBindingValuesConnector({
      url: "wss://example.com/runtime",
      minFlushIntervalMs: 0,
      keys: ["device-1:temp"],
      onUpdate: (values) => {
        updates.push({ ...values });
      },
      onError: (error) => {
        errors.push(error);
      },
    });

    connector.start();
    const socket = FakeWebSocket.instances[0];
    expect(socket).toBeDefined();
    if (!socket) return;

    socket.open();
    expect(socket.sent).toHaveLength(1);
    expect(JSON.parse(socket.sent[0] ?? "{}").kind).toBe("subscribe");

    socket.pushMessage(
      JSON.stringify({
        v: 1,
        kind: "snapshot",
        values: { "device-1:temp": 25 },
      }),
    );
    expect(updates.at(-1)).toEqual({ "device-1:temp": 25 });

    connector.setKeys(["device-1:temp", "device-1:hum"]);
    expect(socket.sent).toHaveLength(3);
    expect(JSON.parse(socket.sent[1] ?? "{}").kind).toBe("unsubscribe");
    expect(JSON.parse(socket.sent[2] ?? "{}").kind).toBe("subscribe");

    socket.pushMessage(JSON.stringify({ v: 1, kind: "error", message: "forbidden", code: "403" }));
    expect(errors.at(-1)).toMatchObject({ kind: "protocol", message: "forbidden", code: "403" });

    connector.stop();
  });
});
