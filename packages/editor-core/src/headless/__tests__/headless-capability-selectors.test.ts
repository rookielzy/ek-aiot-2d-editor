import { describe, expect, it } from "vitest";

import { CommandManager } from "../../commands/commandManager";
import { issueDocumentCommand } from "../../commands/commandIssuer";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import { applyHeadlessDocument, exportHeadlessDocument } from "../document";
import { clearHistory, redoHistory, undoHistory } from "../history";
import { patchNodesVisual } from "../nodesVisual";
import {
  selectCanPaste,
  selectCanRedo,
  selectCanUndo,
  selectHeadlessCapabilities,
} from "../selectors";
import { createHeadlessState } from "../state";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: `node-${id}`,
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0ea5e9",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function expectHistoryCapabilityParity(
  manager: CommandManager,
  state: ReturnType<typeof createHeadlessState>,
  expected: { readonly canUndo: boolean; readonly canRedo: boolean },
): void {
  expect({
    canUndo: manager.getSnapshot().canUndo,
    canRedo: manager.getSnapshot().canRedo,
  }).toEqual(expected);
  expect({
    canUndo: selectCanUndo(state),
    canRedo: selectCanRedo(state),
  }).toEqual(expected);
}

describe("headless capability selectors", () => {
  it("默认 state 下能力判定为不可 undo/redo/paste", () => {
    const state = createHeadlessState();

    expect(selectCanUndo(state)).toBe(false);
    expect(selectCanRedo(state)).toBe(false);
    expect(selectCanPaste(state)).toBe(false);
    expect(selectHeadlessCapabilities(state)).toEqual({
      canUndo: false,
      canRedo: false,
      canPaste: false,
      hasSelection: false,
      hasMultiSelection: false,
      selectedCount: 0,
    });
  });

  it("状态变化后 capability selectors 可立即反映，pasteCount 不影响 canPaste", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("n-1"), buildNode("n-2")],
      },
    });

    state.history.past.push({
      schemaVersion: 1,
      canvas: state.canvas,
      nodes: state.nodes,
    });
    state.history.future.push({
      schemaVersion: 1,
      canvas: state.canvas,
      nodes: state.nodes,
    });
    state.clipboard.nodes = [buildNode("clip-1")];
    state.clipboard.pasteCount = 3;
    state.selectedNodeIds = ["n-1", "n-2"];

    expect(selectCanUndo(state)).toBe(true);
    expect(selectCanRedo(state)).toBe(true);
    expect(selectCanPaste(state)).toBe(true);
    expect(selectHeadlessCapabilities(state)).toEqual({
      canUndo: true,
      canRedo: true,
      canPaste: true,
      hasSelection: true,
      hasMultiSelection: true,
      selectedCount: 2,
    });
  });

  it("异常结构可安全回退到默认判定", () => {
    const malformedState = {
      history: { past: "not-array", future: { length: 1 } },
      clipboard: { nodes: null },
      selectedNodeIds: "oops",
    };

    expect(selectCanUndo(malformedState)).toBe(false);
    expect(selectCanRedo(malformedState)).toBe(false);
    expect(selectCanPaste(malformedState)).toBe(false);
    expect(selectHeadlessCapabilities(malformedState)).toEqual({
      canUndo: false,
      canRedo: false,
      canPaste: false,
      hasSelection: false,
      hasMultiSelection: false,
      selectedCount: 0,
    });
  });

  it("CommandManager 与 legacy history 在迁移基线序列中保持 undo/redo capability 一致", () => {
    const legacyState = createHeadlessState({
      initialState: { nodes: [buildNode("node-1")] },
    });
    const initialDocument = exportHeadlessDocument(legacyState);
    const manager = new CommandManager(initialDocument);
    const moveCommand = (x: number) =>
      issueDocumentCommand({ type: "test.node.move" }, { x }, (draft, intent) => {
        const node = draft.nodes[0];
        if (node) node.visual.x = intent.x;
        return {};
      });

    expectHistoryCapabilityParity(manager, legacyState, { canUndo: false, canRedo: false });

    expect(manager.execute(moveCommand(24))).toMatchObject({ status: "changed" });
    patchNodesVisual(legacyState, [{ id: "node-1", patch: { x: 24 } }]);
    expectHistoryCapabilityParity(manager, legacyState, { canUndo: true, canRedo: false });

    expect(manager.undo()).toEqual({ status: "changed" });
    undoHistory(legacyState);
    expectHistoryCapabilityParity(manager, legacyState, { canUndo: false, canRedo: true });

    expect(manager.redo()).toEqual({ status: "changed" });
    redoHistory(legacyState);
    expectHistoryCapabilityParity(manager, legacyState, { canUndo: true, canRedo: false });

    expect(
      manager.resetDocument(exportHeadlessDocument(legacyState), {
        lifecycleType: "reset",
        reason: "equal-capability-baseline",
      }),
    ).toEqual({ status: "applied", documentChanged: false });
    clearHistory(legacyState);
    expectHistoryCapabilityParity(manager, legacyState, { canUndo: false, canRedo: false });

    expect(manager.execute(moveCommand(48))).toMatchObject({ status: "changed" });
    patchNodesVisual(legacyState, [{ id: "node-1", patch: { x: 48 } }]);
    expectHistoryCapabilityParity(manager, legacyState, { canUndo: true, canRedo: false });

    const changedResetDocument: EditorDocument = structuredClone(initialDocument);
    expect(
      manager.resetDocument(changedResetDocument, {
        lifecycleType: "replace",
        reason: "changed-capability-baseline",
      }),
    ).toEqual({ status: "applied", documentChanged: true });
    applyHeadlessDocument(legacyState, changedResetDocument);
    clearHistory(legacyState);
    expectHistoryCapabilityParity(manager, legacyState, { canUndo: false, canRedo: false });
  });
});
