import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createHeadlessState,
  duplicateRuntimeHttpDataset,
  exportHeadlessDocument,
  patchRuntimeHttpDataset,
  removeRuntimeHttpDataset,
  reorderRuntimeHttpDataset,
  setRuntimeHttpDatasetEnabled,
} from "../../headless";
import type { RuntimeHttpDataset, RuntimeHttpDatasetEntry } from "../../types/schema";
import { RuntimeHttpDatasetMethod } from "../../types/schema";
import {
  CommandManager,
  createAddRuntimeHttpDatasetCommand,
  createDuplicateRuntimeHttpDatasetCommand,
  createRemoveRuntimeHttpDatasetCommand,
  createReorderRuntimeHttpDatasetCommand,
  createSetRuntimeHttpDatasetEnabledCommand,
  createUpdateRuntimeHttpDatasetCommand,
} from "../index";
import type {
  AddRuntimeHttpDatasetCommandOutput,
  DuplicateRuntimeHttpDatasetCommandOutput,
} from "../index";
import {
  resolveRuntimeDatasetsWithDuplicatedDataset,
  type RuntimeDatasetDuplicateIntent,
} from "../runtimeDatasetCommands";
import { buildDocument } from "./command-manager.fixtures";

function entry(id: string, key: string): RuntimeHttpDatasetEntry {
  return { id, key, value: `${key}-value`, enabled: true };
}

function dataset(
  id: string,
  params: {
    name?: string;
    query?: RuntimeHttpDatasetEntry[];
    headers?: RuntimeHttpDatasetEntry[];
    enabled?: boolean;
  } = {},
): RuntimeHttpDataset {
  return {
    id,
    name: params.name ?? `Dataset ${id}`,
    enabled: params.enabled ?? true,
    request: {
      method: RuntimeHttpDatasetMethod.POST,
      url: `https://example.com/${id}`,
      query: params.query ?? [],
      headers: params.headers ?? [],
      bodyJson: "{}",
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

function documentWithDatasets(...datasets: RuntimeHttpDataset[]) {
  return { ...buildDocument(), runtimeDatasets: datasets };
}

function mockRandomUUIDSequence(ids: string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  return vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const next = ids[index] ?? `uuid-${index}`;
    index += 1;
    return next as UUID;
  });
}

function prepareRedo(manager: CommandManager) {
  expect(
    manager.execute(
      createSetRuntimeHttpDatasetEnabledCommand({
        datasetId: "dataset-1",
        enabled: false,
      }),
    ),
  ).toEqual({ status: "changed" });
  expect(manager.undo()).toEqual({ status: "changed" });
  return manager.getSnapshot();
}

function assertOutputTypes(
  add: AddRuntimeHttpDatasetCommandOutput,
  duplicate: DuplicateRuntimeHttpDatasetCommandOutput,
) {
  const addedDatasetId: string = add.datasetId;
  const duplicatedDatasetId: string = duplicate.datasetId;
  return { addedDatasetId, duplicatedDatasetId };
}

void assertOutputTypes;

describe("runtime dataset commands", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("issues the six named command descriptors without merge metadata", () => {
    const random = mockRandomUUIDSequence(["dataset-add", "dataset-copy"]);
    const cases = [
      ["runtime-dataset.add", createAddRuntimeHttpDatasetCommand()],
      [
        "runtime-dataset.update",
        createUpdateRuntimeHttpDatasetCommand({ dataset: dataset("dataset-1") }),
      ],
      [
        "runtime-dataset.duplicate",
        createDuplicateRuntimeHttpDatasetCommand({ sourceDataset: dataset("dataset-1") }),
      ],
      ["runtime-dataset.remove", createRemoveRuntimeHttpDatasetCommand({ datasetId: "dataset-1" })],
      [
        "runtime-dataset.set-enabled",
        createSetRuntimeHttpDatasetEnabledCommand({ datasetId: "dataset-1", enabled: false }),
      ],
      [
        "runtime-dataset.reorder",
        createReorderRuntimeHttpDatasetCommand({ datasetId: "dataset-1", toIndex: 1 }),
      ],
    ] as const;

    expect(random).toHaveBeenCalledTimes(2);
    for (const [type, command] of cases) {
      expect(command).toEqual({ type });
      expect(command).not.toHaveProperty("merge");
    }
  });

  it("adds the default POST/v1 dataset with a factory-time identity", () => {
    const random = mockRandomUUIDSequence(["dataset-new"]);
    const command = createAddRuntimeHttpDatasetCommand({ name: "  Runtime API  " });
    expect(random).toHaveBeenCalledTimes(1);
    expect(command).toEqual({ type: "runtime-dataset.add" });
    expect(command).not.toHaveProperty("merge");
    random.mockClear();

    const manager = new CommandManager(buildDocument());
    expect(manager.execute(command)).toEqual({
      status: "changed",
      output: { datasetId: "dataset-new" },
    });
    expect(manager.getSnapshot().document.runtimeDatasets).toEqual([
      {
        id: "dataset-new",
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
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document).not.toHaveProperty("runtimeDatasets");
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.runtimeDatasets?.[0]?.id).toBe("dataset-new");
    expect(random).not.toHaveBeenCalled();
  });

  it("uses fallback and built-in names when adding", () => {
    const random = mockRandomUUIDSequence(["dataset-fallback", "dataset-built-in"]);
    const manager = new CommandManager(buildDocument());

    expect(
      manager.execute(
        createAddRuntimeHttpDatasetCommand({ name: " ", fallbackName: "  Fallback  " }),
      ),
    ).toMatchObject({ status: "changed", output: { datasetId: "dataset-fallback" } });
    expect(manager.execute(createAddRuntimeHttpDatasetCommand())).toMatchObject({
      status: "changed",
      output: { datasetId: "dataset-built-in" },
    });
    expect(manager.getSnapshot().document.runtimeDatasets?.map((item) => item.name)).toEqual([
      "Fallback",
      "HTTP Dataset",
    ]);
    expect(random).toHaveBeenCalledTimes(2);
  });

  it("normalizes, freezes, and replaces a completed dataset in place", () => {
    const replacement = dataset("dataset-1", {
      name: "  Runtime Updated  ",
      query: [entry("shared-entry", "  site  "), entry("query-2", "  page  ")],
      headers: [entry("shared-entry", "  Authorization  ")],
    });
    replacement.request.url = " https://example.com/updated ";
    replacement.request.requiredKeysParamName = "  required  ";
    replacement.mapping = {
      mode: "array",
      arrayPath: "items",
      keyField: "key",
      valueField: "value",
    };
    const command = createUpdateRuntimeHttpDatasetCommand({ dataset: replacement });
    replacement.name = "Mutated";
    replacement.request.query[0]!.key = "mutated";

    const manager = new CommandManager(
      documentWithDatasets(dataset("before"), dataset("dataset-1"), dataset("after")),
    );
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.runtimeDatasets?.map((item) => item.id)).toEqual([
      "before",
      "dataset-1",
      "after",
    ]);
    expect(manager.getSnapshot().document.runtimeDatasets?.[1]).toMatchObject({
      name: "Runtime Updated",
      request: {
        url: "https://example.com/updated",
        requiredKeysParamName: "required",
        query: [
          expect.objectContaining({ id: "shared-entry", key: "site" }),
          expect.objectContaining({ id: "query-2", key: "page" }),
        ],
        headers: [expect.objectContaining({ id: "shared-entry", key: "Authorization" })],
      },
      mapping: { mode: "array", arrayPath: "items", keyField: "key", valueField: "value" },
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
  });

  it("rejects incomplete or duplicate update identities before issuing a command", () => {
    const blankDataset = dataset(" ");
    const blankQuery = dataset("dataset-1", { query: [entry(" ", "site")] });
    const duplicateQuery = dataset("dataset-1", {
      query: [entry("entry-1", "site"), entry("entry-1", "page")],
    });
    const duplicateHeaders = dataset("dataset-1", {
      headers: [entry("header-1", "a"), entry("header-1", "b")],
    });

    expect(() => createUpdateRuntimeHttpDatasetCommand({ dataset: blankDataset })).toThrow(
      TypeError,
    );
    expect(() => createUpdateRuntimeHttpDatasetCommand({ dataset: blankQuery })).toThrow(TypeError);
    expect(() => createUpdateRuntimeHttpDatasetCommand({ dataset: duplicateQuery })).toThrow(
      TypeError,
    );
    expect(() => createUpdateRuntimeHttpDatasetCommand({ dataset: duplicateHeaders })).toThrow(
      TypeError,
    );
    expect(() =>
      createUpdateRuntimeHttpDatasetCommand({
        dataset: dataset("dataset-1", {
          query: [entry("shared", "query")],
          headers: [entry("shared", "header")],
        }),
      }),
    ).not.toThrow();
  });

  it("rejects malformed completed datasets before command issuance", () => {
    const invalidMethod = dataset("dataset-1");
    Reflect.set(invalidMethod.request, "method", "PATCH");
    const invalidEnabled = dataset("dataset-1");
    Reflect.set(invalidEnabled, "enabled", "yes");
    const invalidEntry = dataset("dataset-1", { query: [entry("query-1", "site")] });
    Reflect.set(invalidEntry.request.query[0]!, "enabled", 1);
    const invalidInterval = dataset("dataset-1");
    invalidInterval.request.intervalMs = 0;
    const invalidTimeout = dataset("dataset-1");
    invalidTimeout.request.timeoutMs = Number.POSITIVE_INFINITY;
    const invalidMapping = dataset("dataset-1");
    Reflect.set(invalidMapping, "mapping", { mode: "legacy" });
    const random = vi.spyOn(crypto, "randomUUID");

    for (const malformed of [
      invalidMethod,
      invalidEnabled,
      invalidEntry,
      invalidInterval,
      invalidTimeout,
      invalidMapping,
    ]) {
      expect(() => createUpdateRuntimeHttpDatasetCommand({ dataset: malformed })).toThrowError(
        /^Invalid runtime dataset:/,
      );
      expect(() =>
        createDuplicateRuntimeHttpDatasetCommand({ sourceDataset: malformed }),
      ).toThrowError(/^Invalid runtime dataset:/);
    }
    expect(random).not.toHaveBeenCalled();
  });

  it("duplicates a frozen source and assigns unique dataset/query/header identities", () => {
    const source = dataset("dataset-source", {
      name: "Runtime Source",
      query: [entry("query-1", "site"), entry("query-2", "page")],
      headers: [entry("header-1", "Authorization")],
    });
    const random = mockRandomUUIDSequence([
      "dataset-copy",
      "query-1",
      "query-copy-1",
      "query-copy-1",
      "query-copy-2",
      "header-1",
      "header-copy-1",
    ]);
    const command = createDuplicateRuntimeHttpDatasetCommand({
      sourceDataset: source,
      nameSuffix: " 副本 ",
    });
    expect(random).toHaveBeenCalledTimes(7);
    expect(command).toEqual({ type: "runtime-dataset.duplicate" });
    source.name = "Mutated";
    source.request.url = "https://example.com/mutated";
    source.request.query[0]!.key = "mutated";
    random.mockClear();

    const manager = new CommandManager(
      documentWithDatasets(dataset("before"), dataset("dataset-source"), dataset("after")),
    );
    expect(manager.execute(command)).toEqual({
      status: "changed",
      output: { datasetId: "dataset-copy" },
    });
    expect(manager.getSnapshot().document.runtimeDatasets?.map((item) => item.id)).toEqual([
      "before",
      "dataset-source",
      "dataset-copy",
      "after",
    ]);
    expect(manager.getSnapshot().document.runtimeDatasets?.[2]).toMatchObject({
      id: "dataset-copy",
      name: "Runtime Source 副本",
      request: {
        url: "https://example.com/dataset-source",
        query: [
          expect.objectContaining({ id: "query-copy-1", key: "site" }),
          expect.objectContaining({ id: "query-copy-2", key: "page" }),
        ],
        headers: [expect.objectContaining({ id: "header-copy-1", key: "Authorization" })],
      },
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(random).not.toHaveBeenCalled();
  });

  it("accepts a deeply readonly dataset directly from a manager snapshot", () => {
    const manager = new CommandManager(documentWithDatasets(dataset("dataset-source")));
    const sourceDataset = manager.getSnapshot().document.runtimeDatasets?.[0];
    if (!sourceDataset) throw new Error("Expected snapshot dataset");
    const random = mockRandomUUIDSequence(["dataset-copy"]);

    const command = createDuplicateRuntimeHttpDatasetCommand({ sourceDataset });

    expect(manager.execute(command)).toEqual({
      status: "changed",
      output: { datasetId: "dataset-copy" },
    });
    expect(manager.getSnapshot().document.runtimeDatasets?.map((item) => item.id)).toEqual([
      "dataset-source",
      "dataset-copy",
    ]);
    expect(random).toHaveBeenCalledTimes(1);
  });

  it("uses the current source position and frozen payload after the source changes", () => {
    const source = dataset("source", { name: "Original", query: [entry("query-1", "site")] });
    mockRandomUUIDSequence(["copy", "query-copy"]);
    const command = createDuplicateRuntimeHttpDatasetCommand({ sourceDataset: source });
    const currentSource = dataset("source", {
      name: "Current",
      query: [entry("query-current", "x")],
    });
    const manager = new CommandManager(
      documentWithDatasets(dataset("before"), dataset("after"), currentSource),
    );

    expect(manager.execute(command)).toMatchObject({
      status: "changed",
      output: { datasetId: "copy" },
    });
    expect(manager.getSnapshot().document.runtimeDatasets?.map((item) => item.id)).toEqual([
      "before",
      "after",
      "source",
      "copy",
    ]);
    expect(manager.getSnapshot().document.runtimeDatasets?.[3]).toMatchObject({
      name: "Original Copy",
      request: { query: [expect.objectContaining({ key: "site" })] },
    });
  });

  it("makes stale source and execute-time dataset collision exact no-ops", () => {
    mockRandomUUIDSequence(["copy-stale", "copy-collision"]);
    const staleCommand = createDuplicateRuntimeHttpDatasetCommand({
      sourceDataset: dataset("missing"),
    });
    const collisionCommand = createDuplicateRuntimeHttpDatasetCommand({
      sourceDataset: dataset("dataset-1"),
    });
    const manager = new CommandManager(
      documentWithDatasets(dataset("dataset-1"), dataset("copy-collision")),
    );
    const redoSnapshot = prepareRedo(manager);

    expect(manager.execute(staleCommand)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(redoSnapshot);
    expect(manager.execute(collisionCommand)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(redoSnapshot);
  });

  it("makes an add identity collision an output-free exact no-op", () => {
    mockRandomUUIDSequence(["dataset-1"]);
    const command = createAddRuntimeHttpDatasetCommand();
    const manager = new CommandManager(documentWithDatasets(dataset("dataset-1")));
    const redoSnapshot = prepareRedo(manager);

    expect(manager.execute(command)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(redoSnapshot);
  });

  it("rejects duplicate copied entry IDs atomically while allowing cross-namespace reuse", () => {
    const source = dataset("source", { query: [entry("source-query", "site")] });
    const duplicateEntryIntent: RuntimeDatasetDuplicateIntent = {
      sourceId: "source",
      copy: dataset("copy", {
        query: [entry("duplicate", "a"), entry("duplicate", "b")],
      }),
    };
    expect(
      resolveRuntimeDatasetsWithDuplicatedDataset([source], duplicateEntryIntent),
    ).toBeUndefined();

    const crossNamespaceIntent: RuntimeDatasetDuplicateIntent = {
      sourceId: "source",
      copy: dataset("copy", {
        query: [entry("shared", "query")],
        headers: [entry("shared", "header")],
      }),
    };
    const other = dataset("other", {
      query: [entry("shared", "other-query")],
      headers: [entry("shared", "other-header")],
    });
    expect(
      resolveRuntimeDatasetsWithDuplicatedDataset([other, source], crossNamespaceIntent)?.[2],
    ).toMatchObject({ id: "copy" });
  });

  it("clamps reorder against current bounds and preserves order for no-op cases", () => {
    const manager = new CommandManager(
      documentWithDatasets(dataset("a"), dataset("b"), dataset("c")),
    );
    expect(
      manager.execute(createReorderRuntimeHttpDatasetCommand({ datasetId: "b", toIndex: -99.8 })),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.runtimeDatasets?.map((item) => item.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(
      manager.execute(createReorderRuntimeHttpDatasetCommand({ datasetId: "b", toIndex: 99.8 })),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.runtimeDatasets?.map((item) => item.id)).toEqual([
      "a",
      "c",
      "b",
    ]);

    const beforeSame = manager.getSnapshot();
    expect(
      manager.execute(createReorderRuntimeHttpDatasetCommand({ datasetId: "b", toIndex: 2.9 })),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(beforeSame);
    expect(
      manager.execute(createReorderRuntimeHttpDatasetCommand({ datasetId: "missing", toIndex: 0 })),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(beforeSame);
    expect(
      manager.execute(
        createReorderRuntimeHttpDatasetCommand({ datasetId: "b", toIndex: Number.NaN }),
      ),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(beforeSame);
  });

  it("keeps redo/revision/events for equal or missing mutations and changes once otherwise", () => {
    const manager = new CommandManager(documentWithDatasets(dataset("dataset-1")));
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const redoSnapshot = prepareRedo(manager);
    events.mockClear();

    const noOps = [
      createUpdateRuntimeHttpDatasetCommand({ dataset: dataset("dataset-1") }),
      createSetRuntimeHttpDatasetEnabledCommand({ datasetId: "dataset-1", enabled: true }),
      createRemoveRuntimeHttpDatasetCommand({ datasetId: "missing" }),
      createReorderRuntimeHttpDatasetCommand({ datasetId: "dataset-1", toIndex: 0 }),
    ];
    for (const command of noOps) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(redoSnapshot);
    }
    expect(events).not.toHaveBeenCalled();

    expect(
      manager.execute(
        createUpdateRuntimeHttpDatasetCommand({
          dataset: dataset("dataset-1", { name: "Changed" }),
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: redoSnapshot.documentRevision + 1,
      canRedo: false,
      canUndo: true,
    });
    expect(events).toHaveBeenCalledTimes(1);
  });

  it("removes the final dataset canonically and supports enabled/remove undo-redo", () => {
    const manager = new CommandManager(documentWithDatasets(dataset("dataset-1")));
    expect(
      manager.execute(
        createSetRuntimeHttpDatasetEnabledCommand({ datasetId: "dataset-1", enabled: false }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.runtimeDatasets?.[0]?.enabled).toBe(false);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });

    expect(
      manager.execute(createRemoveRuntimeHttpDatasetCommand({ datasetId: "dataset-1" })),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document).not.toHaveProperty("runtimeDatasets");
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.runtimeDatasets?.[0]?.id).toBe("dataset-1");
    expect(manager.redo()).toEqual({ status: "changed" });
  });

  it("matches the legacy ordered CRUD result with fixed identities", () => {
    const initial = documentWithDatasets(
      dataset("dataset-1", {
        query: [entry("query-1", "site")],
        headers: [entry("header-1", "Authorization")],
      }),
      dataset("dataset-2"),
    );
    const legacy = createHeadlessState({ initialDocument: initial });
    const manager = new CommandManager(initial);
    const legacyRandom = mockRandomUUIDSequence(["dataset-copy", "query-copy", "header-copy"]);
    expect(
      duplicateRuntimeHttpDataset(legacy, { datasetId: "dataset-1", nameSuffix: " 副本" }),
    ).toBe("dataset-copy");
    legacyRandom.mockRestore();
    const commandRandom = mockRandomUUIDSequence(["dataset-copy", "query-copy", "header-copy"]);
    const duplicate = createDuplicateRuntimeHttpDatasetCommand({
      sourceDataset: initial.runtimeDatasets[0]!,
      nameSuffix: " 副本",
    });
    commandRandom.mockRestore();

    reorderRuntimeHttpDataset(legacy, { datasetId: "dataset-copy", toIndex: 99 });
    setRuntimeHttpDatasetEnabled(legacy, { datasetId: "dataset-copy", enabled: false });
    patchRuntimeHttpDataset(legacy, {
      dataset: { ...legacy.runtimeDatasets[0]!, name: " Updated " },
    });
    removeRuntimeHttpDataset(legacy, { datasetId: "dataset-2" });

    expect(manager.execute(duplicate)).toMatchObject({ status: "changed" });
    expect(
      manager.execute(
        createReorderRuntimeHttpDatasetCommand({ datasetId: "dataset-copy", toIndex: 99 }),
      ),
    ).toEqual({ status: "changed" });
    expect(
      manager.execute(
        createSetRuntimeHttpDatasetEnabledCommand({
          datasetId: "dataset-copy",
          enabled: false,
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(
      manager.execute(
        createUpdateRuntimeHttpDatasetCommand({
          dataset: { ...initial.runtimeDatasets[0]!, name: " Updated " },
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(
      manager.execute(createRemoveRuntimeHttpDatasetCommand({ datasetId: "dataset-2" })),
    ).toEqual({ status: "changed" });

    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));
  });

  it("does not access random or runtime capabilities during execute/undo/redo", () => {
    const source = dataset("dataset-1", { query: [entry("query-1", "site")] });
    mockRandomUUIDSequence(["dataset-copy", "query-copy"]).mockRestore();
    const command = createDuplicateRuntimeHttpDatasetCommand({ sourceDataset: source });
    const random = vi.spyOn(crypto, "randomUUID");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const timeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const manager = new CommandManager(documentWithDatasets(source));

    expect(manager.execute(command)).toMatchObject({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(random).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(timeoutSpy).not.toHaveBeenCalled();
  });
});
