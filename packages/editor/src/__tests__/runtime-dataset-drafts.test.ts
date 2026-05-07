import { computed, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";

import { useRuntimeDatasetDrafts } from "../app/composables/useRuntimeDatasetDrafts";
import { RuntimeHttpDatasetMethod, type RuntimeHttpDataset } from "../types/schema";

function buildDataset(params: Partial<RuntimeHttpDataset> = {}): RuntimeHttpDataset {
  return {
    id: params.id ?? "dataset-1",
    name: params.name ?? "Runtime API",
    enabled: params.enabled ?? true,
    request: params.request ?? {
      method: RuntimeHttpDatasetMethod.POST,
      url: "https://example.com/runtime",
      query: [],
      headers: [],
      bodyJson: "{}",
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: params.mapping ?? { mode: "v1" },
  };
}

describe("useRuntimeDatasetDrafts", () => {
  it("草稿变更在 blur 时提交，并使用最新数据同步", async () => {
    const datasets = ref<RuntimeHttpDataset[]>([buildDataset()]);
    const patchDataset = vi.fn((dataset: RuntimeHttpDataset) => {
      datasets.value = [dataset];
    });

    const drafts = useRuntimeDatasetDrafts({
      datasets: computed(() => datasets.value),
      enabled: computed(() => true),
      addDataset: vi.fn(),
      patchDataset,
      duplicateDataset: vi.fn(),
      removeDataset: vi.fn(),
      setDatasetEnabled: vi.fn(),
      reorderDataset: vi.fn(),
      resolveFreshDatasets: () => datasets.value,
    });

    drafts.setField("name", "  Runtime Next  ");
    drafts.setField("url", " https://example.com/next ");
    drafts.setField("mappingMode", "array");
    drafts.setField("arrayPath", "items");
    drafts.setField("keyField", "key");
    drafts.setField("valueField", "value");
    drafts.onBlur();
    await nextTick();

    expect(patchDataset).toHaveBeenCalledTimes(1);
    expect(datasets.value[0]).toMatchObject({
      name: "Runtime Next",
      request: { url: " https://example.com/next " },
      mapping: { mode: "array", arrayPath: "items", keyField: "key", valueField: "value" },
    });
    expect(drafts.selectedDraft.value?.name).toBe("Runtime Next");
  });

  it("新增、复制、删除、排序和启停通过注入动作完成", () => {
    const datasets = ref<RuntimeHttpDataset[]>([
      buildDataset({ id: "dataset-1", name: "A" }),
      buildDataset({ id: "dataset-2", name: "B" }),
    ]);
    const calls: string[] = [];

    const drafts = useRuntimeDatasetDrafts({
      datasets: computed(() => datasets.value),
      enabled: computed(() => true),
      addDataset: vi.fn(() => {
        calls.push("add");
        datasets.value = [...datasets.value, buildDataset({ id: "dataset-3", name: "C" })];
        return "dataset-3";
      }),
      patchDataset: vi.fn(),
      duplicateDataset: vi.fn((params) => {
        calls.push(`duplicate:${params.datasetId}`);
        datasets.value = [...datasets.value, buildDataset({ id: "dataset-copy", name: "A Copy" })];
        return "dataset-copy";
      }),
      removeDataset: vi.fn((datasetId) => {
        calls.push(`remove:${datasetId}`);
        datasets.value = datasets.value.filter((dataset) => dataset.id !== datasetId);
      }),
      setDatasetEnabled: vi.fn((params) => {
        calls.push(`enabled:${params.datasetId}:${params.enabled}`);
        datasets.value = datasets.value.map((dataset) =>
          dataset.id === params.datasetId ? { ...dataset, enabled: params.enabled } : dataset,
        );
      }),
      reorderDataset: vi.fn((params) => {
        calls.push(`reorder:${params.datasetId}:${params.toIndex}`);
      }),
      resolveFreshDatasets: () => datasets.value,
    });

    drafts.addDataset();
    expect(drafts.selectedDatasetId.value).toBe("dataset-3");

    drafts.selectDataset("dataset-1");
    drafts.duplicateSelectedDataset(" Copy");
    expect(drafts.selectedDatasetId.value).toBe("dataset-copy");

    drafts.setDatasetEnabled("dataset-copy", false);
    drafts.moveSelectedDataset(-1);
    drafts.removeSelectedDataset();

    expect(calls).toEqual([
      "add",
      "duplicate:dataset-1",
      "enabled:dataset-copy:false",
      "reorder:dataset-copy:2",
      "remove:dataset-copy",
    ]);
  });
});
