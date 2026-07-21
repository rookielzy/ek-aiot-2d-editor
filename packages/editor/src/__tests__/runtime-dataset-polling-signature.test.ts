import { describe, expect, it } from "vitest";

import { createRuntimeDatasetPollingSignature } from "../app/composables/runtimeDatasetPollingSignature";
import type { RuntimeHttpDataset } from "../types/schema";

function buildDataset(overrides: Partial<RuntimeHttpDataset> = {}): RuntimeHttpDataset {
  return {
    id: overrides.id ?? "dataset-1",
    name: overrides.name ?? "Runtime API",
    enabled: overrides.enabled ?? true,
    request: overrides.request ?? {
      method: "GET",
      url: "https://example.com/runtime/${tenant}",
      query: [],
      headers: [],
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 1000,
      timeoutMs: 3000,
    },
    mapping: overrides.mapping ?? { mode: "v1" },
  };
}

describe("createRuntimeDatasetPollingSignature", () => {
  it("忽略禁用 dataset，并规范化 required keys 与变量的对象顺序", () => {
    const active = buildDataset();
    const disabled = buildDataset({ id: "dataset-2", enabled: false, name: "Ignored" });

    const first = createRuntimeDatasetPollingSignature({
      enabled: true,
      datasets: [active, disabled],
      requiredKeys: ["B:status", "A:temp", "B:status"],
      variables: { tenant: "demo", zone: "north" },
    });
    const reorderedInputs = createRuntimeDatasetPollingSignature({
      enabled: true,
      datasets: [active],
      requiredKeys: ["A:temp", "B:status"],
      variables: { zone: "north", tenant: "demo" },
    });

    expect(first).toBe(reorderedInputs);
  });

  it("在实际请求配置变化时生成新签名", () => {
    const dataset = buildDataset();
    const original = createRuntimeDatasetPollingSignature({
      enabled: true,
      datasets: [dataset],
      requiredKeys: [],
      variables: {},
    });
    const changed = createRuntimeDatasetPollingSignature({
      enabled: true,
      datasets: [
        {
          ...dataset,
          request: { ...dataset.request, url: "https://example.com/changed" },
        },
      ],
      requiredKeys: [],
      variables: {},
    });

    expect(changed).not.toBe(original);
  });
});
