import { computed, effectScope, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";

import { useRuntimeDatasetTestSession } from "../app/composables/useRuntimeDatasetTestSession";
import { RuntimeHttpDatasetMethod, type RuntimeHttpDataset } from "../types/schema";

function buildDataset(params: Partial<RuntimeHttpDataset> = {}): RuntimeHttpDataset {
  return {
    id: params.id ?? "dataset-1",
    name: params.name ?? "Runtime API",
    enabled: params.enabled ?? true,
    request: params.request ?? {
      method: RuntimeHttpDatasetMethod.POST,
      url: "https://example.com/runtime/${tenant}",
      query: [{ id: "query-1", key: "site", value: "${siteId}", enabled: true }],
      headers: [{ id: "header-1", key: "Authorization", value: "Bearer ${token}", enabled: true }],
      bodyJson: '{"scope":"${scope}"}',
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: params.mapping ?? { mode: "v1" },
  };
}

function createJsonResponse(body: unknown, init: { status?: number; ok?: boolean } = {}): Response {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    text: vi.fn(async () => JSON.stringify(body)),
  } as unknown as Response;
}

function createDeferred<TValue>() {
  let resolve: (value: TValue) => void;
  const promise = new Promise<TValue>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve: resolve! };
}

describe("useRuntimeDatasetTestSession", () => {
  it("会话变量只参与测试请求，不进入 dataset document state", async () => {
    const dataset = buildDataset();
    const datasets = ref<RuntimeHttpDataset[]>([dataset]);
    const fetcher = vi.fn(async () =>
      createJsonResponse({
        v: 1,
        kind: "snapshot",
        values: { "dev-1:temp": 25 },
      }),
    );

    const session = useRuntimeDatasetTestSession({
      datasets: computed(() => datasets.value),
      requiredKeys: computed(() => ["dev-1:temp"]),
      fetch: fetcher,
    });

    session.setVariable("tenant", "acme");
    session.setVariable("siteId", "site-1");
    session.setVariable("token", "secret-token");
    session.setVariable("scope", "demo");

    await session.testDataset(dataset);

    expect(fetcher).toHaveBeenCalledTimes(1);
    const call = fetcher.mock.calls[0];
    expect(call).toBeDefined();
    const [url, init] = call as unknown as [RequestInfo | URL, RequestInit];
    expect(String(url)).toBe("https://example.com/runtime/acme?site=site-1");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer secret-token" });
    expect(JSON.parse(String(init?.body))).toEqual({ scope: "demo", keys: ["dev-1:temp"] });
    expect(session.resultByDatasetId["dataset-1"]?.values).toEqual({ "dev-1:temp": 25 });
    expect(datasets.value[0]).toEqual(dataset);
  });

  it("结构化映射预览会合并 enabled dataset 并报告 key 冲突", async () => {
    const datasets = ref<RuntimeHttpDataset[]>([
      buildDataset({
        id: "dataset-1",
        name: "A",
        request: {
          ...buildDataset().request,
          url: "https://example.com/a",
          query: [],
          headers: [],
          bodyJson: "{}",
        },
        mapping: { mode: "object", objectPath: "values" },
      }),
      buildDataset({
        id: "dataset-2",
        name: "B",
        request: {
          ...buildDataset().request,
          url: "https://example.com/b",
          query: [],
          headers: [],
          bodyJson: "{}",
        },
        mapping: { mode: "array", arrayPath: "items", keyField: "key", valueField: "value" },
      }),
    ]);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(createJsonResponse({ values: { shared: 1, onlyA: true } }))
      .mockResolvedValueOnce(
        createJsonResponse({
          items: [
            { key: "shared", value: 2 },
            { key: "onlyB", value: "ok" },
          ],
        }),
      );

    const session = useRuntimeDatasetTestSession({
      datasets: computed(() => datasets.value),
      requiredKeys: computed(() => []),
      fetch: fetcher,
    });

    await session.testDataset(datasets.value[0]!);
    await session.testDataset(datasets.value[1]!);
    await nextTick();

    expect(session.conflicts.value).toEqual([
      { key: "shared", datasetIds: ["dataset-1", "dataset-2"], datasetNames: ["A", "B"] },
    ]);
    expect(session.mergedValues.value).toEqual({ shared: 2, onlyA: true, onlyB: "ok" });
  });

  it("缺少变量、HTTP 错误和映射错误以结构化 result 暴露", async () => {
    const dataset = buildDataset();
    const session = useRuntimeDatasetTestSession({
      datasets: computed(() => [dataset]),
      requiredKeys: computed(() => []),
      fetch: vi.fn(),
    });

    await session.testDataset(dataset);
    expect(session.resultByDatasetId["dataset-1"]?.error).toMatchObject({
      kind: "request",
      path: "request.url",
    });

    const httpDataset = buildDataset({
      request: {
        ...buildDataset().request,
        url: "https://example.com/runtime",
        query: [],
        headers: [],
        bodyJson: "{}",
      },
    });
    const httpSession = useRuntimeDatasetTestSession({
      datasets: computed(() => [httpDataset]),
      requiredKeys: computed(() => []),
      fetch: vi.fn(async () => createJsonResponse({ message: "bad" }, { ok: false, status: 500 })),
    });
    await httpSession.testDataset(httpDataset);
    expect(httpSession.resultByDatasetId["dataset-1"]?.error).toMatchObject({
      kind: "http",
      status: 500,
    });

    const mappingDataset = buildDataset({
      request: {
        ...buildDataset().request,
        url: "https://example.com/runtime",
        query: [],
        headers: [],
        bodyJson: "{}",
      },
      mapping: { mode: "object", objectPath: "values" },
    });
    const mappingSession = useRuntimeDatasetTestSession({
      datasets: computed(() => [mappingDataset]),
      requiredKeys: computed(() => []),
      fetch: vi.fn(async () => createJsonResponse({ items: [] })),
    });
    await mappingSession.testDataset(mappingDataset);
    expect(mappingSession.resultByDatasetId["dataset-1"]?.error).toMatchObject({
      kind: "mapping",
      path: "values",
    });
  });

  it("旧测试请求完成不会覆盖新请求或解除其 controller", async () => {
    const dataset = buildDataset({
      request: {
        ...buildDataset().request,
        url: "https://example.com/runtime",
        query: [],
        headers: [],
        bodyJson: "{}",
      },
    });
    const firstResponse = createDeferred<Response>();
    const secondResponse = createDeferred<Response>();
    const fetcher = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(
        () => firstResponse.promise,
      )
      .mockImplementationOnce(() => firstResponse.promise)
      .mockImplementationOnce(() => secondResponse.promise);
    const session = useRuntimeDatasetTestSession({
      datasets: computed(() => [dataset]),
      requiredKeys: computed(() => []),
      fetch: fetcher,
    });

    const first = session.testDataset(dataset);
    const second = session.testDataset(dataset);
    firstResponse.resolve(createJsonResponse({ stale: true }));
    await first;

    session.clearResult(dataset.id);
    const secondSignal = fetcher.mock.calls[1]?.[1]?.signal;
    expect(secondSignal?.aborted).toBe(true);

    secondResponse.resolve(createJsonResponse({ fresh: true }));
    await second;
    expect(session.resultByDatasetId[dataset.id]).toEqual({ status: "idle" });
  });

  it("作用域销毁会中止仍在飞行的测试请求", async () => {
    const dataset = buildDataset({
      request: {
        ...buildDataset().request,
        url: "https://example.com/runtime",
        query: [],
        headers: [],
        bodyJson: "{}",
      },
    });
    const response = createDeferred<Response>();
    const fetcher = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(
      () => response.promise,
    );
    const scope = effectScope();
    const session = scope.run(() =>
      useRuntimeDatasetTestSession({
        datasets: computed(() => [dataset]),
        requiredKeys: computed(() => []),
        fetch: fetcher,
      }),
    );
    if (!session) throw new Error("Missing test session");

    const pending = session.testDataset(dataset);
    scope.stop();
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    response.resolve(createJsonResponse({ ignored: true }));
    await pending;
  });
});
