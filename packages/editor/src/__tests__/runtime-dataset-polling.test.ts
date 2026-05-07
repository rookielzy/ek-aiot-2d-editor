import { computed, nextTick, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRuntimeDatasetPolling } from "../app/composables/useRuntimeDatasetPolling";
import type { RuntimeHttpDataset } from "../types/schema";

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function buildDataset(params: Partial<RuntimeHttpDataset> = {}): RuntimeHttpDataset {
  return {
    id: params.id ?? "dataset-1",
    name: params.name ?? "Runtime API",
    enabled: params.enabled ?? true,
    request: params.request ?? {
      method: "POST",
      url: "https://example.com/runtime/${tenant}",
      query: [],
      headers: [],
      bodyJson: "{}",
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 10,
      timeoutMs: 1000,
    },
    mapping: params.mapping ?? { mode: "v1" },
  };
}

describe("useRuntimeDatasetPolling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("仅启用时轮询 HTTP dataset 并输出 bindingValues", async () => {
    const enabled = ref(false);
    const datasets = ref<RuntimeHttpDataset[]>([buildDataset()]);
    const variables = ref({ tenant: "demo" });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ v: 1, kind: "snapshot", values: { "DEMO_1:temp": 1 } }))
      .mockResolvedValueOnce(
        jsonResponse({ v: 1, kind: "snapshot", values: { "DEMO_1:temp": 2 } }),
      );

    const polling = useRuntimeDatasetPolling({
      enabled: computed(() => enabled.value),
      datasets: computed(() => datasets.value),
      requiredKeys: computed(() => ["DEMO_1:temp"]),
      variables: computed(() => variables.value),
      minFlushIntervalMs: 0,
      fetch: fetcher,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect(polling.values.value).toEqual({});

    enabled.value = true;
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://example.com/runtime/demo");
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
      keys: ["DEMO_1:temp"],
    });
    expect(polling.values.value).toEqual({ "DEMO_1:temp": 1 });

    await vi.advanceTimersByTimeAsync(10);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(polling.values.value).toEqual({ "DEMO_1:temp": 2 });

    polling.stop();
  });

  it("变量变化时立即重建请求，停用时清空轮询值", async () => {
    const enabled = ref(true);
    const variables = ref({ tenant: "a" });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ v: 1, kind: "snapshot", values: { value: "a" } }))
      .mockResolvedValueOnce(jsonResponse({ v: 1, kind: "snapshot", values: { value: "b" } }));

    const polling = useRuntimeDatasetPolling({
      enabled: computed(() => enabled.value),
      datasets: computed(() => [buildDataset()]),
      requiredKeys: computed(() => []),
      variables: computed(() => variables.value),
      minFlushIntervalMs: 0,
      fetch: fetcher,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://example.com/runtime/a");
    expect(polling.values.value).toEqual({ value: "a" });

    variables.value = { tenant: "b" };
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
    expect(String(fetcher.mock.calls[1]?.[0])).toBe("https://example.com/runtime/b");
    expect(polling.values.value).toEqual({ value: "b" });

    enabled.value = false;
    await nextTick();
    expect(polling.running.value).toBe(false);
    expect(polling.values.value).toEqual({});

    polling.stop();
  });
});
