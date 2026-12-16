import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  type EditorDocument,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { describe, expect, it, vi } from "vitest";

import {
  cancelEditorControllerControlDraft,
  createEditorController,
  getEditorControllerControlDraftCoordinator,
  registerEditorControllerStageCancel,
} from "../controller/editorController";

function createNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#112233",
      stroke: "#445566",
      strokeWidth: 2,
    },
    runtimeStyle: {
      visualRules: [
        {
          id: "rule-a",
          propertyId: "alarm",
          target: "fill",
          mode: "boolean",
          cases: [
            { when: true, value: "#ff0000" },
            { when: false, value: "#00ff00" },
          ],
        },
      ],
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [
        {
          id: "binding-a",
          propertyId: "temperature",
          propertyName: "Temperature",
          relativeVisual: {
            x: 0,
            y: -20,
            fontSize: 13,
            fill: "#0f172a",
            fontFamily: "Arial",
            align: "left",
            visible: true,
          },
          format: { unit: "C", precision: 1 },
        },
      ],
    },
  };
}

function createDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [createNode("node-a"), createNode("node-b")],
    dataSources: createEmptyDataSources(),
  };
}

describe("editor controller control draft stage projection", () => {
  it("previews only the affected branch without changing canonical state or events", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const coordinator = getEditorControllerControlDraftCoordinator(controller);
    const documentEvents = vi.fn();
    controller.subscribeDocumentChanges(documentEvents);

    const baseline = controller.getSnapshot();
    const token = coordinator.begin({
      targetKey: "node:node-a",
      fieldKey: "appearance.fill",
      restore: vi.fn(),
    });

    expect(
      coordinator.preview(token, {
        kind: "node-appearance",
        nodeId: "node-a",
        patch: { fill: "#abcdef" },
      }),
    ).toBe(true);

    const preview = controller.getSnapshot();
    expect(preview.documentRevision).toBe(baseline.documentRevision);
    expect(preview.stageProjectionRevision).toBe(baseline.stageProjectionRevision + 1);
    expect(preview.document).toBe(baseline.document);
    expect(preview.selectedNodes).toBe(baseline.selectedNodes);
    expect(preview.singleSelectedNode).toBe(baseline.singleSelectedNode);
    expect(preview.stageProjection.canvas).toBe(baseline.stageProjection.canvas);
    expect(preview.stageProjection.nodes).not.toBe(baseline.stageProjection.nodes);
    expect(preview.stageProjection.nodes[0]?.visual.fill).toBe("#abcdef");
    expect(preview.stageProjection.nodes[1]).toBe(baseline.stageProjection.nodes[1]);
    expect(controller.exportDocument().nodes[0]?.visual.fill).toBe("#112233");
    expect(Object.isFrozen(preview.stageProjection.nodes)).toBe(true);
    expect(Object.isFrozen(preview.stageProjection.nodes[0]?.visual)).toBe(true);
    expect(documentEvents).not.toHaveBeenCalled();
  });

  it("closes the token before commit and publishes a changed command only once", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const coordinator = getEditorControllerControlDraftCoordinator(controller);
    const documentEvents = vi.fn();
    const snapshotListener = vi.fn();
    controller.subscribeDocumentChanges(documentEvents);
    controller.subscribe(snapshotListener);
    const token = coordinator.begin({
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      restore: vi.fn(),
    });
    coordinator.preview(token, { kind: "canvas-background", color: "#abcdef" });
    snapshotListener.mockClear();

    const result = coordinator.commit(token, () => {
      expect(coordinator.isActive(token)).toBe(false);
      return controller.actions.setCanvasBackgroundColor("#abcdef");
    });

    expect(result?.status).toBe("changed");
    expect(snapshotListener).toHaveBeenCalledTimes(1);
    expect(documentEvents).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().stageProjection.canvas).toBe(
      controller.getSnapshot().document.canvas,
    );
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#abcdef");
    expect(coordinator.commit(token, vi.fn())).toBeUndefined();
  });

  it("restores failed/no-op commits, superseded sessions, and rejected targets", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const coordinator = getEditorControllerControlDraftCoordinator(controller);
    const restoreA = vi.fn();
    const restoreB = vi.fn();
    const tokenA = coordinator.begin({
      targetKey: "canvas",
      fieldKey: "grid.color",
      restore: restoreA,
    });
    coordinator.preview(tokenA, { kind: "canvas-grid-color", color: "#abcdef" });

    const tokenB = coordinator.begin({
      targetKey: "node:node-a",
      fieldKey: "binding:missing:fill",
      restore: restoreB,
    });
    expect(restoreA).toHaveBeenCalledTimes(1);
    expect(coordinator.isActive(tokenA)).toBe(false);
    expect(
      coordinator.preview(tokenB, {
        kind: "data-binding-relative-visual",
        nodeId: "node-a",
        bindingId: "missing",
        patch: { fill: "#abcdef" },
      }),
    ).toBe(false);
    expect(restoreB).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().stageProjection.nodes).toBe(
      controller.getSnapshot().document.nodes,
    );

    const noOpRestore = vi.fn();
    const noOpToken = coordinator.begin({
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      restore: noOpRestore,
    });
    coordinator.preview(noOpToken, { kind: "canvas-background", color: "#ffffff" });
    const noOp = coordinator.commit(noOpToken, () =>
      controller.actions.setCanvasBackgroundColor("#ffffff"),
    );
    expect(noOp?.status).toBe("no-op");
    expect(noOpRestore).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().stageProjection.canvas).toBe(
      controller.getSnapshot().document.canvas,
    );
  });

  it("supports nested binding/rule projections and context cancellation", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const coordinator = getEditorControllerControlDraftCoordinator(controller);
    const restore = vi.fn();
    const bindingToken = coordinator.begin({
      targetKey: "node:node-a",
      fieldKey: "binding:binding-a:fill",
      restore,
    });
    coordinator.preview(bindingToken, {
      kind: "data-binding-relative-visual",
      nodeId: "node-a",
      bindingId: "binding-a",
      patch: { fill: "#abcdef" },
    });
    expect(
      controller.getSnapshot().stageProjection.nodes[0]?.businessData.dataBindings[0]
        ?.relativeVisual.fill,
    ).toBe("#abcdef");

    const ruleToken = coordinator.begin({
      targetKey: "node:node-a",
      fieldKey: "rule:rule-a:case:0",
      restore,
    });
    coordinator.preview(ruleToken, {
      kind: "runtime-visual-rule-case-color",
      nodeId: "node-a",
      ruleId: "rule-a",
      caseIndex: 0,
      color: "#123456",
    });
    expect(
      controller.getSnapshot().stageProjection.nodes[0]?.runtimeStyle?.visualRules?.[0]?.cases[0]
        ?.value,
    ).toBe("#123456");

    controller.actions.setSelectedNodeIds(["node-b"]);
    expect(coordinator.isActive(ruleToken)).toBe(false);
    expect(controller.getSnapshot().stageProjection.nodes).toBe(
      controller.getSnapshot().document.nodes,
    );

    const finalToken = coordinator.begin({
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      restore,
    });
    coordinator.preview(finalToken, { kind: "canvas-background", color: "#abcdef" });
    expect(cancelEditorControllerControlDraft(controller)).toBe(true);
    expect(cancelEditorControllerControlDraft(controller)).toBe(false);
  });

  it("rejects unknown descriptors without exposing a raw projection mutator", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const coordinator = getEditorControllerControlDraftCoordinator(controller);
    const restore = vi.fn();
    const token = coordinator.begin({
      targetKey: "node:node-a",
      fieldKey: "unknown",
      restore,
    });

    expect(
      coordinator.preview(token, {
        kind: "raw-node-mutator",
        nodeId: "node-a",
        patch: { fill: "#abcdef" },
      } as never),
    ).toBe(false);
    expect(restore).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().stageProjection.nodes).toBe(
      controller.getSnapshot().document.nodes,
    );
    expect(controller.exportDocument().nodes[0]?.visual.fill).toBe("#112233");
  });

  it("coordinates Stage cancellation and only cancels control drafts for real context changes", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const coordinator = getEditorControllerControlDraftCoordinator(controller);
    const cancelStage = vi.fn();
    const unregister = registerEditorControllerStageCancel(controller, cancelStage);
    const restore = vi.fn();
    const token = coordinator.begin({
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      restore,
    });
    coordinator.preview(token, { kind: "canvas-background", color: "#abcdef" });

    expect(cancelStage).toHaveBeenCalledTimes(1);
    expect(controller.setMode(EditorMode.EDIT)).toBe(false);
    expect(controller.actions.setSelectedNodeIds([])).toBe(false);
    expect(controller.setMaterials([])).toBe(false);
    expect(coordinator.isActive(token)).toBe(true);

    expect(controller.setMode(EditorMode.PREVIEW)).toBe(true);
    expect(coordinator.isActive(token)).toBe(false);
    expect(restore).toHaveBeenCalledTimes(1);
    expect(cancelStage).toHaveBeenCalledTimes(2);

    const resetToken = coordinator.begin({
      targetKey: "canvas",
      fieldKey: "grid.color",
      restore,
    });
    coordinator.preview(resetToken, { kind: "canvas-grid-color", color: "#123456" });
    controller.resetDocument(createDocument(), {
      lifecycleType: "reset",
      reason: "host-project-change",
    });
    expect(coordinator.isActive(resetToken)).toBe(false);
    expect(coordinator.commit(resetToken, vi.fn())).toBeUndefined();

    unregister();
  });
});
