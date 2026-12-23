import {
  EditorMode,
  EditorSchemaVersion,
  createAddNodeFromMaterialCommand,
  createEmptyDataSources,
  createSetGridSizeCommand,
  type DocumentCommand,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { describe, expect, it, vi } from "vitest";

import { createEditorController } from "../controller/editorController";

function createDoc(): EditorDocument {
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
    nodes: [],
    dataSources: createEmptyDataSources(),
  };
}

const material: MaterialItem = {
  type: "rect",
  name: "Rectangle",
  category: "basic_shape",
  thumbnail: "",
  defaultVisual: { renderType: "rect", width: 120, height: 80 },
};

describe("editor controller notification ordering", () => {
  it("changed command 组合 document/capabilities/selection 后只发布一个 coherent snapshot", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "node-a" as ReturnType<typeof crypto.randomUUID>,
    );
    const controller = createEditorController({ initialDocument: createDoc() });
    const snapshots: ReturnType<typeof controller.getSnapshot>[] = [];
    controller.subscribe(() => snapshots.push(controller.getSnapshot()));

    const result = controller.actions.execute(
      createAddNodeFromMaterialCommand({ material, dropWorld: { x: 100, y: 80 } }),
    );

    expect(result).toMatchObject({
      status: "changed",
      output: { nodeId: "node-a" },
      selectionHint: { kind: "replace", nodeIds: ["node-a"] },
    });
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      revision: 1,
      documentRevision: 1,
      selectedNodeIds: ["node-a"],
      capabilities: { canUndo: true, selectedCount: 1 },
    });
    expect(snapshots[0]?.document.nodes).toHaveLength(1);
  });

  it("先完成 combined cache，再依次转发 document 与 snapshot listeners", () => {
    const controller = createEditorController({ initialDocument: createDoc() });
    const order: string[] = [];
    let eventSnapshot: ReturnType<typeof controller.getSnapshot> | null = null;

    controller.subscribeDocumentChanges((event) => {
      eventSnapshot = controller.getSnapshot();
      expect(eventSnapshot.document).toBe(event.document);
      expect(eventSnapshot.documentRevision).toBe(event.revision);
      order.push(`document:${event.revision}`);
    });
    controller.subscribe(() => {
      order.push(`snapshot:${controller.getSnapshot().revision}`);
    });

    expect(controller.actions.execute(createSetGridSizeCommand(30))).toEqual({
      status: "changed",
    });
    expect(order).toEqual(["document:1", "snapshot:1"]);
    expect(eventSnapshot).toBe(controller.getSnapshot());
  });

  it("failed/no-op 与 same-value view/session mutation 都不发送事件或失效 snapshot", () => {
    const controller = createEditorController({ initialDocument: createDoc() });
    const snapshotListener = vi.fn();
    const documentListener = vi.fn();
    controller.subscribe(snapshotListener);
    controller.subscribeDocumentChanges(documentListener);
    const before = controller.getSnapshot();

    expect(controller.actions.execute(createSetGridSizeCommand(24))).toEqual({ status: "no-op" });
    expect(
      controller.actions.execute({ type: "forged" } as unknown as DocumentCommand),
    ).toMatchObject({ status: "failed", reason: "invalid-command" });
    expect(controller.actions.clearSelection()).toBe(false);
    expect(controller.setMode(EditorMode.EDIT)).toBe(false);
    expect(controller.setBindingValues({})).toBe(false);

    expect(controller.getSnapshot()).toBe(before);
    expect(snapshotListener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it("listener snapshot 支持 self-remove/throw，且 document listener 中 facade reentry 失败", () => {
    const listenerErrors: unknown[] = [];
    const controller = createEditorController({ initialDocument: createDoc() });
    const calls: string[] = [];
    let nestedResult: unknown;

    const unsubscribeSelf = controller.subscribeDocumentChanges(() => {
      calls.push("document:self");
      unsubscribeSelf();
      nestedResult = controller.actions.execute(createSetGridSizeCommand(80));
    });
    controller.subscribeDocumentChanges(() => {
      calls.push("document:throw");
      throw new Error("document listener failed");
    });
    controller.subscribeDocumentChanges(() => calls.push("document:after"));

    const unsubscribeView = controller.subscribe(() => {
      calls.push("snapshot:self");
      unsubscribeView();
    });
    controller.subscribe(() => {
      calls.push("snapshot:throw");
      listenerErrors.push(new Error("snapshot listener failed"));
      throw listenerErrors[0];
    });
    controller.subscribe(() => calls.push("snapshot:after"));

    expect(controller.actions.execute(createSetGridSizeCommand(30))).toEqual({
      status: "changed",
    });
    expect(nestedResult).toMatchObject({ status: "failed", reason: "reentrant" });
    expect(calls).toEqual([
      "document:self",
      "document:throw",
      "document:after",
      "snapshot:self",
      "snapshot:throw",
      "snapshot:after",
    ]);
    expect(controller.getSnapshot()).toMatchObject({
      revision: 1,
      documentRevision: 1,
      document: { canvas: { grid: { size: 30 } } },
    });

    calls.length = 0;
    expect(controller.actions.execute(createSetGridSizeCommand(31))).toEqual({
      status: "changed",
    });
    expect(calls).toEqual(["document:throw", "document:after", "snapshot:throw", "snapshot:after"]);
    expect(controller.getSnapshot()).toMatchObject({ revision: 2, documentRevision: 2 });
  });

  it("selection/copy/mode/binding 只发布 view transition，不发送 document event", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "node-a" as ReturnType<typeof crypto.randomUUID>,
    );
    const controller = createEditorController({ initialDocument: createDoc() });
    expect(
      controller.actions.execute(
        createAddNodeFromMaterialCommand({ material, dropWorld: { x: 100, y: 80 } }),
      ).status,
    ).toBe("changed");

    const snapshotListener = vi.fn();
    const documentListener = vi.fn();
    controller.subscribe(snapshotListener);
    controller.subscribeDocumentChanges(documentListener);

    expect(controller.actions.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    expect(controller.actions.clearSelection()).toBe(true);
    expect(controller.actions.setSelectedNodeIds(["node-a", "missing"])).toBe(true);
    expect(controller.setMode(EditorMode.PREVIEW)).toBe(true);
    expect(controller.setBindingValues({ temperature: 12 })).toBe(true);
    expect(controller.setMaterials([material])).toBe(true);
    expect(
      controller.setMaterials([{ ...material, defaultVisual: { ...material.defaultVisual } }]),
    ).toBe(false);

    expect(controller.getSnapshot()).toMatchObject({ revision: 7, documentRevision: 1 });
    expect(snapshotListener).toHaveBeenCalledTimes(6);
    expect(documentListener).not.toHaveBeenCalled();
  });
});

it("updates parts from a package even when the host uses the same cover", () => {
  const controller = createEditorController({ initialDocument: createDoc() });
  const fan: MaterialItem = {
    ...material,
    type: "fan",
    defaultVisual: { ...material.defaultVisual, renderType: "image", src: "fan.png" },
  };
  controller.setMaterials([fan]);
  expect(
    controller.setMaterials([
      { ...fan, impeller: { partId: "rotor", version: "1", radius: 30, pivotX: 40, pivotY: 50 } },
    ]),
  ).toBe(true);
  expect(controller.getSnapshot().materials[0]?.impeller?.pivotX).toBe(40);
});
