import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";

import { EditorSchemaVersion, type MaterialItem, type NodeInstance } from "../index";
import { createEditorToolExecutor, type AgentHighlightPort } from "../app/agent/editorToolExecutor";
import { createEditorStore } from "../stores/editor.store";

function createNode(id: string, name: string, x: number): NodeInstance {
  return {
    id,
    type: "device",
    name,
    visual: {
      x,
      y: 20,
      width: 80,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createHarness() {
  setActivePinia(createPinia());
  const store = createEditorStore(`agent-tools-${createUuid()}`)();
  const canvas = structuredClone(store.exportDocument().canvas);
  store.resetDocument(
    {
      schemaVersion: EditorSchemaVersion,
      topologicalConnections: [],
      dataSources: { connections: {}, bindings: {} },
      canvas,
      nodes: [
        createNode("pump-1", "循环泵", 10),
        createNode("pump-2", "循环泵", 110),
        createNode("tank-1", "水箱", 210),
      ],
    },
    "agent tool test",
  );
  const highlight: AgentHighlightPort = {
    show: vi.fn(),
    clear: vi.fn(),
  };
  return { store, highlight, executor: createEditorToolExecutor({ store, highlight }) };
}

describe("EditorToolExecutor", () => {
  it("returns bounded projected nodes and clarifies an ambiguous exact target without changing selection", () => {
    const { store, highlight, executor } = createHarness();
    const documentRevision = store.documentRevision;

    expect(
      executor.execute({
        toolCallId: "find-page",
        name: "nodes.find",
        arguments: {
          fields: ["id", "name", "bounds"],
          limit: 2,
        },
      }),
    ).toEqual({
      toolCallId: "find-page",
      name: "nodes.find",
      status: "noop",
      summary: "找到 3 个节点，返回 2 个。",
      data: {
        documentRevision,
        items: [
          { id: "pump-1", name: "循环泵", bounds: { x: 10, y: 20, width: 80, height: 40 } },
          {
            id: "pump-2",
            name: "循环泵",
            bounds: { x: 110, y: 20, width: 80, height: 40 },
          },
        ],
        total: 3,
        nextCursor: "2",
      },
    });

    const result = executor.execute({
      toolCallId: "find-target",
      name: "nodes.find",
      arguments: {
        query: { name: "循环泵", nameMatch: "exact" },
        fields: ["id", "name", "type"],
        resolveTarget: true,
      },
    });

    expect(result).toEqual({
      toolCallId: "find-target",
      name: "nodes.find",
      status: "needs_clarification",
      summary: "找到 2 个符合条件的节点，需要选择目标。",
      data: {
        documentRevision,
        candidates: [
          { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵" },
          { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵" },
        ],
      },
    });
    expect(highlight.show).toHaveBeenCalledWith({
      toolCallId: "find-target",
      documentRevision,
      candidates: [
        { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵" },
        { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵" },
      ],
    });
    expect(store.selectedNodeIds).toEqual([]);
    expect(store.documentRevision).toBe(documentRevision);
    expect(store.canUndo).toBe(false);

    expect(
      executor.execute({
        toolCallId: "find-unique-exact",
        name: "nodes.find",
        arguments: {
          query: { name: "水箱", nameMatch: "exact" },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({
      status: "noop",
      data: { documentRevision, targetIds: ["tank-1"] },
    });

    expect(
      executor.execute({
        toolCallId: "find-unique-fuzzy",
        name: "nodes.find",
        arguments: { query: { name: "水" }, resolveTarget: true },
      }),
    ).toMatchObject({
      status: "rejected",
      data: { error: { code: "unstable_target_query" } },
    });
  });

  it("observes workspace, canvas, node details, selection, materials, and history through bounded projections", () => {
    const { store, executor } = createHarness();
    const materials: MaterialItem[] = [
      {
        type: "pump",
        name: "水泵",
        category: "hvac",
        thumbnail: "pump.png",
        defaultVisual: { width: 80, height: 40, renderType: "image", src: "pump.png" },
      },
      {
        type: "tank",
        name: "水箱",
        category: "hvac",
        thumbnail: "tank.png",
        defaultVisual: { width: 100, height: 80, renderType: "image", src: "tank.png" },
      },
    ];
    store.setMaterials(materials);
    store.setSelectedNodeIds(["pump-1", "tank-1"]);
    const documentRevision = store.documentRevision;

    expect(
      executor.execute({
        toolCallId: "workspace",
        name: "workspace.get_summary",
        arguments: {},
      }),
    ).toEqual({
      toolCallId: "workspace",
      name: "workspace.get_summary",
      status: "noop",
      summary: "工作区包含 3 个节点，当前选择 2 个。",
      data: {
        documentRevision,
        snapshotRevision: store.revision,
        nodeCount: 3,
        selectedCount: 2,
        materialCount: 2,
        underlay: null,
      },
    });
    expect(
      executor.execute({
        toolCallId: "canvas",
        name: "canvas.get_settings",
        arguments: { fields: ["sizeMode", "backgroundColor"] },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        documentRevision,
        settings: { sizeMode: "fit", backgroundColor: "#ffffff" },
      },
    });
    expect(
      executor.execute({
        toolCallId: "nodes",
        name: "nodes.get",
        arguments: {
          targetIds: ["pump-2", "tank-1"],
          fields: ["id", "name", "visible"],
          cursor: "1",
          limit: 1,
        },
      }),
    ).toMatchObject({
      status: "noop",
      data: { items: [{ id: "tank-1", name: "水箱", visible: true }], total: 2 },
    });
    expect(
      executor.execute({
        toolCallId: "selection",
        name: "selection.get",
        arguments: { fields: ["id", "name"], limit: 1 },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        items: [{ id: "pump-1", name: "循环泵" }],
        total: 2,
        nextCursor: "1",
      },
    });
    expect(
      executor.execute({
        toolCallId: "materials",
        name: "materials.list",
        arguments: { category: "hvac", fields: ["type", "name"], limit: 1 },
      }),
    ).toMatchObject({
      status: "noop",
      data: { items: [{ type: "pump", name: "水泵" }], total: 2, nextCursor: "1" },
    });
    expect(
      executor.execute({
        toolCallId: "history",
        name: "history.get_summary",
        arguments: {},
      }),
    ).toEqual({
      toolCallId: "history",
      name: "history.get_summary",
      status: "noop",
      summary: "当前没有可撤销或重做的文档操作。",
      data: { documentRevision, canUndo: false, canRedo: false },
    });
  });

  it("sets only stable targets at the observed document revision without creating document history", () => {
    const { store, highlight, executor } = createHarness();
    const documentRevision = store.documentRevision;

    expect(
      executor.execute({
        toolCallId: "selection-set",
        name: "selection.set",
        arguments: { targetIds: ["pump-1", "tank-1"], expectedRevision: documentRevision },
      }),
    ).toEqual({
      toolCallId: "selection-set",
      name: "selection.set",
      status: "changed",
      summary: "已选择 2 个节点。",
      data: { documentRevision, targetIds: ["pump-1", "tank-1"] },
    });
    expect(store.selectedNodeIds).toEqual(["pump-1", "tank-1"]);
    expect(store.documentRevision).toBe(documentRevision);
    expect(store.canUndo).toBe(false);
    expect(highlight.clear).toHaveBeenCalledOnce();

    expect(
      executor.execute({
        toolCallId: "selection-noop",
        name: "selection.set",
        arguments: { targetIds: ["pump-1", "tank-1"], expectedRevision: documentRevision },
      }),
    ).toMatchObject({ status: "noop" });
    expect(
      executor.execute({
        toolCallId: "selection-stale",
        name: "selection.set",
        arguments: { targetIds: ["pump-2"], expectedRevision: documentRevision + 1 },
      }),
    ).toEqual({
      toolCallId: "selection-stale",
      name: "selection.set",
      status: "revision_conflict",
      summary: `目标基于 revision ${documentRevision + 1}，当前文档为 ${documentRevision}。`,
      data: { documentRevision, targetIds: ["pump-1", "tank-1"] },
    });
    expect(
      executor.execute({
        toolCallId: "selection-missing",
        name: "selection.set",
        arguments: { targetIds: ["missing-node"], expectedRevision: documentRevision },
      }),
    ).toEqual({
      toolCallId: "selection-missing",
      name: "selection.set",
      status: "failed",
      summary: "目标节点不存在：missing-node。",
      data: { documentRevision, targetIds: ["pump-1", "tank-1"] },
    });
  });

  it("creates a material node through one Agent execution batch at the observed revision", () => {
    const { store, executor } = createHarness();
    store.setMaterials([
      {
        type: "text_multi",
        name: "多行文本",
        category: "basic_shape",
        thumbnail: "text.svg",
        defaultVisual: { width: 120, height: 48, renderType: "text" },
      },
    ]);
    const documentRevision = store.documentRevision;

    const result = executor.execute(
      {
        toolCallId: "create-title",
        name: "nodes.create",
        arguments: {
          materialType: "text_multi",
          worldPosition: { x: 160, y: 90 },
          initial: { text: "设备总览" },
          expectedRevision: documentRevision,
          fencingToken: 11,
        },
      },
      { batchId: "batch-create" },
    );

    expect(result).toMatchObject({
      toolCallId: "create-title",
      name: "nodes.create",
      status: "changed",
      data: {
        previousDocumentRevision: documentRevision,
        documentRevision: documentRevision + 1,
        targetIds: [expect.any(String)],
      },
    });
    expect(store.nodes[store.nodes.length - 1]).toMatchObject({
      type: "text_multi",
      name: "设备总览",
      visual: { x: 100, y: 66, width: 120, height: 48 },
    });
    expect(store.canUndoBatch("batch-create")).toBe(true);
    expect(store.undoBatch("batch-create")).toMatchObject({ status: "changed" });
    expect(store.nodes).toHaveLength(3);

    expect(
      executor.execute(
        {
          toolCallId: "create-stale",
          name: "nodes.create",
          arguments: {
            materialType: "text_multi",
            worldPosition: { x: 20, y: 30 },
            expectedRevision: documentRevision,
            fencingToken: 11,
          },
        },
        { batchId: "batch-stale" },
      ),
    ).toMatchObject({ status: "revision_conflict" });
  });

  it("creates a real pipe through one Agent execution batch and undoes the batch", () => {
    const { store, executor } = createHarness();
    const documentRevision = store.documentRevision;

    const result = executor.execute(
      {
        toolCallId: "create-supply-pipe",
        name: "pipes.create",
        arguments: {
          points: [
            { x: 10, y: 20 },
            { x: 90, y: 20 },
            { x: 90, y: 80 },
          ],
          name: "冷冻水供水管",
          expectedRevision: documentRevision,
          fencingToken: 11,
        },
      },
      { batchId: "batch-create-pipe" },
    );

    expect(result).toMatchObject({
      toolCallId: "create-supply-pipe",
      name: "pipes.create",
      status: "changed",
      data: {
        previousDocumentRevision: documentRevision,
        documentRevision: documentRevision + 1,
        targetIds: [expect.any(String)],
      },
    });
    const pipeId = "targetIds" in result.data ? result.data.targetIds[0] : undefined;
    expect(store.nodes.find((node) => node.id === pipeId)).toMatchObject({
      id: pipeId,
      type: "pipe_path",
      name: "冷冻水供水管",
      visual: { x: 10, y: 20, width: 80, height: 60 },
      geometryData: {
        kind: "pipe_path",
        points: [
          { x: 0, y: 0 },
          { x: 80, y: 0 },
          { x: 80, y: 60 },
        ],
      },
    });
    expect(store.canUndoBatch("batch-create-pipe")).toBe(true);
    expect(store.undoBatch("batch-create-pipe")).toMatchObject({ status: "changed" });
    expect(store.nodes.some((node) => node.id === pipeId)).toBe(false);
  });

  it("rejects degenerate pipe geometry without changing the document or execution batch", () => {
    const { store, executor } = createHarness();
    const documentRevision = store.documentRevision;

    expect(
      executor.execute(
        {
          toolCallId: "create-degenerate-pipe",
          name: "pipes.create",
          arguments: {
            points: [
              { x: 40, y: 60 },
              { x: 40, y: 60 },
            ],
            expectedRevision: documentRevision,
            fencingToken: 11,
          },
        },
        { batchId: "batch-degenerate-pipe" },
      ),
    ).toEqual({
      toolCallId: "create-degenerate-pipe",
      name: "pipes.create",
      status: "failed",
      summary: "管道几何无效。",
      data: {
        documentRevision,
        error: {
          code: "invalid_pipe_geometry",
          message: "Pipe path requires at least two distinct points.",
        },
      },
    });
    expect(store.documentRevision).toBe(documentRevision);
    expect(store.nodes).toHaveLength(3);
    expect(store.canUndoBatch("batch-degenerate-pipe")).toBe(false);
  });

  it("requires the observed revision and an execution batch before creating a pipe", () => {
    const { store, executor } = createHarness();
    const documentRevision = store.documentRevision;
    const arguments_ = {
      points: [
        { x: 20, y: 40 },
        { x: 120, y: 40 },
      ],
      expectedRevision: documentRevision,
      fencingToken: 11,
    };

    expect(
      executor.execute({
        toolCallId: "create-pipe-without-batch",
        name: "pipes.create",
        arguments: arguments_,
      }),
    ).toMatchObject({
      status: "failed",
      data: { documentRevision, error: { code: "missing_execution_batch" } },
    });

    store.setCanvasBackgroundColor("#f8fafc");
    expect(
      executor.execute(
        {
          toolCallId: "create-stale-pipe",
          name: "pipes.create",
          arguments: arguments_,
        },
        { batchId: "batch-stale-pipe" },
      ),
    ).toMatchObject({
      status: "revision_conflict",
      data: { documentRevision: documentRevision + 1, targetIds: [] },
    });
    expect(store.nodes).toHaveLength(3);
  });

  it("names a newly created non-text node through the same Agent execution batch", () => {
    const { store, executor } = createHarness();
    store.setMaterials([
      {
        type: "rect",
        name: "矩形",
        category: "basic_shape",
        thumbnail: "rect.svg",
        defaultVisual: { width: 100, height: 60, renderType: "rect" },
      },
    ]);
    const batchId = "batch-create-and-name";

    const created = executor.execute(
      {
        toolCallId: "create-rectangle",
        name: "nodes.create",
        arguments: {
          materialType: "rect",
          worldPosition: { x: 160, y: 90 },
          expectedRevision: store.documentRevision,
          fencingToken: 11,
        },
      },
      { batchId },
    );
    expect(created).toMatchObject({ status: "changed", data: { targetIds: [expect.any(String)] } });
    const targetIds = "targetIds" in created.data ? created.data.targetIds : [];

    expect(
      executor.execute(
        {
          toolCallId: "name-rectangle",
          name: "nodes.set_name",
          arguments: {
            targetIds,
            name: "主背景",
            expectedRevision: store.documentRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed", data: { targetIds } });
    expect(store.nodes.find((node) => node.id === targetIds[0])?.name).toBe("主背景");
    expect(store.canUndoBatch(batchId)).toBe(true);
    expect(store.undoBatch(batchId)).toMatchObject({ status: "changed" });
    expect(store.nodes.some((node) => node.id === targetIds[0])).toBe(false);
  });

  it("duplicates stable targets through document history and selects the explicit result hint", () => {
    const { store, executor } = createHarness();
    store.setSelectedNodeIds(["tank-1"]);
    const documentRevision = store.documentRevision;

    const result = executor.execute(
      {
        toolCallId: "duplicate-pump",
        name: "nodes.duplicate",
        arguments: {
          targetIds: ["pump-1"],
          expectedRevision: documentRevision,
          fencingToken: 11,
        },
      },
      { batchId: "batch-duplicate" },
    );

    expect(result).toMatchObject({
      toolCallId: "duplicate-pump",
      name: "nodes.duplicate",
      status: "changed",
      data: {
        previousDocumentRevision: documentRevision,
        documentRevision: documentRevision + 1,
        targetIds: [expect.any(String)],
        selectionHint: { kind: "replace", targetIds: [expect.any(String)] },
      },
    });
    const targetIds = "targetIds" in result.data ? result.data.targetIds : [];
    const duplicate = store.nodes.find((node) => node.id === targetIds[0]);
    expect(duplicate).toMatchObject({
      name: "循环泵",
      visual: { x: 34, y: 44, width: 80, height: 40 },
    });
    expect(store.selectedNodeIds).toEqual(targetIds);
    expect(store.canUndoBatch("batch-duplicate")).toBe(true);
    expect(store.undoBatch("batch-duplicate")).toMatchObject({ status: "changed" });
    expect(store.nodes).toHaveLength(3);
  });

  it("deletes stable targets through the execution batch without changing selection", () => {
    const { store, executor } = createHarness();
    store.setSelectedNodeIds(["tank-1"]);
    const documentRevision = store.documentRevision;

    const result = executor.execute(
      {
        toolCallId: "delete-pumps",
        name: "nodes.delete",
        arguments: {
          targetIds: ["pump-1", "pump-2"],
          expectedRevision: documentRevision,
          fencingToken: 11,
        },
      },
      { batchId: "batch-delete" },
    );

    expect(result).toMatchObject({
      toolCallId: "delete-pumps",
      name: "nodes.delete",
      status: "changed",
      data: {
        previousDocumentRevision: documentRevision,
        documentRevision: documentRevision + 1,
        targetIds: ["pump-1", "pump-2"],
      },
    });
    expect(store.nodes.map((node) => node.id)).toEqual(["tank-1"]);
    expect(store.selectedNodeIds).toEqual(["tank-1"]);
    expect(store.canUndoBatch("batch-delete")).toBe(true);
    expect(store.undoBatch("batch-delete")).toMatchObject({ status: "changed" });
    expect(store.nodes.map((node) => node.id)).toEqual(["pump-1", "pump-2", "tank-1"]);
  });

  it("moves, transforms, reorders, aligns, and distributes stable targets in one observable batch", () => {
    const { store, executor } = createHarness();
    store.setSelectedNodeIds(["tank-1"]);
    const batchId = "batch-arrange";

    const moveRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "move-pumps",
          name: "nodes.move",
          arguments: {
            targetIds: ["pump-1", "pump-2"],
            delta: { x: 10, y: 5 },
            expectedRevision: moveRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({
      status: "changed",
      data: { previousDocumentRevision: moveRevision, documentRevision: moveRevision + 1 },
    });
    expect(store.nodes.slice(0, 2).map((node) => [node.visual.x, node.visual.y])).toEqual([
      [20, 25],
      [120, 25],
    ]);

    const transformRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "transform-pump",
          name: "nodes.transform",
          arguments: {
            targetIds: ["pump-1"],
            transform: { width: 100, scaleX: 1.25, rotation: 15 },
            expectedRevision: transformRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: transformRevision + 1 } });
    expect(store.nodes[0]?.visual).toMatchObject({ width: 125, scaleX: 1, rotation: 15 });

    const reorderRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "reorder-pump",
          name: "nodes.reorder",
          arguments: {
            targetIds: ["pump-1"],
            kind: "front",
            expectedRevision: reorderRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: reorderRevision + 1 } });
    expect(store.nodes.find((node) => node.id === "pump-1")?.visual.zIndex).toBe(2);

    const alignRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "align-pumps",
          name: "nodes.align",
          arguments: {
            targetIds: ["pump-1", "pump-2"],
            kind: "left",
            expectedRevision: alignRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: alignRevision + 1 } });
    expect(store.nodes.slice(0, 2).map((node) => node.visual.x)).toEqual([20, 20]);

    const distributeRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "distribute-all",
          name: "nodes.distribute",
          arguments: {
            targetIds: ["pump-1", "pump-2", "tank-1"],
            kind: "hspace",
            expectedRevision: distributeRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: distributeRevision + 1 } });

    expect(store.selectedNodeIds).toEqual(["tank-1"]);
    expect(store.canUndoBatch(batchId)).toBe(true);
    expect(
      executor.execute({
        toolCallId: "history-after-arrange",
        name: "history.get_summary",
        arguments: {},
      }),
    ).toMatchObject({ data: { documentRevision: distributeRevision + 1, canUndo: true } });
    expect(store.undoBatch(batchId)).toMatchObject({ status: "changed" });
    expect(store.nodes.map((node) => node.visual.x)).toEqual([10, 110, 210]);
  });

  it("updates text, MVP appearance, and visibility through stable semantic targets", () => {
    const { store, executor } = createHarness();
    const document = store.exportDocument();
    document.nodes[2] = { ...document.nodes[2]!, type: "text_single", name: "旧标题" };
    store.resetDocument(document, "prepare text target");
    const batchId = "batch-content";

    const textRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "set-text",
          name: "nodes.set_text",
          arguments: {
            targetIds: ["tank-1"],
            text: "设备总览",
            expectedRevision: textRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({
      status: "changed",
      data: { previousDocumentRevision: textRevision, documentRevision: textRevision + 1 },
    });
    expect(store.nodes.find((node) => node.id === "tank-1")?.name).toBe("设备总览");

    const nameRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "set-name",
          name: "nodes.set_name",
          arguments: {
            targetIds: ["pump-1"],
            name: "主循环泵",
            expectedRevision: nameRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({
      status: "changed",
      data: { previousDocumentRevision: nameRevision, documentRevision: nameRevision + 1 },
    });
    expect(store.nodes.find((node) => node.id === "pump-1")?.name).toBe("主循环泵");

    const appearanceRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "set-appearance",
          name: "nodes.set_appearance",
          arguments: {
            targetIds: ["pump-1", "pump-2"],
            appearance: { fill: "#123456", opacity: 0.5 },
            expectedRevision: appearanceRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: appearanceRevision + 1 } });
    expect(store.nodes.slice(0, 2).map((node) => node.visual)).toEqual([
      expect.objectContaining({ fill: "#123456", opacity: 0.5, stroke: "#0f172a", strokeWidth: 2 }),
      expect.objectContaining({ fill: "#123456", opacity: 0.5, stroke: "#0f172a", strokeWidth: 2 }),
    ]);

    const visibilityRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "set-visibility",
          name: "nodes.set_visibility",
          arguments: {
            targetIds: ["pump-1"],
            visible: false,
            expectedRevision: visibilityRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: visibilityRevision + 1 } });
    expect(store.nodes.find((node) => node.id === "pump-1")?.visual.visible).toBe(false);
    expect(store.canUndoBatch(batchId)).toBe(true);

    const invalidTextRevision = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "set-text-invalid-target",
          name: "nodes.set_text",
          arguments: {
            targetIds: ["pump-1"],
            text: "不能写入设备节点",
            expectedRevision: invalidTextRevision,
            fencingToken: 11,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "failed", data: { error: { code: "target_not_text" } } });
    expect(store.documentRevision).toBe(invalidTextRevision);
  });

  it("updates basic canvas settings atomically and navigates only the resolved history target", () => {
    const { store, executor } = createHarness();
    const updateRevision = store.documentRevision;

    expect(
      executor.execute(
        {
          toolCallId: "canvas-update",
          name: "canvas.update_settings",
          arguments: {
            settings: {
              backgroundColor: "#101828",
              fixedSize: { width: 1600, height: 900 },
              grid: { enabled: false, size: 32 },
              snapping: { enabled: true },
            },
            expectedRevision: updateRevision,
            fencingToken: 11,
          },
        },
        { batchId: "batch-canvas" },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: updateRevision + 1 } });
    expect(store.document.canvas).toMatchObject({
      sizeMode: "fixed",
      fixedSize: { width: 1600, height: 900 },
      backgroundColor: "#101828",
      grid: { enabled: false, size: 32 },
      snapping: { enabled: true },
    });
    expect(store.snapping.enabled).toBe(true);

    const summary = executor.execute({
      toolCallId: "history-summary",
      name: "history.get_summary",
      arguments: {},
    });
    expect(summary).toMatchObject({
      data: {
        documentRevision: updateRevision + 1,
        canUndo: true,
        undoTarget: {
          kind: "batch",
          id: "batch-canvas",
          commandType: "canvas.update-settings",
        },
      },
    });
    const undoTarget = "undoTarget" in summary.data ? summary.data.undoTarget : undefined;
    expect(undoTarget).toBeDefined();

    expect(
      executor.execute(
        {
          toolCallId: "history-undo-stale-target",
          name: "history.undo",
          arguments: {
            target: { ...undoTarget!, id: "another-batch" },
            expectedRevision: updateRevision + 1,
            fencingToken: 11,
          },
        },
        { batchId: "batch-history" },
      ),
    ).toMatchObject({ status: "rejected", data: { error: { code: "stale_history_target" } } });

    expect(
      executor.execute(
        {
          toolCallId: "history-undo",
          name: "history.undo",
          arguments: {
            target: undoTarget!,
            expectedRevision: updateRevision + 1,
            fencingToken: 11,
          },
        },
        { batchId: "batch-history" },
      ),
    ).toMatchObject({ status: "changed", data: { documentRevision: updateRevision + 2 } });
    expect(store.document.canvas.backgroundColor).toBe("#ffffff");
    expect(store.snapping.enabled).toBe(false);

    const redoSummary = executor.execute({
      toolCallId: "history-redo-summary",
      name: "history.get_summary",
      arguments: {},
    });
    const redoTarget = "redoTarget" in redoSummary.data ? redoSummary.data.redoTarget : undefined;
    expect(redoTarget).toMatchObject({ kind: "batch", id: "batch-canvas" });
    expect(
      executor.execute(
        {
          toolCallId: "history-redo",
          name: "history.redo",
          arguments: {
            target: redoTarget!,
            expectedRevision: store.documentRevision,
            fencingToken: 11,
          },
        },
        { batchId: "batch-history" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(store.document.canvas.backgroundColor).toBe("#101828");
  });

  it("rejects stale or missing resolved targets and preserves history for no-op geometry writes", () => {
    const { store, executor } = createHarness();
    const documentRevision = store.documentRevision;

    expect(
      executor.execute(
        {
          toolCallId: "move-noop",
          name: "nodes.move",
          arguments: {
            targetIds: ["pump-1"],
            delta: { x: 0, y: 0 },
            expectedRevision: documentRevision,
            fencingToken: 11,
          },
        },
        { batchId: "batch-noop" },
      ),
    ).toMatchObject({ status: "noop" });
    expect(store.documentRevision).toBe(documentRevision);
    expect(store.canUndoBatch("batch-noop")).toBe(false);

    expect(
      executor.execute(
        {
          toolCallId: "transform-missing",
          name: "nodes.transform",
          arguments: {
            targetIds: ["missing-node"],
            transform: { rotation: 45 },
            expectedRevision: documentRevision,
            fencingToken: 11,
          },
        },
        { batchId: "batch-missing" },
      ),
    ).toMatchObject({ status: "failed", data: { error: { code: "target_not_found" } } });
    expect(
      executor.execute(
        {
          toolCallId: "reorder-stale",
          name: "nodes.reorder",
          arguments: {
            targetIds: ["pump-1"],
            kind: "back",
            expectedRevision: documentRevision + 1,
            fencingToken: 11,
          },
        },
        { batchId: "batch-stale" },
      ),
    ).toMatchObject({ status: "revision_conflict" });
  });
});
