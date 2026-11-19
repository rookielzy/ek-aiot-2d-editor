import { createUuid } from "@ek-aiot/uuid";
import { computed, createApp, h, nextTick, ref, type Component } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";

import { useRuntimeDatasetDrafts } from "../app/composables/useRuntimeDatasetDrafts";
import { createEditorStore } from "../stores/editor.store";
import { provideEditorOwner, provideEditorStore } from "../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../stores/editorStoreRuntime";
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

  it("切换、全局取消与失焦不会让旧 dataset field 草稿延迟提交", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`dataset-draft-${createUuid()}`)();
    const runtime = getEditorStoreRuntime(store);
    if (!runtime) throw new Error("Missing editor store runtime");
    const owner = {};
    let drafts: ReturnType<typeof useRuntimeDatasetDrafts> | null = null;
    const child: Component = {
      setup() {
        drafts = useRuntimeDatasetDrafts({
          datasets: computed(() => store.runtimeDatasets),
          enabled: computed(() => true),
          addDataset: (params) => store.addRuntimeHttpDataset(params),
          patchDataset: (dataset) => store.patchRuntimeHttpDataset({ dataset }),
          duplicateDataset: (params) => store.duplicateRuntimeHttpDataset(params),
          removeDataset: (datasetId) => store.removeRuntimeHttpDataset({ datasetId }),
          setDatasetEnabled: (params) => store.setRuntimeHttpDatasetEnabled(params),
          reorderDataset: (params) => store.reorderRuntimeHttpDataset(params),
          resolveFreshDatasets: () => store.runtimeDatasets,
        });
        return () => h("div");
      },
    };
    const root: Component = {
      setup() {
        provideEditorStore(store);
        provideEditorOwner(owner);
        return () => h(child);
      },
    };
    const app = createApp(root);
    app.mount(document.createElement("div"));
    if (!drafts) throw new Error("Missing dataset drafts");
    const draftState = drafts as ReturnType<typeof useRuntimeDatasetDrafts>;

    draftState.addDataset();
    await nextTick();
    const firstId = draftState.selectedDatasetId.value;
    if (!firstId) throw new Error("Missing first dataset");

    draftState.setField("name", "Canceled globally");
    expect(runtime.cancelAllControlDrafts()).toBe(true);
    draftState.onBlur();
    expect(store.runtimeDatasets[0]?.name).not.toBe("Canceled globally");

    const second = store.addRuntimeHttpDataset();
    const secondId = second.status === "changed" ? second.output?.datasetId : undefined;
    if (!secondId) throw new Error("Missing second dataset");
    await nextTick();
    draftState.selectDataset(firstId);
    draftState.setField("name", "Canceled by switch");
    draftState.selectDataset(secondId);
    draftState.onBlur();
    expect(store.runtimeDatasets.find((dataset) => dataset.id === firstId)?.name).not.toBe(
      "Canceled by switch",
    );

    draftState.setField("name", "Committed once");
    draftState.onKeydown(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    draftState.onBlur();
    expect(store.runtimeDatasets.find((dataset) => dataset.id === secondId)?.name).toBe(
      "Committed once",
    );
    app.unmount();
  });
});
