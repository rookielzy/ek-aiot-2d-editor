import {
  DataSourceCommandErrorCode,
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createEmptyDataSources,
  type DocumentChangeEvent,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { describe, expect, it, vi } from "vitest";

import {
  cancelEditorControllerStagePreview,
  createEditorController,
  registerEditorControllerStageCancel,
} from "../controller/editorController";

function createNode(
  id: string,
  params: Partial<Pick<NodeInstance["visual"], "x" | "y" | "width" | "height" | "zIndex">> = {},
): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x: params.x ?? 0,
      y: params.y ?? 0,
      width: params.width ?? 120,
      height: params.height ?? 80,
      rotation: 0,
      zIndex: params.zIndex ?? 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#000000",
      strokeWidth: 1,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createDoc(nodes: NodeInstance[] = []): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes,
    dataSources: createEmptyDataSources(),
  };
}

function createMaterial(): MaterialItem {
  return {
    type: "rect",
    name: "Rectangle",
    category: "basic_shape",
    thumbnail: "",
    defaultVisual: { renderType: "rect", width: 120, height: 80 },
  };
}

function createGeometryDoc(): EditorDocument {
  return createDoc([
    createNode("n1", { x: 0, y: 0, width: 100, height: 80, zIndex: 0 }),
    createNode("n2", { x: 120, y: 50, width: 80, height: 60, zIndex: 1 }),
    createNode("n3", { x: 300, y: 200, width: 140, height: 70, zIndex: 2 }),
  ]);
}

function changedCommandTypes(events: readonly DocumentChangeEvent[]): string[] {
  return events.flatMap((event) => (event.kind === "command" ? [event.commandType] : []));
}

describe("editor controller command catalog", () => {
  it("maps every canvas action to one shared command and preserves undo/redo equality", () => {
    const controller = createEditorController({ initialDocument: createDoc() });
    const events: DocumentChangeEvent[] = [];
    controller.subscribeDocumentChanges((event) => events.push(event));

    expect(controller.actions.setCanvasSizeMode("fixed")).toEqual({ status: "changed" });
    expect(controller.actions.setCanvasFixedSize(1024, 768)).toEqual({ status: "changed" });
    expect(controller.actions.setCanvasBackgroundColor("#111111")).toEqual({ status: "changed" });
    expect(
      controller.actions.setCanvasUnderlay({
        src: "asset://floor-1.pdf",
        page: 1,
        pageSize: { width: 1190.55, height: 841.89 },
      }),
    ).toEqual({ status: "changed", output: { outOfBoundsNodeIds: [] } });
    expect(controller.actions.updateCanvasUnderlay({ opacity: 0.5, visible: false })).toEqual({
      status: "changed",
    });
    expect(controller.actions.removeCanvasUnderlay()).toEqual({ status: "changed" });
    expect(controller.actions.setGridEnabled(false)).toEqual({ status: "changed" });
    expect(controller.actions.setGridSize(32)).toEqual({ status: "changed" });
    expect(controller.actions.setGridColor("#222222")).toEqual({ status: "changed" });
    expect(controller.actions.setGridOpacity(0.5)).toEqual({ status: "changed" });
    expect(controller.actions.setGridStrokeWidth(2)).toEqual({ status: "changed" });

    expect(changedCommandTypes(events)).toEqual([
      "canvas.set-size-mode",
      "canvas.set-fixed-size",
      "canvas.set-background",
      "canvas.underlay.set",
      "canvas.underlay.update",
      "canvas.underlay.remove",
      "canvas.set-grid-enabled",
      "canvas.set-grid-size",
      "canvas.set-grid-color",
      "canvas.set-grid-opacity",
      "canvas.set-grid-stroke-width",
    ]);

    const changed = controller.exportDocument();
    expect(controller.actions.undo()).toEqual({ status: "changed" });
    expect(controller.actions.redo()).toEqual({ status: "changed" });
    expect(controller.exportDocument()).toEqual(changed);
  });

  it("returns typed create outputs and lets the facade own selection hints exactly once", () => {
    const controller = createEditorController({
      initialDocument: createDoc(),
      initialSession: { materials: [createMaterial()] },
    });
    const snapshotListener = vi.fn();
    const documentListener = vi.fn();
    controller.subscribe(snapshotListener);
    controller.subscribeDocumentChanges(documentListener);

    const added = controller.actions.addNodeFromMaterial({
      materialType: "rect",
      dropWorld: { x: 40, y: 60 },
    });
    expect(added.status).toBe("changed");
    if (added.status !== "changed" || !added.output) throw new Error("Missing add output");
    expect(controller.getSnapshot().selectedNodeIds).toEqual([added.output.nodeId]);
    expect(snapshotListener).toHaveBeenCalledTimes(1);
    expect(documentListener).toHaveBeenCalledTimes(1);

    expect(controller.actions.undo()).toEqual({ status: "changed" });
    expect(controller.getSnapshot().selectedNodeIds).toEqual([]);
    expect(controller.actions.redo()).toEqual({ status: "changed" });
    expect(controller.getSnapshot().selectedNodeIds).toEqual([]);

    const pipe = controller.actions.addPipeFromWorldPoints({
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 80 },
      ],
    });
    expect(pipe.status).toBe("changed");
    if (pipe.status !== "changed" || !pipe.output) throw new Error("Missing pipe output");
    expect(controller.getSnapshot().selectedNodeIds).toEqual([pipe.output.pipeId]);
    expect(
      controller.actions.patchPipeFromWorldPoints({
        id: pipe.output.pipeId,
        pointsWorld: [
          { x: 0, y: 0 },
          { x: 150, y: 90 },
        ],
      }),
    ).toEqual({ status: "changed" });
    expect(
      controller.actions.patchPipeGeometryStyle({
        id: pipe.output.pipeId,
        patch: { dashed: true },
      }),
    ).toEqual({ status: "changed" });
  });

  it("maps node, binding, rule and dataset CRUD to their exact command factories", () => {
    const textNode = createNode("text-1");
    textNode.type = "text_multi";
    const controller = createEditorController({ initialDocument: createDoc([textNode]) });
    const events: DocumentChangeEvent[] = [];
    controller.subscribeDocumentChanges((event) => events.push(event));

    expect(
      controller.actions.patchNodeDeviceInfo({
        id: "text-1",
        deviceId: "device-1",
        deviceName: "Device",
      }),
    ).toEqual({ status: "changed" });
    expect(controller.actions.patchNodeText({ id: "text-1", text: "Updated" })).toEqual({
      status: "changed",
    });

    const binding = controller.actions.addNodeDataBinding({ nodeId: "text-1" });
    if (binding.status !== "changed" || !binding.output) throw new Error("Missing binding output");
    const bindingDraft = controller
      .exportDocument()
      .nodes[0]?.businessData.dataBindings.find((item) => item.id === binding.output?.bindingId);
    if (!bindingDraft) throw new Error("Missing binding");
    bindingDraft.propertyName = "Temperature";
    expect(
      controller.actions.patchNodeDataBinding({ nodeId: "text-1", binding: bindingDraft }),
    ).toEqual({ status: "changed" });
    expect(
      controller.actions.removeNodeDataBinding({
        nodeId: "text-1",
        bindingId: binding.output.bindingId,
      }),
    ).toEqual({ status: "changed" });

    const rule = controller.actions.addNodeVisualRule({ nodeId: "text-1", target: "fill" });
    if (rule.status !== "changed" || !rule.output) throw new Error("Missing rule output");
    const ruleDraft = controller
      .exportDocument()
      .nodes[0]?.runtimeStyle?.visualRules?.find((item) => item.id === rule.output?.ruleId);
    if (!ruleDraft) throw new Error("Missing rule");
    ruleDraft.propertyId = "temperature";
    expect(controller.actions.patchNodeVisualRule({ nodeId: "text-1", rule: ruleDraft })).toEqual({
      status: "changed",
    });
    expect(
      controller.actions.removeNodeVisualRule({ nodeId: "text-1", ruleId: rule.output.ruleId }),
    ).toEqual({ status: "changed" });

    const created = controller.actions.createDataConnection({
      connection: {
        name: "Plant API",
        baseUrl: "https://api.example.com",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000,
      },
    });
    if (created.status !== "changed" || !created.output) {
      throw new Error("Missing created connection output");
    }
    const connectionId = created.output.connectionId;
    expect(
      controller.actions.updateDataConnection({
        connectionId,
        connection: {
          name: "Plant API Updated",
          baseUrl: "https://api.example.com/v2",
          auth: { kind: "none" },
          headers: { "X-Client": "editor" },
          timeoutMs: 8_000,
        },
      }),
    ).toEqual({ status: "changed" });
    const duplicated = controller.actions.duplicateDataConnection({ connectionId });
    if (duplicated.status !== "changed" || !duplicated.output) {
      throw new Error("Missing duplicate connection output");
    }
    expect(
      controller.actions.saveDataDeviceEndpoint({
        connectionId,
        kind: "deviceList",
        request: { method: "GET", readOnly: true, path: "/api/devices", parameters: [] },
      }),
    ).toEqual({ status: "changed" });
    expect(
      controller.actions.saveDataDeviceEndpoint({
        connectionId,
        kind: "deviceRealtime",
        request: { method: "GET", readOnly: true, path: "/api/devices/realtime", parameters: [] },
      }),
    ).toEqual({ status: "changed" });
    expect(
      controller.actions.setNodeDeviceBinding({
        nodeId: "text-1",
        connectionId,
        deviceId: "pump-01",
      }),
    ).toEqual({ status: "changed" });
    expect(controller.actions.deleteDataConnection({ connectionId })).toMatchObject({
      status: "failed",
      domainError: { code: DataSourceCommandErrorCode.CONNECTION_IN_USE },
    });
    expect(controller.actions.clearNodeDeviceBinding({ nodeId: "text-1" })).toEqual({
      status: "changed",
    });
    expect(
      controller.actions.deleteDataConnection({ connectionId: duplicated.output.connectionId }),
    ).toEqual({ status: "changed" });

    expect(changedCommandTypes(events)).toEqual([
      "node.set-device-info",
      "node.set-text",
      "node.binding.add",
      "node.binding.update",
      "node.binding.remove",
      "node.visual-rule.add",
      "node.visual-rule.update",
      "node.visual-rule.remove",
      "data-source.connection.create",
      "data-source.connection.update",
      "data-source.connection.duplicate",
      "data-source.endpoint.save",
      "data-source.endpoint.save",
      "data-source.binding.set",
      "data-source.binding.clear",
      "data-source.connection.delete",
    ]);
  });

  it("uses explicit geometry, appearance, selection-target and layer commands", () => {
    const controller = createEditorController({ initialDocument: createGeometryDoc() });
    const events: DocumentChangeEvent[] = [];
    controller.subscribeDocumentChanges((event) => events.push(event));

    expect(controller.actions.moveNodes([{ id: "n1", patch: { x: 10 } }])).toEqual({
      status: "changed",
    });
    expect(controller.actions.transformNodes([{ id: "n1", patch: { width: 110 } }])).toEqual({
      status: "changed",
    });
    expect(
      controller.actions.patchNodesAppearance([{ id: "n1", patch: { fill: "#ff0000" } }]),
    ).toEqual({ status: "changed" });

    controller.actions.setSelectedNodeIds(["n1", "n2", "n3"]);
    expect(controller.actions.alignSelectedNodes({ kind: "left" })).toEqual({ status: "changed" });
    expect(controller.actions.distributeSelectedNodes({ kind: "vspace" })).toEqual({
      status: "changed",
    });
    expect(controller.actions.matchSelectedSizes({ kind: "width" })).toEqual({ status: "changed" });
    expect(controller.actions.setSelectedNodesVisible(false)).toEqual({ status: "changed" });
    expect(controller.actions.nudgeSelectedNodes({ dx: 1, dy: 0 })).toEqual({ status: "changed" });

    controller.actions.setSelectedNodeIds(["n1"]);
    expect(controller.actions.bringSelectedToFront()).toEqual({ status: "changed" });
    expect(controller.actions.sendSelectedBackward()).toEqual({ status: "changed" });
    expect(controller.actions.applyLayerPatches([{ id: "n1", zIndex: 20 }])).toEqual({
      status: "changed",
    });
    expect(controller.actions.applyLayerReorder("back")).toEqual({ status: "changed" });
    expect(controller.actions.applyLayerStepMove("forward")).toEqual({ status: "changed" });
    expect(controller.actions.bringSelectedForward()).toEqual({ status: "changed" });
    expect(controller.actions.sendSelectedToBack()).toEqual({ status: "changed" });

    expect(changedCommandTypes(events)).toEqual([
      "node.visual.move",
      "node.visual.transform",
      "node.visual.appearance",
      "node.geometry.align",
      "node.geometry.distribute",
      "node.geometry.match-size",
      "node.visual.set-visible",
      "node.visual.nudge",
      "node.layer.front",
      "node.layer.backward",
      "node.layer.patch",
      "node.layer.back",
      "node.layer.forward",
      "node.layer.forward",
      "node.layer.back",
    ]);
  });

  it("freezes selected targets, keeps copy outside history, and uses facade paste count/hints", () => {
    const controller = createEditorController({ initialDocument: createGeometryDoc() });
    const documentListener = vi.fn();
    controller.subscribeDocumentChanges(documentListener);

    controller.actions.setSelectedNodeIds(["n1", "n2"]);
    expect(controller.actions.alignSelectedNodes({ kind: "top" })).toEqual({ status: "changed" });
    controller.actions.setSelectedNodeIds(["n3"]);
    expect(controller.getSnapshot().document.nodes.find((node) => node.id === "n3")?.visual.y).toBe(
      200,
    );

    expect(controller.actions.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const eventsBeforePaste = documentListener.mock.calls.length;
    const pasted = controller.actions.pasteClipboard();
    if (pasted.status !== "changed" || !pasted.output) throw new Error("Missing paste output");
    expect(controller.getSnapshot().selectedNodeIds).toEqual(pasted.output.nodeIds);
    expect(documentListener).toHaveBeenCalledTimes(eventsBeforePaste + 1);

    expect(controller.actions.deleteSelectedNodes()).toEqual({
      status: "changed",
      output: {
        nodeIds: pasted.output.nodeIds,
        connectionIds: [],
        routeNodeIds: [],
      },
    });
    expect(controller.getSnapshot().selectedNodeIds).toEqual([]);
  });

  it("returns failed/no-op without events, hints or redo loss", () => {
    const controller = createEditorController({ initialDocument: createDoc([createNode("n1")]) });
    const documentListener = vi.fn();
    controller.subscribeDocumentChanges(documentListener);

    expect(controller.actions.setGridSize(32)).toEqual({ status: "changed" });
    expect(controller.actions.undo()).toEqual({ status: "changed" });
    expect(controller.getSnapshot().capabilities.canRedo).toBe(true);
    const eventCount = documentListener.mock.calls.length;

    expect(controller.actions.setGridSize(24)).toEqual({ status: "no-op" });
    expect(
      controller.actions.addNodeFromMaterial({
        materialType: "missing",
        dropWorld: { x: 0, y: 0 },
      }),
    ).toEqual({ status: "no-op" });
    expect(
      controller.actions.patchNodeDeviceInfo({ id: "", deviceId: "d", deviceName: "Device" }),
    ).toMatchObject({ status: "failed", reason: "invalid-command" });

    expect(documentListener).toHaveBeenCalledTimes(eventCount);
    expect(controller.getSnapshot().capabilities.canRedo).toBe(true);
    expect(controller.actions.redo()).toEqual({ status: "changed" });
  });

  it("imports as one undoable replace command and resets through explicit lifecycle metadata", () => {
    const controller = createEditorController({ initialDocument: createDoc() });
    const events: DocumentChangeEvent[] = [];
    const ordering: string[] = [];
    registerEditorControllerStageCancel(controller, () => ordering.push("cancel"));
    controller.subscribeDocumentChanges((event) => {
      events.push(event);
      ordering.push("event");
    });

    const imported = createDoc([createNode("imported")]);
    expect(controller.importDocument(imported)).toEqual({ status: "changed" });
    expect(ordering.slice(0, 2)).toEqual(["cancel", "event"]);
    expect(events.at(-1)).toMatchObject({
      kind: "command",
      operation: "execute",
      commandType: "document.replace",
    });
    expect(controller.actions.undo()).toEqual({ status: "changed" });
    expect(controller.getSnapshot().document.nodes).toHaveLength(0);
    expect(controller.actions.redo()).toEqual({ status: "changed" });
    expect(controller.getSnapshot().document.nodes).toHaveLength(1);
    expect(controller.importDocument(imported)).toEqual({ status: "no-op" });

    const reset = createDoc([createNode("host-reset")]);
    expect(
      controller.resetDocument(reset, { lifecycleType: "reset", reason: "host-project-change" }),
    ).toEqual({ status: "applied", documentChanged: true });
    expect(events.at(-1)).toMatchObject({
      kind: "lifecycle",
      lifecycleType: "reset",
      reason: "host-project-change",
    });
    expect(ordering.slice(-2)).toEqual(["cancel", "event"]);
    expect(controller.getSnapshot().capabilities).toMatchObject({ canUndo: false, canRedo: false });
  });

  it("keeps one replaceable Stage cancel slot with idempotent clear and context ordering", () => {
    const controller = createEditorController({ initialDocument: createDoc([createNode("n1")]) });
    const first = vi.fn();
    const second = vi.fn();

    expect(() => cancelEditorControllerStagePreview(controller)).not.toThrow();
    const clearFirst = registerEditorControllerStageCancel(controller, first);
    cancelEditorControllerStagePreview(controller);
    expect(first).toHaveBeenCalledTimes(1);

    const clearSecond = registerEditorControllerStageCancel(controller, second);
    clearFirst();
    clearFirst();
    cancelEditorControllerStagePreview(controller);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    controller.actions.setSelectedNodeIds(["n1"]);
    controller.actions.copySelectedNodes();
    controller.actions.pasteClipboard();
    controller.actions.setActiveTool(EditorTool.DRAW_PIPE);
    controller.setMode(EditorMode.PREVIEW);
    controller.importDocument(createDoc());
    controller.actions.undo();
    controller.actions.redo();
    controller.resetDocument(createDoc(), { lifecycleType: "reset", reason: "host" });
    expect(second).toHaveBeenCalledTimes(9);

    clearSecond();
    clearSecond();
    cancelEditorControllerStagePreview(controller);
    expect(second).toHaveBeenCalledTimes(9);
  });
});
