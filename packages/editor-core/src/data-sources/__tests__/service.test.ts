import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS,
  MAX_DATA_QUERY_RETRY_BACKOFF_MS,
  createCoreDataService,
  createEmptyDataSources,
  type DataConnection,
  type DataDeviceRealtimeItem,
  type DataDeviceRealtimeState,
  type DataQueryDraft,
  type DataRequestDescriptor,
  type DataRequestExecutor,
  type DataResponseDescriptor,
  type EditorDataSources,
} from "../index";

function createTestConnection(overrides: Partial<DataConnection> = {}): DataConnection {
  return {
    id: "conn-1",
    name: "Plant Telemetry",
    baseUrl: "https://iot.example.com/api",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 10_000,
    deviceEndpoints: {
      deviceList: {
        method: "GET",
        readOnly: true,
        path: "/devices",
        parameters: [],
      },
      deviceRealtime: {
        method: "GET",
        readOnly: true,
        path: "/devices/realtime",
        parameters: [],
      },
    },
    ...overrides,
  };
}

function createRealtimeRecord(
  deviceId: string,
  runningStatus = 1,
  temp = 24.5,
): DataDeviceRealtimeItem {
  return {
    deviceId,
    runningStatus,
    runningStatusEnum: [
      { value: 0, desc: "Stopped" },
      { value: 1, desc: "Running" },
    ],
    observedAt: "2026-04-02T08:00:00Z",
    data: [
      {
        key: "temp",
        desc: "Temperature",
        value: temp,
        valueType: "number",
        unit: "°C",
      },
    ],
  };
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): DataResponseDescriptor {
  return {
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
    ...(headers ? { headers } : {}),
  };
}

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createSnapshotStore(initial: EditorDataSources) {
  let dataSources = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => ({ dataSources }),
    subscribeSnapshot: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(next: EditorDataSources) {
      dataSources = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("CoreDataService manual query execution", () => {
  it("executes a manual draft, validates deviceEndpoint contract, and reports recordCount", async () => {
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });
    const requests: DataRequestDescriptor[] = [];
    const executor: DataRequestExecutor = async (request) => {
      requests.push(request);
      return jsonResponse([createRealtimeRecord("pump-01")]);
    };

    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor,
    });

    const draft: DataQueryDraft = {
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices/realtime",
      parameters: [],
    };
    const handle = service.executeQueryDraft(draft, { deviceEndpoint: "deviceRealtime" });
    const result = await handle.result;

    expect(result.status).toBe("success");
    expect(result.current).toBe(true);
    expect(result.recordCount).toBe(1);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe("https://iot.example.com/api/devices/realtime");
    expect(service.getState().run?.status).toBe("success");
    service.dispose();
  });

  it("rejects manual execution when executor is missing or credential is unavailable", async () => {
    const conn = createTestConnection({
      auth: { kind: "bearer", credentialRef: "cred-plant" },
    });
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });

    const serviceNoExec = createCoreDataService({
      getSnapshot: store.getSnapshot,
      executor: null,
    });
    const noExecResult = await serviceNoExec.executeQueryDraft({
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices",
      parameters: [],
    }).result;
    expect(noExecResult.status).toBe("error");
    expect(noExecResult.problems[0]?.code).toBe("executor-unavailable");
    serviceNoExec.dispose();

    const serviceNoCred = createCoreDataService({
      getSnapshot: store.getSnapshot,
      executor: async () => jsonResponse([]),
      credentials: [],
    });
    const noCredResult = await serviceNoCred.executeQueryDraft({
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices",
      parameters: [],
    }).result;
    expect(noCredResult.status).toBe("error");
    expect(noCredResult.problems[0]?.code).toBe("credential-unavailable");
    serviceNoCred.dispose();
  });

  it("handles timeout, manual cancel, and config-revision stale invalidation", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection({ timeoutMs: 250 });
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });

    const pending: Array<{
      deferred: ReturnType<typeof createDeferred<DataResponseDescriptor>>;
      signal: AbortSignal;
    }> = [];
    const executor: DataRequestExecutor = (request) => {
      const deferred = createDeferred<DataResponseDescriptor>();
      pending.push({ deferred, signal: request.signal });
      return deferred.promise;
    };

    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor,
    });

    // Timeout
    const timeoutHandle = service.executeQueryDraft({
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices",
      parameters: [],
    });
    await vi.advanceTimersByTimeAsync(250);
    const timeoutResult = await timeoutHandle.result;
    expect(timeoutResult.status).toBe("error");
    expect(timeoutResult.problems[0]?.code).toBe("request-timeout");
    expect(pending[0]?.signal.aborted).toBe(true);

    // Explicit cancel
    const cancelHandle = service.executeQueryDraft({
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices",
      parameters: [],
    });
    cancelHandle.cancel();
    const cancelResult = await cancelHandle.result;
    expect(cancelResult.status).toBe("cancelled");
    expect(pending[1]?.signal.aborted).toBe(true);

    // Config change marks in-flight run stale
    const staleHandle = service.executeQueryDraft({
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices",
      parameters: [],
    });
    store.update({
      connections: {
        [conn.id]: createTestConnection({ timeoutMs: 500 }),
      },
      bindings: {},
    });
    const staleResult = await staleHandle.result;
    expect(staleResult.status).toBe("stale");
    expect(staleResult.current).toBe(false);
    expect(service.getState().run).toBeNull();

    service.dispose();
  });

  it("isolates subscriber exceptions and fails runs cleanly after dispose", async () => {
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      executor: async () => jsonResponse([createRealtimeRecord("pump-01")]),
    });

    const healthyCalls: number[] = [];
    service.subscribe(() => {
      throw new Error("boom subscriber");
    });
    service.subscribe((state) => {
      healthyCalls.push(state.configRevision);
    });

    const result = await service.executeQueryDraft({
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices/realtime",
      parameters: [],
    }).result;
    expect(result.status).toBe("success");
    expect(healthyCalls.length).toBeGreaterThan(0);

    service.dispose();
    expect(service.disposed).toBe(true);

    const disposedResult = await service.executeQueryDraft({
      connectionId: conn.id,
      method: "GET",
      readOnly: true,
      path: "/devices/realtime",
      parameters: [],
    }).result;
    expect(disposedResult.status).toBe("error");
    expect(disposedResult.problems[0]?.code).toBe("service-disposed");
  });
});

describe("CoreDataService one-shot readDeviceEndpoint", () => {
  it("reads deviceList, respects AbortSignal, and aborts on config change or resetDeviceReads", async () => {
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });
    let callIndex = 0;
    const deferreds: Array<ReturnType<typeof createDeferred<DataResponseDescriptor>>> = [];
    const signals: AbortSignal[] = [];

    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: (request) => {
        callIndex += 1;
        signals.push(request.signal);
        if (callIndex === 1) {
          return Promise.resolve(jsonResponse([{ deviceId: "pump-01", deviceName: "Main Pump" }]));
        }
        const deferred = createDeferred<DataResponseDescriptor>();
        deferreds.push(deferred);
        return deferred.promise;
      },
    });

    const okResult = await service.readDeviceEndpoint(
      conn.id,
      "deviceList",
      new AbortController().signal,
    );
    expect(okResult).toEqual({
      ok: true,
      records: [{ deviceId: "pump-01", deviceName: "Main Pump" }],
    });

    // External caller abort
    const callerController = new AbortController();
    const abortedPromise = service.readDeviceEndpoint(
      conn.id,
      "deviceList",
      callerController.signal,
    );
    callerController.abort();
    const abortedResult = await abortedPromise;
    expect(abortedResult.ok).toBe(false);
    expect(signals[1]?.aborted).toBe(true);

    // Config change aborts active device read and bumps configRevision
    const beforeConfigRev = service.getState().configRevision;
    const invalidatedPromise = service.readDeviceEndpoint(
      conn.id,
      "deviceList",
      new AbortController().signal,
    );
    store.update({
      connections: {
        [conn.id]: createTestConnection({ name: "Plant Telemetry v2" }),
      },
      bindings: {},
    });
    const invalidatedResult = await invalidatedPromise;
    expect(invalidatedResult.ok).toBe(false);
    expect(service.getState().configRevision).toBeGreaterThan(beforeConfigRev);

    const revBeforeReset = service.getDeviceReadRevision();
    service.resetDeviceReads();
    expect(service.getDeviceReadRevision()).toBe(revBeforeReset + 1);

    service.dispose();
  });
});

describe("CoreDataService unified deviceRealtime scheduler", () => {
  it("performs zero idle traffic, polls GET 5s post-completion, and stops on unsubscribe", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });
    let calls = 0;
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: async () => {
        calls += 1;
        return jsonResponse([createRealtimeRecord("pump-01", 1, 20 + calls)]);
      },
    });

    // Zero traffic without subscribers
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toBe(0);

    const states: DataDeviceRealtimeState[] = [];
    const unsubscribe = service.subscribeDeviceRealtime(conn.id, (state) => {
      states.push(state);
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(states[states.length - 1]?.status).toBe("ready");
    expect(states[states.length - 1]?.recordsByDeviceId["pump-01"]?.data[0]?.value).toBe(21);

    // 4999ms later: still not polled yet
    await vi.advanceTimersByTimeAsync(DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS - 1);
    expect(calls).toBe(1);

    // At 5000ms post-completion: second poll runs
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);
    expect(service.getDeviceRealtime(conn.id, "pump-01").device?.data[0]?.value).toBe(22);

    // Unsubscribe halts polling completely
    unsubscribe();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(2);

    service.dispose();
  });

  it("executes POST deviceRealtime on-demand only without auto-polling or auto-retry", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection({
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: {
          method: "POST",
          readOnly: true,
          path: "/devices/realtime",
          parameters: [],
        },
      },
    });
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });
    let calls = 0;
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: async () => {
        calls += 1;
        if (calls === 1) {
          return jsonResponse({ error: "busy" }, 503);
        }
        return jsonResponse([createRealtimeRecord("pump-01", 1, 33)]);
      },
    });

    const unsubscribe = service.subscribeDeviceRealtime(conn.id, () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(service.getDeviceRealtimeState(conn.id).status).toBe("error");

    // No auto-retry or auto-poll even after long elapsed time
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toBe(1);

    // Explicit refreshDeviceRealtime triggers a fresh POST request
    const refreshed = await service.refreshDeviceRealtime(conn.id);
    expect(calls).toBe(2);
    expect(refreshed.status).toBe("ready");
    expect(refreshed.recordsByDeviceId["pump-01"]?.data[0]?.value).toBe(33);

    // Still no auto-poll after success
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(2);

    unsubscribe();
    service.dispose();
  });

  it("caps concurrent deviceRealtime requests at 4 and drains queued channels", async () => {
    vi.useFakeTimers();
    const connections: Record<string, DataConnection> = {};
    for (let index = 1; index <= 6; index += 1) {
      const id = `conn-${index}`;
      connections[id] = createTestConnection({
        id,
        name: `Plant ${index}`,
        baseUrl: `https://iot-${index}.example.com/api`,
      });
    }
    const store = createSnapshotStore({ connections, bindings: {} });

    let inFlight = 0;
    let peakInFlight = 0;
    const activeDeferreds: Array<{
      url: string;
      deferred: ReturnType<typeof createDeferred<DataResponseDescriptor>>;
    }> = [];

    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: (request) => {
        inFlight += 1;
        peakInFlight = Math.max(peakInFlight, inFlight);
        const deferred = createDeferred<DataResponseDescriptor>();
        activeDeferreds.push({ url: request.url, deferred });
        return deferred.promise.finally(() => {
          inFlight -= 1;
        });
      },
    });

    const unsubscribers = Object.keys(connections).map((id) =>
      service.subscribeDeviceRealtime(id, () => {}),
    );

    expect(activeDeferreds).toHaveLength(4);
    expect(peakInFlight).toBe(4);
    expect(service.getDeviceRealtimeState("conn-5").phase).toBe("queued");
    expect(service.getDeviceRealtimeState("conn-6").phase).toBe("queued");

    // Resolve first two -> remaining two queued channels start
    activeDeferreds[0]!.deferred.resolve(jsonResponse([createRealtimeRecord("d-1")]));
    activeDeferreds[1]!.deferred.resolve(jsonResponse([createRealtimeRecord("d-2")]));
    await vi.advanceTimersByTimeAsync(0);

    expect(activeDeferreds).toHaveLength(6);
    expect(peakInFlight).toBe(4);

    for (let index = 2; index < activeDeferreds.length; index += 1) {
      activeDeferreds[index]!.deferred.resolve(
        jsonResponse([createRealtimeRecord(`d-${index + 1}`)]),
      );
    }
    await vi.advanceTimersByTimeAsync(0);

    for (const id of Object.keys(connections)) {
      expect(service.getDeviceRealtimeState(id).status).toBe("ready");
    }

    for (const unsub of unsubscribers) unsub();
    service.dispose();
  });

  it("backs off exponentially (5s -> 10s -> 20s -> cap 60s) and honors Retry-After header", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });

    const responses: DataResponseDescriptor[] = [
      jsonResponse({ err: 1 }, 503), // backoff 1 -> 5_000ms
      jsonResponse({ err: 2 }, 502), // backoff 2 -> 10_000ms
      jsonResponse({ err: 3 }, 429, { "Retry-After": "45" }), // Retry-After -> 45_000ms
      jsonResponse({ err: 4 }, 408), // backoff 4 -> 40_000ms
      jsonResponse({ err: 5 }, 500), // backoff 5 -> capped 60_000ms
      jsonResponse([createRealtimeRecord("pump-01", 1, 99)]),
    ];
    let calls = 0;

    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: async () => {
        const next = responses[Math.min(calls, responses.length - 1)]!;
        calls += 1;
        return next;
      },
    });

    const unsubscribe = service.subscribeDeviceRealtime(conn.id, () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(service.getDeviceRealtimeState(conn.id).retryBackoffMs).toBe(5_000);

    // 5s backoff
    await vi.advanceTimersByTimeAsync(4_999);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);
    expect(service.getDeviceRealtimeState(conn.id).retryBackoffMs).toBe(10_000);

    // 10s backoff
    await vi.advanceTimersByTimeAsync(9_999);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(3);

    // Retry-After: 45s (> 20s exponential backoff)
    await vi.advanceTimersByTimeAsync(44_999);
    expect(calls).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(4);

    // 4th failure -> 5_000 * 2^3 = 40_000ms
    await vi.advanceTimersByTimeAsync(39_999);
    expect(calls).toBe(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(5);

    // 5th failure -> capped at 60_000ms
    await vi.advanceTimersByTimeAsync(MAX_DATA_QUERY_RETRY_BACKOFF_MS - 1);
    expect(calls).toBe(5);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(6);
    expect(service.getDeviceRealtimeState(conn.id).status).toBe("ready");
    expect(service.getDeviceRealtimeState(conn.id).retryBackoffMs).toBeNull();

    unsubscribe();
    service.dispose();
  });

  it("pauses persistently on 401/403 auth failure and resumes on authRevision change or refresh", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection({
      auth: { kind: "bearer", credentialRef: "cred-1" },
    });
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });

    let calls = 0;
    let authFailStatus: 401 | 403 | null = 401;
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      credentials: [{ ref: "cred-1", label: "Plant token", available: true }],
      authRevision: 1,
      executor: async () => {
        calls += 1;
        if (authFailStatus !== null) {
          return jsonResponse({ error: "unauthorized" }, authFailStatus);
        }
        return jsonResponse([createRealtimeRecord("pump-01", 1, 42)]);
      },
    });

    const unsub1 = service.subscribeDeviceRealtime(conn.id, () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(service.getDeviceRealtimeState(conn.id).status).toBe("paused");
    expect(service.getDeviceRealtimeState(conn.id).paused?.status).toBe(401);

    // Auth pause persists across unsubscribe & resubscribe without retrying!
    unsub1();
    const unsub2 = service.subscribeDeviceRealtime(conn.id, () => {});
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(1);
    expect(service.getDeviceRealtimeState(conn.id).status).toBe("paused");

    // Bumping authRevision via setHostCapabilities clears pause and resumes immediately
    authFailStatus = null;
    service.setHostCapabilities({ authRevision: 2 });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(2);
    expect(service.getDeviceRealtimeState(conn.id).status).toBe("ready");

    // Force a 403 pause and verify explicit refreshDeviceRealtime clears it too
    authFailStatus = 403;
    await vi.advanceTimersByTimeAsync(DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS);
    expect(calls).toBe(3);
    expect(service.getDeviceRealtimeState(conn.id).status).toBe("paused");
    expect(service.getDeviceRealtimeState(conn.id).paused?.status).toBe(403);

    authFailStatus = null;
    const refreshed = await service.refreshDeviceRealtime(conn.id);
    expect(calls).toBe(4);
    expect(refreshed.status).toBe("ready");

    unsub2();
    service.dispose();
  });

  it("tracks node device binding switches and unbinds cleanly via subscribeNodeDeviceRealtime", async () => {
    vi.useFakeTimers();
    const connA = createTestConnection({
      id: "conn-a",
      name: "Line A",
      baseUrl: "https://a.example.com",
    });
    const connB = createTestConnection({
      id: "conn-b",
      name: "Line B",
      baseUrl: "https://b.example.com",
    });
    const store = createSnapshotStore({
      connections: { "conn-a": connA, "conn-b": connB },
      bindings: {
        "node-1": { nodeId: "node-1", connectionId: "conn-a", deviceId: "pump-01" },
      },
    });

    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: async (request) => {
        if (request.url.startsWith("https://a.example.com")) {
          return jsonResponse([createRealtimeRecord("pump-01", 1, 10)]);
        }
        return jsonResponse([createRealtimeRecord("pump-01", 0, 88)]);
      },
    });

    const nodeEvents: Array<{ status: string; conn: string | null; temp: unknown }> = [];
    const unsubscribe = service.subscribeNodeDeviceRealtime("node-1", (state) => {
      nodeEvents.push({
        status: state.status,
        conn: state.connectionId,
        temp: state.device?.data[0]?.value,
      });
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(service.getNodeDeviceRealtime("node-1").status).toBe("ready");
    expect(service.getNodeDeviceRealtime("node-1").device?.data[0]?.value).toBe(10);

    // Rebind node-1 from conn-a to conn-b (same deviceId!)
    store.update({
      connections: { "conn-a": connA, "conn-b": connB },
      bindings: {
        "node-1": { nodeId: "node-1", connectionId: "conn-b", deviceId: "pump-01" },
      },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(service.getNodeDeviceRealtime("node-1").connectionId).toBe("conn-b");
    expect(service.getNodeDeviceRealtime("node-1").device?.data[0]?.value).toBe(88);

    // Unbind node-1
    store.update({
      connections: { "conn-a": connA, "conn-b": connB },
      bindings: {},
    });
    expect(service.getNodeDeviceRealtime("node-1").status).toBe("unbound");
    expect(service.getNodeDeviceRealtime("node-1").device).toBeNull();
    expect(nodeEvents.some((entry) => entry.conn === "conn-a" && entry.temp === 10)).toBe(true);
    expect(nodeEvents.some((entry) => entry.conn === "conn-b" && entry.temp === 88)).toBe(true);

    unsubscribe();
    service.dispose();
  });

  it("clears subscriptions and cancels pending work cleanly on dispose", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });
    let aborted = false;
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: (request) => {
        request.signal.addEventListener("abort", () => {
          aborted = true;
        });
        return createDeferred<DataResponseDescriptor>().promise;
      },
    });

    service.subscribeDeviceRealtime(conn.id, () => {});
    service.dispose();
    expect(aborted).toBe(true);

    const afterState = await service.refreshDeviceRealtime(conn.id);
    expect(afterState.status).toBe("idle");
  });

  it("returns idle state for empty dataSources without throwing", () => {
    const store = createSnapshotStore(createEmptyDataSources());
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      executor: null,
    });
    expect(service.getDeviceRealtimeState("missing").status).toBe("idle");
    expect(service.getNodeDeviceRealtime("node-1").status).toBe("unbound");
    service.dispose();
  });

  it("discards stale realtime response when a slow executor ignores AbortSignal across config/auth changes", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {},
    });

    const calls: Array<ReturnType<typeof createDeferred<DataResponseDescriptor>>> = [];
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      authRevision: 1,
      executor: () => {
        // Intentionally ignores request.signal!
        const deferred = createDeferred<DataResponseDescriptor>();
        calls.push(deferred);
        return deferred.promise;
      },
    });

    const unsubscribe = service.subscribeDeviceRealtime(conn.id, () => {});
    expect(calls).toHaveLength(1);

    // Config change invalidates generation 1 and triggers generation 2
    store.update({
      connections: {
        [conn.id]: createTestConnection({ baseUrl: "https://iot-v2.example.com/api" }),
      },
      bindings: {},
    });
    expect(calls).toHaveLength(2);

    // Generation 2 settles first with fresh value 200
    calls[1]!.resolve(jsonResponse([createRealtimeRecord("pump-01", 1, 200)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(service.getDeviceRealtime(conn.id, "pump-01").device?.data[0]?.value).toBe(200);

    // Stale generation 1 resolves late with old value 111 -> MUST be discarded!
    calls[0]!.resolve(jsonResponse([createRealtimeRecord("pump-01", 0, 111)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(service.getDeviceRealtime(conn.id, "pump-01").device?.data[0]?.value).toBe(200);
    expect(service.getDeviceRealtime(conn.id, "pump-01").runningStatus).toBe(1);

    unsubscribe();
    service.dispose();
  });

  it("isolates throwing subscribeDeviceRealtime and subscribeNodeDeviceRealtime subscribers", async () => {
    vi.useFakeTimers();
    const conn = createTestConnection();
    const store = createSnapshotStore({
      connections: { [conn.id]: conn },
      bindings: {
        "node-1": { nodeId: "node-1", connectionId: conn.id, deviceId: "pump-01" },
      },
    });
    const service = createCoreDataService({
      getSnapshot: store.getSnapshot,
      subscribeSnapshot: store.subscribeSnapshot,
      executor: async () => jsonResponse([createRealtimeRecord("pump-01", 1, 55)]),
    });

    const channelReady: number[] = [];
    const nodeReady: number[] = [];

    const unsubBadChan = service.subscribeDeviceRealtime(conn.id, () => {
      throw new Error("channel subscriber boom");
    });
    const unsubGoodChan = service.subscribeDeviceRealtime(conn.id, (state) => {
      if (state.status === "ready") {
        channelReady.push(state.records.length);
      }
    });

    const unsubBadNode = service.subscribeNodeDeviceRealtime("node-1", () => {
      throw new Error("node subscriber boom");
    });
    const unsubGoodNode = service.subscribeNodeDeviceRealtime("node-1", (state) => {
      if (state.status === "ready" && typeof state.device?.data[0]?.value === "number") {
        nodeReady.push(state.device.data[0].value);
      }
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(channelReady).toContain(1);
    expect(nodeReady).toContain(55);

    unsubBadChan();
    unsubGoodChan();
    unsubBadNode();
    unsubGoodNode();
    service.dispose();
  });
});
