import { describe, expect, it, vi } from "vitest";
import type Konva from "konva";

import type { NodeInstance } from "../../types/schema";

const { FakeText } = vi.hoisted(() => {
  class FakeText {
    private currentText: string;
    private currentVisible = true;

    constructor(text: string) {
      this.currentText = text;
    }

    visible(next?: boolean): boolean {
      if (typeof next === "boolean") this.currentVisible = next;
      return this.currentVisible;
    }

    text(next?: string): string {
      if (typeof next === "string") this.currentText = next;
      return this.currentText;
    }

    getClientRect(): { x: number; y: number; width: number; height: number } {
      return { x: 20, y: 30, width: 120, height: 40 };
    }

    getAbsoluteScale(): { x: number; y: number } {
      return { x: 1, y: 1 };
    }

    fontSize(): number {
      return 16;
    }

    fontFamily(): string {
      return "Arial";
    }

    lineHeight(): number {
      return 1.2;
    }

    align(): string {
      return "left";
    }
  }

  return { FakeText };
});

vi.mock("konva", () => ({
  default: {
    Text: FakeText,
  },
}));

import { createTextEditOverlay } from "../textEditOverlay";
import type { NodeRenderRef } from "../types";
import { createNodeTree } from "../createStage/nodeTree";

function createTextNode(
  id: string,
  type: "text_single" | "text_multi",
  text: string,
): NodeInstance {
  return {
    id,
    type,
    name: text,
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#111111",
      stroke: "transparent",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createHarness(params?: {
  type?: "text_single" | "text_multi";
  includeNodeTextPatchCallback?: boolean;
  onNodeTextPatch?: (payload: { id: string; text: string }) => void;
}) {
  const node = createTextNode("text-1", params?.type ?? "text_single", "Initial");
  const textNode = new FakeText("Initial");
  let zIndex = 0;
  const render = {
    primaryShape: textNode,
    group: {
      destroy: vi.fn(),
      zIndex: (next?: number) => {
        if (typeof next === "number") zIndex = next;
        return zIndex;
      },
    },
  } as unknown as NodeRenderRef;
  const requestWorldDraw = vi.fn();
  const requestUiDraw = vi.fn();
  const updateCursor = vi.fn();
  const onNodeTextPatch = vi.fn(params?.onNodeTextPatch);
  const content = document.createElement("div");
  vi.spyOn(content, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    right: 800,
    bottom: 600,
    left: 0,
    width: 800,
    height: 600,
    toJSON: () => ({}),
  });

  const overlay = createTextEditOverlay({
    content,
    minTextBoxSize: 8,
    defaultTextFill: "#111111",
    getNodeRender: (nodeId) => (nodeId === node.id ? render : undefined),
    getNodeModel: (nodeId) => (nodeId === node.id ? node : undefined),
    getTextContent: (model) => model.name,
    getUiTheme: () => ({
      accent: "#2563eb",
      accentSoftFill: "#dbeafe",
      borderMuted: "#d1d5db",
      overlaySurface: "#ffffff",
      overlayText: "#111827",
      placeholderFill: "#f3f4f6",
      warning: "#dc2626",
      worldBoundsStroke: "#9ca3af",
    }),
    ...(params?.includeNodeTextPatchCallback === false ? {} : { onNodeTextPatch }),
    updateCursor,
    requestWorldDraw,
    requestUiDraw,
  });

  return {
    node,
    render,
    textNode,
    overlay,
    onNodeTextPatch,
    requestWorldDraw,
    requestUiDraw,
    updateCursor,
  };
}

function getTextarea(): HTMLTextAreaElement {
  const textarea = document.querySelector("textarea");
  if (!(textarea instanceof HTMLTextAreaElement)) throw new Error("textarea not mounted");
  return textarea;
}

function createNodeTreeHarness(harness: ReturnType<typeof createHarness>) {
  const nodeIdToRender = new Map([[harness.node.id, harness.render]]);
  const nodeIdToNode = new Map([[harness.node.id, harness.node]]);
  const nodeTree = createNodeTree({
    nodesGroup: { add: vi.fn(), destroyChildren: vi.fn() } as unknown as Konva.Group,
    nodeRenderer: { createNodeRenderForNode: vi.fn(() => null) } as never,
    textEditOverlay: harness.overlay,
    nodeIdToRender,
    nodeIdToNode,
    detachTransformer: vi.fn(),
    renderUpdate: {
      shouldRecreateNodeRender: () => false,
      updateGroupVisual: vi.fn(),
      updateSelectionOutline: vi.fn(),
      updatePrimaryShape: (_render, node) => {
        if (harness.overlay.getActiveNodeId() !== node.id) harness.textNode.text(node.name);
        return true;
      },
      updateBindingTextRefs: () => true,
    },
  });

  return nodeTree;
}

describe("createTextEditOverlay", () => {
  it("single-line Enter commits once and the following blur is a no-op", () => {
    const harness = createHarness();
    harness.overlay.start(harness.node.id);
    const textarea = getTextarea();
    textarea.value = "Committed";

    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    textarea.dispatchEvent(new FocusEvent("blur"));

    expect(harness.onNodeTextPatch).toHaveBeenCalledTimes(1);
    expect(harness.onNodeTextPatch).toHaveBeenCalledWith({ id: "text-1", text: "Committed" });
    expect(harness.textNode.text()).toBe("Committed");
    expect(harness.overlay.isActive()).toBe(false);
  });

  it("multi-line Ctrl+Enter commits once while plain Enter stays in the editor", () => {
    const harness = createHarness({ type: "text_multi" });
    harness.overlay.start(harness.node.id);
    const textarea = getTextarea();
    textarea.value = "Line 1\nLine 2";

    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(harness.overlay.isActive()).toBe(true);
    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();

    textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }),
    );
    textarea.dispatchEvent(new FocusEvent("blur"));

    expect(harness.onNodeTextPatch).toHaveBeenCalledTimes(1);
    expect(harness.onNodeTextPatch).toHaveBeenCalledWith({
      id: "text-1",
      text: "Line 1\nLine 2",
    });
  });

  it("Escape restores the baseline and the following blur is a no-op", () => {
    const harness = createHarness();
    harness.overlay.start(harness.node.id);
    const textarea = getTextarea();
    textarea.value = "Discard me";

    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    textarea.dispatchEvent(new FocusEvent("blur"));

    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();
    expect(harness.textNode.text()).toBe("Initial");
    expect(harness.textNode.visible()).toBe(true);
    expect(harness.overlay.isActive()).toBe(false);
  });

  it("leaves window deactivation to the textarea blur commit terminal", () => {
    const harness = createHarness();
    harness.overlay.start(harness.node.id);
    const textarea = getTextarea();
    textarea.value = "Committed on window blur";

    window.dispatchEvent(new Event("blur"));
    expect(harness.overlay.isActive()).toBe(true);
    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();

    textarea.dispatchEvent(new FocusEvent("blur"));
    expect(harness.onNodeTextPatch).toHaveBeenCalledTimes(1);
    expect(harness.onNodeTextPatch).toHaveBeenCalledWith({
      id: "text-1",
      text: "Committed on window blur",
    });
  });

  it("does not publish unchanged text", () => {
    const harness = createHarness();
    harness.overlay.start(harness.node.id);

    getTextarea().dispatchEvent(new FocusEvent("blur"));

    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();
    expect(harness.textNode.text()).toBe("Initial");
    expect(harness.textNode.visible()).toBe(true);
  });

  it("restores canonical text when a dirty commit has no patch callback", () => {
    const harness = createHarness({ includeNodeTextPatchCallback: false });
    harness.overlay.start(harness.node.id);
    const textarea = getTextarea();
    textarea.value = "Cannot be published";

    textarea.dispatchEvent(new FocusEvent("blur"));
    textarea.dispatchEvent(new FocusEvent("blur"));

    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();
    expect(harness.textNode.text()).toBe("Initial");
    expect(harness.textNode.visible()).toBe(true);
    expect(harness.overlay.isActive()).toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("tears down DOM and normalizes render state before invoking the completed callback", () => {
    let callbackSnapshot:
      | {
          active: boolean;
          textareaMounted: boolean;
          text: string;
          visible: boolean;
          worldDraws: number;
          uiDraws: number;
          cursorUpdates: number;
        }
      | undefined;
    const harness = createHarness({
      onNodeTextPatch: () => {
        callbackSnapshot = {
          active: harness.overlay.isActive(),
          textareaMounted: document.querySelector("textarea") !== null,
          text: harness.textNode.text(),
          visible: harness.textNode.visible(),
          worldDraws: harness.requestWorldDraw.mock.calls.length,
          uiDraws: harness.requestUiDraw.mock.calls.length,
          cursorUpdates: harness.updateCursor.mock.calls.length,
        };
        throw new Error("host callback failed");
      },
    });
    harness.overlay.start(harness.node.id);
    getTextarea().value = "Committed";

    expect(() => harness.overlay.finish({ commit: true })).toThrow("host callback failed");

    expect(callbackSnapshot).toEqual({
      active: false,
      textareaMounted: false,
      text: "Committed",
      visible: true,
      worldDraws: 2,
      uiDraws: 1,
      cursorUpdates: 2,
    });
    harness.overlay.finish({ commit: true });
    expect(harness.onNodeTextPatch).toHaveBeenCalledTimes(1);
  });

  it("distinguishes compatible canonical echoes from target conflicts", () => {
    const harness = createHarness();
    harness.overlay.start(harness.node.id);

    expect(harness.overlay.isCanonicalTargetCompatible({ ...harness.node })).toBe(true);
    expect(
      harness.overlay.isCanonicalTargetCompatible({ ...harness.node, name: "Canonical update" }),
    ).toBe(false);
    expect(
      harness.overlay.isCanonicalTargetCompatible({
        ...harness.node,
        visual: { ...harness.node.visual, visible: false },
      }),
    ).toBe(false);
    expect(
      harness.overlay.isCanonicalTargetCompatible({ ...harness.node, type: "text_multi" }),
    ).toBe(false);
    expect(
      harness.overlay.isCanonicalTargetCompatible({ ...harness.node, id: "different-node" }),
    ).toBe(false);
  });

  it("canonical discard tears down without writing to the obsolete render", () => {
    const harness = createHarness();
    harness.overlay.start(harness.node.id);
    getTextarea().value = "Transient";

    harness.overlay.discard();

    expect(harness.overlay.isActive()).toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
    expect(harness.textNode.text()).toBe("Initial");
    expect(harness.textNode.visible()).toBe(false);
    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();
  });

  it("adopts conflicting canonical text and reveals a reused text render", () => {
    const harness = createHarness();
    const nodeTree = createNodeTreeHarness(harness);
    harness.overlay.start(harness.node.id);
    getTextarea().value = "Transient";

    nodeTree.setNodes([{ ...harness.node, name: "Canonical update" }]);

    expect(harness.overlay.isActive()).toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
    expect(harness.textNode.text()).toBe("Canonical update");
    expect(harness.textNode.visible()).toBe(true);
    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();
  });

  it("preserves and repositions the overlay for a compatible canonical update", () => {
    const harness = createHarness();
    const nodeTree = createNodeTreeHarness(harness);
    harness.overlay.start(harness.node.id);
    const textarea = getTextarea();
    textarea.value = "Transient";
    vi.spyOn(harness.textNode, "getClientRect").mockReturnValue({
      x: 80,
      y: 90,
      width: 160,
      height: 50,
    });

    nodeTree.setNodes([
      {
        ...harness.node,
        visual: { ...harness.node.visual, x: 60, y: 70 },
      },
    ]);
    nodeTree.reconcileActiveTextEdit();

    expect(harness.overlay.isActive()).toBe(true);
    expect(textarea.value).toBe("Transient");
    expect(textarea.style.left).toBe("80px");
    expect(textarea.style.top).toBe("90px");
    expect(harness.onNodeTextPatch).not.toHaveBeenCalled();
  });
});
