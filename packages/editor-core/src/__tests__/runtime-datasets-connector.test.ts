import { beforeEach, describe, expect, it, vi } from "vitest";

import { createRuntimeHttpDatasetConnector } from "../runtime/datasets/httpDatasetConnector";
import type { BindingValues } from "../types/runtime";
import type { RuntimeHttpDataset } from "../types/schema";

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function buildDataset(params: {
  id: string;
  name: string;
  enabled?: boolean;
  value: number;
}): RuntimeHttpDataset {
  return {
    id: params.id,
    name: params.name,
    enabled: params.enabled ?? true,
    request: {
      method: "POST",
      url: `https://example.com/${params.id}/\${tenant}`,
      query: [],
      headers: [],
      bodyJson: '{"dataset":"' + params.id + '"}',
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 10,
      timeoutMs: 1000,
    },
    mapping: { mode: "object", objectPath: "values" },
  };
}

describe("runtime HTTP dataset connector", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("轮询多个启用数据集，合并 values 并报告冲突", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ values: { "dev-1:temp": 25, "dev-1:hum": 60 } }))
      .mockResolvedValueOnce(jsonResponse({ values: { "dev-1:temp": 26 } }));

    const updates: BindingValues[] = [];
    const conflicts: unknown[] = [];
    const connector = createRuntimeHttpDatasetConnector({
      datasets: [
        buildDataset({ id: "a", name: "A", value: 25 }),
        buildDataset({ id: "b", name: "B", value: 26 }),
      ],
      variables: { tenant: "acme" },
      keys: ["dev-1:temp"],
      minFlushIntervalMs: 0,
      fetch: fetchMock,
      onUpdate: (values) => updates.push({ ...values }),
      onConflict: (items) => conflicts.push(items),
    });

    connector.start();
    await vi.advanceTimersByTimeAsync(0);
    connector.stop();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      dataset: "a",
      keys: ["dev-1:temp"],
    });
    expect(updates.at(-1)).toEqual({ "dev-1:temp": 26, "dev-1:hum": 60 });
    expect(conflicts.at(-1)).toEqual([
      { key: "dev-1:temp", datasetIds: ["a", "b"], datasetNames: ["A", "B"] },
    ]);
  });

  it("setKeys 会影响后续请求，disabled dataset 不请求", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ values: { "dev-1:temp": 25 } }));
    const connector = createRuntimeHttpDatasetConnector({
      datasets: [
        buildDataset({ id: "a", name: "A", value: 25 }),
        buildDataset({ id: "disabled", name: "Disabled", value: 1, enabled: false }),
      ],
      variables: { tenant: "acme" },
      keys: ["dev-1:temp"],
      minFlushIntervalMs: 0,
      fetch: fetchMock,
      onUpdate: () => {
        void 0;
      },
    });

    connector.start();
    await vi.advanceTimersByTimeAsync(0);
    connector.setKeys(["dev-1:hum"]);
    await vi.advanceTimersByTimeAsync(10);
    connector.stop();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).keys).toEqual(["dev-1:hum"]);
  });

  it("网络、HTTP、缺少变量和映射错误走 onError", async () => {
    const requestDataset = buildDataset({ id: "request", name: "Request", value: 1 });
    requestDataset.request.url = "https://example.com/${missingTenant}";

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("fail", { status: 500 }))
      .mockResolvedValueOnce(jsonResponse({ values: { bad: { nested: true } } }))
      .mockRejectedValueOnce(new Error("offline"));

    const errors: unknown[] = [];
    const connector = createRuntimeHttpDatasetConnector({
      datasets: [
        buildDataset({ id: "http", name: "HTTP", value: 1 }),
        buildDataset({ id: "mapping", name: "Mapping", value: 1 }),
        buildDataset({ id: "network", name: "Network", value: 1 }),
        requestDataset,
      ],
      variables: { tenant: "acme" },
      keys: ["dev-1:temp"],
      minFlushIntervalMs: 0,
      fetch: fetchMock,
      onUpdate: () => {
        void 0;
      },
      onError: (error) => errors.push(error),
    });

    connector.start();
    await vi.advanceTimersByTimeAsync(0);
    connector.stop();

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "http", datasetId: "http", status: 500 }),
        expect.objectContaining({ kind: "mapping", datasetId: "mapping" }),
        expect.objectContaining({ kind: "network", datasetId: "network", message: "offline" }),
        expect.objectContaining({ kind: "request", datasetId: "request" }),
      ]),
    );
  });
});
