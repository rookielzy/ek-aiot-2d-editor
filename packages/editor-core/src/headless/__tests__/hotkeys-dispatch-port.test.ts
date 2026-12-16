import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { EditorSchemaVersion, type EditorDocument, type NodeInstance } from "../../types/schema";
import { createHeadlessEditor } from "../editor";
import type {
  HeadlessHotkeyAction,
  HeadlessHotkeyCapabilities,
  HeadlessHotkeyEvent,
} from "../hotkeys";
import { dispatchHeadlessHotkey } from "../hotkeys";

function event(overrides: Partial<HeadlessHotkeyEvent>): HeadlessHotkeyEvent {
  return {
    key: "",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    cancelable: true,
    target: null,
    preventDefault: vi.fn(),
    ...overrides,
  };
}

function capabilities(
  overrides: Partial<HeadlessHotkeyCapabilities> = {},
): HeadlessHotkeyCapabilities {
  return {
    canUndo: false,
    canRedo: false,
    canPaste: false,
    selectedCount: 0,
    ...overrides,
  };
}

function node(id: string, x = 0): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x,
      y: 0,
      width: 100,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function documentWith(nodes: NodeInstance[]): EditorDocument {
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
    dataSources: { connections: {}, bindings: {} },
  };
}

describe("headless hotkey dispatch port", () => {
  it("keeps generic hotkey infrastructure independent from state, commands, and facade", () => {
    const source = readFileSync(resolve(process.cwd(), "src/headless/hotkeys.ts"), "utf8");

    expect(source).not.toMatch(/from "\.\/(editor|state|history|clipboard|nodesVisual|selectors)"/);
    expect(source).not.toContain("/commands/");
  });

  it("每个 event 实时读取 capabilities，且 port 返回值不改变 submitted 语义", () => {
    let current = capabilities({ selectedCount: 1 });
    const getCapabilities = vi.fn(() => current);
    const dispatch = vi.fn(() => ({ status: "failed" }));
    const firstEvent = event({ key: "Delete" });

    expect(dispatchHeadlessHotkey(firstEvent, { getCapabilities, dispatch })).toEqual({
      matched: true,
      preventDefault: true,
      action: { kind: "delete-selected" },
      submitted: true,
    });
    expect(firstEvent.preventDefault).toHaveBeenCalledOnce();
    expect(dispatch).toHaveBeenCalledOnce();

    current = capabilities({ selectedCount: 0 });
    expect(dispatchHeadlessHotkey(event({ key: "Delete" }), { getCapabilities, dispatch })).toEqual(
      {
        matched: false,
        preventDefault: false,
        action: null,
        submitted: false,
      },
    );
    expect(getCapabilities).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledOnce();
  });

  it("non-cancelable 命中仍提交，未选中 arrow 只匹配而不提交", () => {
    const dispatch = vi.fn();
    const nonCancelable = event({ key: "Delete", cancelable: false });
    expect(
      dispatchHeadlessHotkey(nonCancelable, {
        getCapabilities: () => capabilities({ selectedCount: 1 }),
        dispatch,
      }),
    ).toEqual({
      matched: true,
      preventDefault: false,
      action: { kind: "delete-selected" },
      submitted: true,
    });
    expect(nonCancelable.preventDefault).not.toHaveBeenCalled();

    const arrow = event({ key: "ArrowLeft" });
    expect(
      dispatchHeadlessHotkey(arrow, {
        getCapabilities: () => capabilities(),
        dispatch,
      }),
    ).toEqual({ matched: true, preventDefault: true, action: null, submitted: false });
    expect(arrow.preventDefault).toHaveBeenCalledOnce();
    expect(dispatch).toHaveBeenCalledOnce();
  });

  it("动态 enabled/editable/text-selection guards 阻断 port，但仍逐 event 读取 capability", () => {
    const getCapabilities = vi.fn(() => capabilities({ selectedCount: 1 }));
    const dispatch = vi.fn();

    dispatchHeadlessHotkey(event({ key: "Delete" }), {
      enabled: () => false,
      getCapabilities,
      dispatch,
    });
    dispatchHeadlessHotkey(event({ key: "Delete", target: document.createElement("input") }), {
      getCapabilities,
      dispatch,
    });
    dispatchHeadlessHotkey(event({ key: "c", ctrlKey: true }), {
      hasTextSelection: () => true,
      getCapabilities,
      dispatch,
    });

    expect(getCapabilities).toHaveBeenCalledTimes(3);
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe("HeadlessEditor hotkey action dispatcher", () => {
  function submit(editor: ReturnType<typeof createHeadlessEditor>, action: HeadlessHotkeyAction) {
    return editor.dispatchHotkeyAction(action);
  }

  it("routes copy/paste and undo/redo through session and Manager navigation", () => {
    const editor = createHeadlessEditor({
      initialDocument: documentWith([node("a"), node("b", 20)]),
      initialSession: { selectedNodeIds: ["a"] },
    });

    submit(editor, { kind: "copy-selected" });
    expect(editor.getSnapshot().session.clipboard.nodes.map((item) => item.id)).toEqual(["a"]);
    submit(editor, { kind: "paste-clipboard" });
    expect(editor.getSnapshot().document.nodes).toHaveLength(3);
    expect(editor.getSnapshot().session.selectedNodeIds).toHaveLength(1);

    submit(editor, { kind: "undo" });
    expect(editor.getSnapshot().document.nodes).toHaveLength(2);
    submit(editor, { kind: "redo" });
    expect(editor.getSnapshot().document.nodes).toHaveLength(3);
  });

  it("routes delete/nudge/visibility through real command factories with captured targets", () => {
    const deleteEditor = createHeadlessEditor({
      initialDocument: documentWith([node("a"), node("b")]),
      initialSession: { selectedNodeIds: ["a"] },
    });
    submit(deleteEditor, { kind: "delete-selected" });
    expect(deleteEditor.getSnapshot().document.nodes.map((item) => item.id)).toEqual(["b"]);

    const visualEditor = createHeadlessEditor({
      initialDocument: documentWith([node("a"), node("b", 10)]),
      initialSession: { selectedNodeIds: ["a", "b"] },
    });
    submit(visualEditor, { kind: "nudge", dx: 2, dy: -1 });
    expect(visualEditor.getSnapshot().document.nodes.map((item) => item.visual.x)).toEqual([2, 12]);
    submit(visualEditor, { kind: "set-selected-visible", visible: false });
    expect(visualEditor.getSnapshot().document.nodes.map((item) => item.visual.visible)).toEqual([
      false,
      false,
    ]);
  });

  it("generic port reports submitted even when facade action resolves to a no-op", () => {
    const editor = createHeadlessEditor({ initialDocument: documentWith([]) });
    const result = dispatchHeadlessHotkey(event({ key: "v", ctrlKey: true }), {
      getCapabilities: () => capabilities({ canPaste: true }),
      dispatch: editor.dispatchHotkeyAction,
    });

    expect(result).toMatchObject({ matched: true, submitted: true });
    expect(editor.getSnapshot().document.nodes).toHaveLength(0);
  });
});
