import type Konva from "konva";
import { describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../../types/interaction";
import type { NodeInstance } from "../../../types/schema";
import type { NodeRenderRef } from "../../types";
import { createSelection } from "../selection";

function createNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#111111",
      strokeWidth: 1,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createFixture(
  options: {
    onSelectionChange?: (ids: string[]) => void;
    getMode?: () => EditorModeValue;
    getTool?: () => EditorToolValue;
    isAlive?: () => boolean;
    getLifecycleGeneration?: () => number;
  } = {},
): ReturnType<typeof createSelection> & {
  beforeChange: ReturnType<typeof vi.fn>;
  syncPipeEditHandles: ReturnType<typeof vi.fn>;
  transformerNodes: ReturnType<typeof vi.fn>;
} {
  const nodes = [createNode("a"), createNode("b")];
  const nodeIdToNode = new Map(nodes.map((node) => [node.id, node]));
  const nodeIdToRender = new Map(
    nodes.map((node) => [
      node.id,
      {
        group: { id: () => node.id },
        primaryShape: {},
        selectionOutline: { visible: vi.fn() },
        bindingTextRefs: [],
      } as unknown as NodeRenderRef,
    ]),
  );
  let attachedNodes: Konva.Node[] = [];
  let transformerVisible = false;
  const transformerNodes = vi.fn((next?: Konva.Node[]) => {
    if (next) attachedNodes = [...next];
    return attachedNodes;
  });
  const transformer = {
    nodes: transformerNodes,
    visible: vi.fn((next?: boolean) => {
      if (typeof next === "boolean") transformerVisible = next;
      return transformerVisible;
    }),
    keepRatio: vi.fn(),
    forceUpdate: vi.fn(),
  } as unknown as Konva.Transformer;
  const beforeChange = vi.fn();
  const syncPipeEditHandles = vi.fn();
  const selection = createSelection({
    getMode: options.getMode ?? (() => EditorMode.EDIT),
    getTool: options.getTool ?? (() => EditorTool.SELECT),
    nodeIdToRender,
    nodeIdToNode,
    transformer,
    uiLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    worldLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    resolveRenderTypeForNodeType: () => "rect",
    onSelectionChange: options.onSelectionChange,
    syncPipeEditHandles,
    onBeforeSelectionChange: beforeChange,
    isAlive: options.isAlive ?? (() => true),
    getLifecycleGeneration: options.getLifecycleGeneration ?? (() => 0),
  });

  return Object.assign(selection, { beforeChange, syncPipeEditHandles, transformerNodes });
}

describe("selection preview lifecycle", () => {
  it("stable-dedupes IDs and treats a reordered equal set as a complete no-op", () => {
    const fixture = createFixture();
    fixture.setSelection(["a", "b", "a"]);
    expect(fixture.getSelectedNodeIds()).toEqual(["a", "b"]);

    fixture.beforeChange.mockClear();
    fixture.syncPipeEditHandles.mockClear();
    fixture.transformerNodes.mockClear();
    fixture.setSelection(["b", "a", "b"]);

    expect(fixture.getSelectedNodeIds()).toEqual(["a", "b"]);
    expect(fixture.beforeChange).not.toHaveBeenCalled();
    expect(fixture.syncPipeEditHandles).not.toHaveBeenCalled();
    expect(fixture.transformerNodes).not.toHaveBeenCalled();
  });

  it("cancels the old target before storing and attaching a real selection change", () => {
    const fixture = createFixture();
    fixture.setSelection(["a"]);
    fixture.beforeChange.mockClear();
    fixture.beforeChange.mockImplementation(() => {
      expect(fixture.getSelectedNodeIds()).toEqual(["a"]);
    });

    fixture.setSelection(["b", "b"]);

    expect(fixture.beforeChange).toHaveBeenCalledTimes(1);
    expect(fixture.getSelectedNodeIds()).toEqual(["b"]);
    expect(fixture.transformerNodes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: expect.any(Function) }),
    ]);
  });

  it("publishes normalized request IDs and does not reapply after synchronous host echo", () => {
    const fixtureRef: { current: ReturnType<typeof createFixture> | null } = { current: null };
    const onSelectionChange = vi.fn((ids: string[]) => {
      const fixture = fixtureRef.current;
      if (!fixture) throw new Error("Selection fixture was not initialized");
      fixture.setSelection(ids);
    });
    const fixture = createFixture({ onSelectionChange });
    fixtureRef.current = fixture;

    fixture.requestSelectionChange(["a", "a"]);

    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["a"]);
    expect(fixture.beforeChange).toHaveBeenCalledTimes(1);
    expect(fixture.syncPipeEditHandles).toHaveBeenCalledTimes(1);
  });

  it("marks the matching host echo as input-preserving", () => {
    const fixtureRef: { current: ReturnType<typeof createFixture> | null } = { current: null };
    const fixture = createFixture({
      onSelectionChange: (ids) => fixtureRef.current?.setSelection(ids),
    });
    fixtureRef.current = fixture;

    expect(fixture.requestSelectionChange(["a"])).toBe(true);
    expect(fixture.beforeChange).toHaveBeenCalledWith({ preserveInputGesture: true });
  });

  it.each(["canonical refresh", "destroy", "mode change", "tool change"])(
    "does not apply a selection request after synchronous %s reentry",
    (kind) => {
      let alive = true;
      let lifecycleGeneration = 0;
      let mode: EditorModeValue = EditorMode.EDIT;
      let tool: EditorToolValue = EditorTool.SELECT;
      const fixture = createFixture({
        getMode: () => mode,
        getTool: () => tool,
        isAlive: () => alive,
        getLifecycleGeneration: () => lifecycleGeneration,
        onSelectionChange: () => {
          if (kind === "canonical refresh") lifecycleGeneration += 1;
          if (kind === "destroy") {
            lifecycleGeneration += 1;
            alive = false;
          }
          if (kind === "mode change") mode = EditorMode.PREVIEW;
          if (kind === "tool change") tool = EditorTool.DRAW_PIPE;
        },
      });

      expect(fixture.requestSelectionChange(["a"])).toBe(false);
      expect(fixture.getSelectedNodeIds()).toEqual([]);
      expect(fixture.beforeChange).not.toHaveBeenCalled();
    },
  );
});
