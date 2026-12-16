import { describe, expect, it } from "vitest";

import { CommandManager } from "../../commands/commandManager";
import { issueDocumentCommand } from "../../commands/commandIssuer";
import { EditorSchemaVersion, type EditorDocument, type NodeInstance } from "../../types/schema";
import { copySelectedNodes } from "../clipboard";
import { setSelectedNodeIds } from "../selection";
import {
  selectCanPaste,
  selectCanRedo,
  selectCanUndo,
  selectHeadlessCapabilities,
} from "../selectors";
import { createHeadlessSessionState, getHeadlessSessionSnapshot } from "../state";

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

function buildDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1920, height: 1080 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [buildNode("n-1"), buildNode("n-2")],
    dataSources: { connections: {}, bindings: {} },
  };
}

function assertMalformedLegacyObjectsAreRejected(): void {
  const malformedState = {
    history: { past: [{}], future: [] },
    clipboard: { nodes: null },
    selectedNodeIds: "oops",
  };

  // @ts-expect-error selectors require a readonly session projection plus manager capabilities
  selectHeadlessCapabilities(malformedState, { canUndo: false, canRedo: false });
  // @ts-expect-error canUndo no longer infers capabilities from an unknown history object
  selectCanUndo(malformedState);
}
void assertMalformedLegacyObjectsAreRejected;

describe("headless capability selectors", () => {
  it("combines readonly session values with CommandManager capabilities", () => {
    const document = buildDocument();
    const manager = new CommandManager(document);
    const session = createHeadlessSessionState();

    expect(selectCanUndo(manager.getSnapshot())).toBe(false);
    expect(selectCanRedo(manager.getSnapshot())).toBe(false);
    expect(selectCanPaste(getHeadlessSessionSnapshot(session))).toBe(false);
    expect(
      selectHeadlessCapabilities(getHeadlessSessionSnapshot(session), manager.getSnapshot()),
    ).toEqual({
      canUndo: false,
      canRedo: false,
      canPaste: false,
      hasSelection: false,
      hasMultiSelection: false,
      selectedCount: 0,
    });
  });

  it("reflects document history and session clipboard/selection without history inference", () => {
    const document = buildDocument();
    const manager = new CommandManager(document);
    const session = createHeadlessSessionState();
    const moveCommand = issueDocumentCommand(
      { type: "test.node.move" },
      { x: 24 },
      (draft, intent) => {
        const node = draft.nodes[0];
        if (node) node.visual.x = intent.x;
        return {};
      },
    );

    expect(manager.execute(moveCommand)).toMatchObject({ status: "changed" });
    expect(setSelectedNodeIds(session, manager.getSnapshot().document, ["n-1", "n-2"])).toBe(true);
    expect(copySelectedNodes(session, manager.getSnapshot().document)).toEqual({
      status: "copied",
      changed: true,
    });

    expect(
      selectHeadlessCapabilities(getHeadlessSessionSnapshot(session), manager.getSnapshot()),
    ).toEqual({
      canUndo: true,
      canRedo: false,
      canPaste: true,
      hasSelection: true,
      hasMultiSelection: true,
      selectedCount: 2,
    });
  });
});
