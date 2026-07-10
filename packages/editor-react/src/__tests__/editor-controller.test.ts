import {
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createDefaultCanvasConfig,
  type EditorDocument,
} from "@ek-aiot/2d-editor-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApplyDocumentHistoryPolicy,
  type EditorDocumentChangeMeta,
  createEditorController,
} from "../controller/editorController";

function createDoc(params: { backgroundColor: string }): EditorDocument {
  const canvas = createDefaultCanvasConfig();
  canvas.backgroundColor = params.backgroundColor;
  return {
    schemaVersion: EditorSchemaVersion,
    canvas,
    nodes: [],
  };
}

function mockRandomUUIDSequence(ids: string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const next = ids[index] ?? `uuid-${index}`;
    index += 1;
    return next as UUID;
  });
}

describe("editor-react editor controller", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("可以在不挂载 React 的情况下创建 controller，并产出初始 snapshot", () => {
    const controller = createEditorController();
    const snapshot = controller.getSnapshot();

    expect(snapshot.revision).toBe(0);
    expect(snapshot.mode).toBe(EditorMode.EDIT);
    expect(snapshot.bindingValues).toEqual({});

    expect(snapshot.headlessState.activeTool).toBe(EditorTool.SELECT);
    expect(snapshot.headlessState.selectedNodeIds).toEqual([]);
    expect(snapshot.selectedNodeIds).toEqual([]);
    expect(snapshot.selectedNodes).toEqual([]);

    expect(snapshot.capabilities).toEqual({
      canUndo: false,
      canRedo: false,
      canPaste: false,
      hasSelection: false,
      hasMultiSelection: false,
      selectedCount: 0,
    });
  });

  it("getSnapshot 在 revision 未变化时返回同一引用，notify 后返回新对象", () => {
    const controller = createEditorController();
    const first = controller.getSnapshot();
    const second = controller.getSnapshot();
    expect(second).toBe(first);

    controller.actions.clearSelection();

    const third = controller.getSnapshot();
    expect(third).not.toBe(first);
    expect(third.revision).toBe(1);
  });

  it("subscribe/unsubscribe 行为稳定，且 self-unsubscribe 不影响其他 listener", () => {
    const controller = createEditorController();

    let callsA = 0;
    let callsB = 0;

    const unsubscribeA = controller.subscribe(() => {
      callsA += 1;
      unsubscribeA();
    });
    controller.subscribe(() => {
      callsB += 1;
    });

    controller.actions.clearSelection();
    expect(callsA).toBe(1);
    expect(callsB).toBe(1);

    controller.actions.clearSelection();
    expect(callsA).toBe(1);
    expect(callsB).toBe(2);
  });

  it("exportDocument 返回 clone，且不会包含 mode/bindingValues/materials 等 runtime 字段", () => {
    const controller = createEditorController({
      initialMode: EditorMode.PREVIEW,
      initialBindingValues: { temperature: 12 },
      initialMaterials: [],
    });

    const doc = controller.exportDocument();
    expect(Object.keys(doc).sort()).toEqual(["canvas", "nodes", "schemaVersion"]);
    expect("bindingValues" in (doc as unknown as Record<string, unknown>)).toBe(false);
    expect("materials" in (doc as unknown as Record<string, unknown>)).toBe(false);
    expect("mode" in (doc as unknown as Record<string, unknown>)).toBe(false);

    const before = controller.exportDocument();
    before.canvas.backgroundColor = "#ff0000";
    const after = controller.exportDocument();
    expect(after.canvas.backgroundColor).not.toBe("#ff0000");
  });

  it("applyDocument 支持 checkpoint 策略，并能通过 undo 恢复之前的导出 document", () => {
    const docA = createDoc({ backgroundColor: "#ffffff" });
    const docB = createDoc({ backgroundColor: "#000000" });

    const controller = createEditorController({ initialDocument: docA });

    controller.applyDocument(docB, {
      source: "user",
      historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT,
    });

    expect(controller.exportDocument().canvas.backgroundColor).toBe("#000000");

    controller.actions.undo();
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#ffffff");
  });

  it("applyDocument 默认 CLEAR 会清空历史，调用方需要显式传入 CHECKPOINT 才能 undo", () => {
    const docA = createDoc({ backgroundColor: "#ffffff" });
    const docB = createDoc({ backgroundColor: "#000000" });
    const docC = createDoc({ backgroundColor: "#f97316" });

    const controller = createEditorController({ initialDocument: docA });
    controller.applyDocument(docB, {
      source: "host",
      historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT,
    });
    expect(controller.getSnapshot().capabilities.canUndo).toBe(true);

    controller.applyDocument(docC);

    expect(controller.exportDocument().canvas.backgroundColor).toBe("#f97316");
    expect(controller.getSnapshot().capabilities.canUndo).toBe(false);
    expect(controller.getSnapshot().capabilities.canRedo).toBe(false);
  });

  it("onDocumentChange 只在 document-affecting 写入时触发", () => {
    const docA = createDoc({ backgroundColor: "#ffffff" });
    const docB = createDoc({ backgroundColor: "#000000" });

    const records: Array<{ color: string; meta: EditorDocumentChangeMeta }> = [];
    const controller = createEditorController({
      initialDocument: docA,
      onDocumentChange: (doc, meta) => {
        records.push({ color: doc.canvas.backgroundColor, meta });
      },
    });

    controller.actions.clearSelection();
    controller.actions.copySelectedNodes();
    controller.setMode(EditorMode.PREVIEW);
    controller.setBindingValues({ foo: 1 });
    controller.setMaterials([]);

    expect(records).toEqual([]);

    controller.applyDocument(docB, { historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT });
    expect(records.length).toBe(1);
    expect(records[0]?.color).toBe("#000000");
    expect(records[0]?.meta).toMatchObject({
      kind: "applyDocument",
      source: "host",
      historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT,
    });

    controller.actions.undo();
    expect(records.length).toBe(2);
    expect(records[1]?.color).toBe("#ffffff");
    expect(records[1]?.meta).toMatchObject({
      kind: "action",
      action: "undoHistory",
    });
  });

  it("runtime dataset actions 会触发 document change，并随 document 导出", () => {
    const records: Array<{
      runtimeDatasets: EditorDocument["runtimeDatasets"];
      meta: EditorDocumentChangeMeta;
    }> = [];
    const controller = createEditorController({
      onDocumentChange: (doc, meta) => {
        records.push({ runtimeDatasets: doc.runtimeDatasets, meta });
      },
    });

    mockRandomUUIDSequence(["dataset-1", "dataset-copy"]);

    const id = controller.actions.addRuntimeHttpDataset({ name: "  Runtime API  " });
    expect(id).toBe("dataset-1");
    expect(records[0]?.runtimeDatasets?.[0]?.name).toBe("Runtime API");

    const dataset = controller.exportDocument().runtimeDatasets![0]!;
    controller.actions.patchRuntimeHttpDataset({
      dataset: {
        ...dataset,
        request: {
          ...dataset.request,
          url: " https://example.com/runtime ",
          query: [{ id: "query-1", key: " site ", value: "${siteId}", enabled: true }],
        },
        mapping: { mode: "object", objectPath: "values" },
      },
    });
    expect(controller.exportDocument().runtimeDatasets?.[0]).toMatchObject({
      request: { url: "https://example.com/runtime" },
      mapping: { mode: "object", objectPath: "values" },
    });

    const copyId = controller.actions.duplicateRuntimeHttpDataset({
      datasetId: "dataset-1",
      nameSuffix: " Copy",
    });
    expect(copyId).toBe("dataset-copy");

    controller.actions.reorderRuntimeHttpDataset({ datasetId: "dataset-copy", toIndex: 0 });
    controller.actions.setRuntimeHttpDatasetEnabled({ datasetId: "dataset-copy", enabled: false });
    controller.actions.removeRuntimeHttpDataset({ datasetId: "dataset-1" });

    const exported = controller.exportDocument();
    expect(Object.keys(exported).sort()).toEqual([
      "canvas",
      "nodes",
      "runtimeDatasets",
      "schemaVersion",
    ]);
    expect(exported.runtimeDatasets?.map((item) => item.id)).toEqual(["dataset-copy"]);
    expect(exported.runtimeDatasets?.[0]?.enabled).toBe(false);
    expect(records.map((record) => record.meta.action)).toEqual([
      "addRuntimeHttpDataset",
      "patchRuntimeHttpDataset",
      "duplicateRuntimeHttpDataset",
      "reorderRuntimeHttpDataset",
      "setRuntimeHttpDatasetEnabled",
      "removeRuntimeHttpDataset",
    ]);
  });

  it("setMode / setBindingValues 遵循 same-value no-notify 规则", () => {
    const controller = createEditorController();
    let calls = 0;
    controller.subscribe(() => {
      calls += 1;
    });

    controller.setMode(EditorMode.EDIT);
    expect(calls).toBe(0);

    controller.setMode(EditorMode.PREVIEW);
    expect(calls).toBe(1);

    const snapshot = controller.getSnapshot();
    controller.setBindingValues(snapshot.bindingValues);
    expect(calls).toBe(1);
  });
});
