import { computed, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import type { RuntimeHttpDatasetConnectorOptions } from "@ek-aiot/2d-editor-core";

const connectorRecords = vi.hoisted(
  () =>
    [] as Array<{
      options: RuntimeHttpDatasetConnectorOptions;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
    }>,
);

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@ek-aiot/2d-editor-core")>()),
  createRuntimeHttpDatasetConnector: vi.fn((options: RuntimeHttpDatasetConnectorOptions) => {
    const record = { options, start: vi.fn(), stop: vi.fn() };
    connectorRecords.push(record);
    return {
      start: record.start,
      stop: record.stop,
      setKeys: vi.fn(),
      setVariables: vi.fn(),
      setDatasets: vi.fn(),
    };
  }),
}));

import { useRuntimeDatasetPolling } from "../app/composables/useRuntimeDatasetPolling";
import type { RuntimeHttpDataset } from "../types/schema";

function buildDataset(): RuntimeHttpDataset {
  return {
    id: "dataset-1",
    name: "Runtime API",
    enabled: true,
    request: {
      method: "GET",
      url: "https://example.com/runtime/${tenant}",
      query: [],
      headers: [],
      includeRequiredKeys: false,
      requiredKeysParamName: "keys",
      intervalMs: 1000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

describe("useRuntimeDatasetPolling generation", () => {
  it("先停止旧 connector，并丢弃旧 generation 的延迟回调", async () => {
    connectorRecords.length = 0;
    const variables = ref({ tenant: "first" });
    const polling = useRuntimeDatasetPolling({
      enabled: computed(() => true),
      datasets: computed(() => [buildDataset()]),
      requiredKeys: computed(() => []),
      variables: computed(() => variables.value),
    });

    expect(connectorRecords).toHaveLength(1);
    const first = connectorRecords[0];
    if (!first) throw new Error("Missing first connector");
    variables.value = { tenant: "second" };
    await nextTick();

    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(connectorRecords).toHaveLength(2);
    first.options.onUpdate({ stale: true });
    expect(polling.values.value).toEqual({});

    connectorRecords[1]?.options.onUpdate({ fresh: true });
    expect(polling.values.value).toEqual({ fresh: true });
    polling.stop();
  });
});
