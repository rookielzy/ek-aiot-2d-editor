import { afterEach, describe, expect, it, vi } from "vitest";

import { RuntimeHttpDatasetMethod, type RuntimeHttpDataset } from "../../types/schema";
import {
  addRuntimeHttpDataset,
  createHeadlessState,
  duplicateRuntimeHttpDataset,
  exportHeadlessDocument,
  patchRuntimeHttpDataset,
  removeRuntimeHttpDataset,
  reorderRuntimeHttpDataset,
  setRuntimeHttpDatasetEnabled,
  undoHistory,
} from "../index";

function mockRandomUUIDSequence(ids: string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const next = ids[index] ?? `uuid-${index}`;
    index += 1;
    return next as UUID;
  });
}

function buildRuntimeDataset(params: Partial<RuntimeHttpDataset> = {}): RuntimeHttpDataset {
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

describe("headless runtime dataset actions", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("addRuntimeHttpDataset creates default POST v1 dataset and checkpoints history", () => {
    const state = createHeadlessState();
    mockRandomUUIDSequence(["dataset-1"]);

    const id = addRuntimeHttpDataset(state, { name: "  Runtime API  " });

    expect(id).toBe("dataset-1");
    expect(state.runtimeDatasets).toEqual([
      {
        id: "dataset-1",
        name: "Runtime API",
        enabled: true,
        request: {
          method: RuntimeHttpDatasetMethod.POST,
          url: "",
          query: [],
          headers: [],
          bodyJson: "{}",
          includeRequiredKeys: true,
          requiredKeysParamName: "keys",
          intervalMs: 5000,
          timeoutMs: 3000,
        },
        mapping: { mode: "v1" },
      },
    ]);
    expect(state.history.past).toHaveLength(1);
    expect(exportHeadlessDocument(state).runtimeDatasets).toHaveLength(1);
  });

  it("patchRuntimeHttpDataset normalizes fields and skips equal updates", () => {
    const state = createHeadlessState({
      initialState: {
        runtimeDatasets: [buildRuntimeDataset()],
      },
    });

    patchRuntimeHttpDataset(state, {
      dataset: {
        ...state.runtimeDatasets[0]!,
        name: "  Runtime API  ",
        request: {
          ...state.runtimeDatasets[0]!.request,
          method: RuntimeHttpDatasetMethod.GET,
          url: " https://example.com/next ",
          query: [{ id: "query-1", key: " site ", value: "demo", enabled: true }],
        },
        mapping: { mode: "object", objectPath: "values" },
      },
    });

    expect(state.runtimeDatasets[0]).toMatchObject({
      name: "Runtime API",
      request: {
        method: RuntimeHttpDatasetMethod.GET,
        url: "https://example.com/next",
      },
      mapping: { mode: "object", objectPath: "values" },
    });
    expect(state.runtimeDatasets[0]!.request.query[0]!.key).toBe("site");
    expect(state.history.past).toHaveLength(1);

    patchRuntimeHttpDataset(state, { dataset: { ...state.runtimeDatasets[0]! } });
    expect(state.history.past).toHaveLength(1);
  });

  it("duplicate/reorder/enable/remove mutate ordered datasets and support undo", () => {
    const state = createHeadlessState({
      initialState: {
        runtimeDatasets: [
          buildRuntimeDataset({ id: "dataset-1", name: "Runtime A" }),
          buildRuntimeDataset({ id: "dataset-2", name: "Runtime B" }),
        ],
      },
    });

    state.runtimeDatasets[0]!.request.query = [
      { id: "query-source", key: "site", value: "demo", enabled: true },
    ];
    state.runtimeDatasets[0]!.request.headers = [
      { id: "header-source", key: "Authorization", value: "token", enabled: true },
    ];
    mockRandomUUIDSequence(["dataset-copy", "query-copy", "header-copy"]);
    const duplicateId = duplicateRuntimeHttpDataset(state, {
      datasetId: "dataset-1",
      nameSuffix: " 副本",
    });
    expect(duplicateId).toBe("dataset-copy");
    expect(state.runtimeDatasets.map((dataset) => dataset.id)).toEqual([
      "dataset-1",
      "dataset-copy",
      "dataset-2",
    ]);
    expect(state.runtimeDatasets[1]!.name).toBe("Runtime A 副本");
    expect(state.runtimeDatasets[1]!.request.query).toEqual([
      { id: "query-copy", key: "site", value: "demo", enabled: true },
    ]);
    expect(state.runtimeDatasets[1]!.request.headers).toEqual([
      { id: "header-copy", key: "Authorization", value: "token", enabled: true },
    ]);
    expect(state.history.past).toHaveLength(1);

    reorderRuntimeHttpDataset(state, { datasetId: "dataset-copy", toIndex: 99 });
    expect(state.runtimeDatasets.map((dataset) => dataset.id)).toEqual([
      "dataset-1",
      "dataset-2",
      "dataset-copy",
    ]);
    expect(state.history.past).toHaveLength(2);

    setRuntimeHttpDatasetEnabled(state, { datasetId: "dataset-copy", enabled: false });
    expect(state.runtimeDatasets[2]!.enabled).toBe(false);
    expect(state.history.past).toHaveLength(3);

    removeRuntimeHttpDataset(state, { datasetId: "dataset-2" });
    expect(state.runtimeDatasets.map((dataset) => dataset.id)).toEqual([
      "dataset-1",
      "dataset-copy",
    ]);
    expect(state.history.past).toHaveLength(4);

    undoHistory(state);
    expect(state.runtimeDatasets.map((dataset) => dataset.id)).toEqual([
      "dataset-1",
      "dataset-2",
      "dataset-copy",
    ]);
  });

  it("missing ids and same-value updates are no-op without history", () => {
    const state = createHeadlessState({
      initialState: {
        runtimeDatasets: [buildRuntimeDataset()],
      },
    });

    expect(duplicateRuntimeHttpDataset(state, { datasetId: "missing" })).toBeNull();
    expect(() =>
      patchRuntimeHttpDataset(state, {
        dataset: buildRuntimeDataset({
          id: "missing",
          request: {
            ...buildRuntimeDataset().request,
            query: [{ id: " ", key: "site", value: "demo", enabled: true }],
          },
        }),
      }),
    ).not.toThrow();
    reorderRuntimeHttpDataset(state, { datasetId: "missing", toIndex: 0 });
    setRuntimeHttpDatasetEnabled(state, { datasetId: "dataset-1", enabled: true });
    removeRuntimeHttpDataset(state, { datasetId: "missing" });

    expect(state.runtimeDatasets.map((dataset) => dataset.id)).toEqual(["dataset-1"]);
    expect(state.history.past).toHaveLength(0);
  });
});
