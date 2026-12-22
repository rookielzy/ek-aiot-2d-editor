import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  createStage,
  type CreateStageOptions,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { CanvasHost } from "../CanvasHost";
import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";

type ResizeObserverCallbackType = ConstructorParameters<typeof ResizeObserver>[0];

class MockResizeObserver {
  static instances: MockResizeObserver[] = [];

  readonly callback: ResizeObserverCallbackType;
  observe = vi.fn();
  disconnect = vi.fn();

  constructor(callback: ResizeObserverCallbackType) {
    this.callback = callback;
    MockResizeObserver.instances.push(this);
  }

  trigger(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

function createMaterial(params: { type: string }): MaterialItem {
  return {
    type: params.type,
    name: params.type,
    category: "basic_shape",
    thumbnail: "",
    defaultVisual: {
      width: 100,
      height: 80,
      renderType: "rect",
    },
  };
}

function createRectNode(params: { id: string; zIndex?: number }): NodeInstance {
  return {
    id: params.id,
    type: "rect",
    name: "Rect",
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: params.zIndex ?? 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: {
      dataBindings: [],
    },
  };
}

function createDoc(params: { nodes: NodeInstance[] }): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes: params.nodes,
    dataSources: createEmptyDataSources(),
  };
}

function installMockRaf(): {
  flush: () => void;
  restore: () => void;
} {
  const originalRequest = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  let seq = 0;
  const callbacks = new Map<number, FrameRequestCallback>();

  function requestAnimationFrame(callback: FrameRequestCallback): number {
    seq += 1;
    callbacks.set(seq, callback);
    return seq;
  }

  function cancelAnimationFrame(handle: number): void {
    callbacks.delete(handle);
  }

  function flush(): void {
    const entries = [...callbacks.entries()];
    callbacks.clear();
    for (const [, cb] of entries) cb(0);
  }

  globalThis.requestAnimationFrame = requestAnimationFrame;
  globalThis.cancelAnimationFrame = cancelAnimationFrame;

  return {
    flush,
    restore: () => {
      globalThis.requestAnimationFrame = originalRequest;
      globalThis.cancelAnimationFrame = originalCancel;
    },
  };
}

function createMockStageHandle(): StageHandle {
  return {
    stage: {} as unknown as StageHandle["stage"],
    setMode: vi.fn(),
    setTool: vi.fn(),
    setSize: vi.fn(),
    setCanvasConfig: vi.fn(),
    setSnappingConfig: vi.fn(),
    setNodes: vi.fn(),
    setTopologicalConnections: vi.fn(),
    setSelection: vi.fn(),
    setConnectionPortContext: vi.fn(),
    setConnectionPortClarification: vi.fn(),
    setConnectionPortEditTarget: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
    setSelectedBinding: vi.fn(),
    setEditBindingOverlays: vi.fn(),
    setMotionPaused: vi.fn(),
    motionEvents: mockMotionEvents(),
    seekSimulation: vi.fn(),
    setMotionSimulation: vi.fn(),
    setMotionViewer: vi.fn(),
    setMotionPreview: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 10, y: 20 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    cancelActivePreview: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    destroy: vi.fn(),
  };
}

beforeEach(() => {
  MockResizeObserver.instances = [];
  vi.mocked(createStage).mockReset();
});

describe("editor-react CanvasHost stage bridge", () => {
  it("mount/unmount：创建 stage、触发 ready、初次 sync，并在卸载时 destroy+清理 resize", async () => {
    const raf = installMockRaf();
    const originalResizeObserver = globalThis.ResizeObserver;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).ResizeObserver = MockResizeObserver;

    const stage = createMockStageHandle();
    const createStageMock = vi.mocked(createStage);
    let lastOptions: CreateStageOptions = {};
    createStageMock.mockImplementation(
      (_container: HTMLDivElement, options?: CreateStageOptions) => {
        lastOptions = options ?? {};
        return stage;
      },
    );

    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [createRectNode({ id: "n1" })] }),
      initialSession: { materials: [createMaterial({ type: "mat_a" })] },
    });

    const onStageHandleChange = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost onStageHandleChange={onStageHandleChange} />
        </EditorControllerProvider>,
      );
    });

    expect(createStageMock).toHaveBeenCalledTimes(1);
    expect(lastOptions.uiTheme).toBe(DEFAULT_STAGE_UI_THEME);
    expect(lastOptions.uiMessages).toBe(DEFAULT_STAGE_UI_MESSAGES);
    expect(typeof lastOptions.resolveMaterialByType).toBe("function");
    expect(typeof lastOptions.onSelectionChange).toBe("function");
    expect(typeof lastOptions.onNodesVisualPatch).toBe("function");
    expect(typeof lastOptions.onNodeTextPatch).toBe("function");
    expect(typeof lastOptions.onPipeDrawCommit).toBe("function");
    expect(typeof lastOptions.onPipeEditCommit).toBe("function");
    expect(typeof lastOptions.onToolRequest).toBe("function");

    expect(onStageHandleChange).toHaveBeenCalledWith(stage);

    raf.flush();

    expect(stage.setNodes).toHaveBeenCalledTimes(1);
    expect(stage.setCanvasConfig).toHaveBeenCalledTimes(1);
    expect(stage.setSnappingConfig).toHaveBeenCalledTimes(1);
    expect(stage.setTool).toHaveBeenCalledWith(EditorTool.SELECT);
    expect(stage.setSelection).toHaveBeenCalledWith([]);
    expect(stage.setBindingValues).toHaveBeenCalledWith({});
    expect(stage.setUiTheme).toHaveBeenCalledWith(DEFAULT_STAGE_UI_THEME);
    expect(stage.setUiMessages).toHaveBeenCalledWith(DEFAULT_STAGE_UI_MESSAGES);
    expect(stage.refreshMaterialDependentNodes).toHaveBeenCalled();

    expect(MockResizeObserver.instances.length).toBe(1);

    await act(async () => {
      root.unmount();
    });

    expect(MockResizeObserver.instances[0]?.disconnect).toHaveBeenCalled();
    expect(stage.cancelActivePreview).toHaveBeenCalledTimes(1);
    expect(stage.destroy).toHaveBeenCalledTimes(1);
    expect(vi.mocked(stage.cancelActivePreview).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(stage.destroy).mock.invocationCallOrder[0] ?? 0,
    );
    expect(onStageHandleChange.mock.invocationCallOrder.at(-1)).toBeLessThan(
      vi.mocked(stage.destroy).mock.invocationCallOrder[0] ?? 0,
    );
    expect(onStageHandleChange).toHaveBeenLastCalledWith(null);

    vi.mocked(stage.cancelActivePreview).mockClear();
    controller.actions.setActiveTool(EditorTool.DRAW_PIPE);
    expect(stage.cancelActivePreview).not.toHaveBeenCalled();

    raf.restore();
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it("Strict Mode replay：每个 Stage registration 都会 cancel/clear/destroy，不留下 stale slot", async () => {
    const raf = installMockRaf();
    const stages = [createMockStageHandle(), createMockStageHandle()];
    vi.mocked(createStage).mockImplementation(() => stages.shift() ?? createMockStageHandle());
    const controller = createEditorController({ initialDocument: createDoc({ nodes: [] }) });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <StrictMode>
          <EditorControllerProvider controller={controller}>
            <CanvasHost />
          </EditorControllerProvider>
        </StrictMode>,
      );
    });

    expect(createStage).toHaveBeenCalledTimes(2);
    const first = vi.mocked(createStage).mock.results[0]?.value;
    const second = vi.mocked(createStage).mock.results[1]?.value;
    expect(first?.cancelActivePreview).toHaveBeenCalledTimes(1);
    expect(first?.destroy).toHaveBeenCalledTimes(1);

    controller.actions.setActiveTool(EditorTool.DRAW_PIPE);
    expect(first?.cancelActivePreview).toHaveBeenCalledTimes(1);
    expect(second?.cancelActivePreview).toHaveBeenCalledTimes(1);

    await act(async () => root.unmount());
    expect(second?.cancelActivePreview).toHaveBeenCalledTimes(2);
    expect(second?.destroy).toHaveBeenCalledTimes(1);
    raf.restore();
  });

  it("snapshot sync：仅更新 bindingValues 不会触发其他 setter", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    const createStageMock = vi.mocked(createStage);
    createStageMock.mockReturnValue(stage);

    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [createRectNode({ id: "n1" })] }),
    });

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    raf.flush();

    vi.mocked(stage.setBindingValues).mockClear();
    vi.mocked(stage.setCanvasConfig).mockClear();
    vi.mocked(stage.setSnappingConfig).mockClear();
    vi.mocked(stage.setNodes).mockClear();
    vi.mocked(stage.setTool).mockClear();
    vi.mocked(stage.setSelection).mockClear();
    vi.mocked(stage.setUiTheme).mockClear();
    vi.mocked(stage.setUiMessages).mockClear();
    vi.mocked(stage.refreshMaterialDependentNodes).mockClear();

    await act(async () => {
      controller.setBindingValues({ temperature: 12 });
    });

    expect(stage.setBindingValues).toHaveBeenCalledWith({ temperature: 12 });
    expect(stage.setCanvasConfig).not.toHaveBeenCalled();
    expect(stage.setSnappingConfig).not.toHaveBeenCalled();
    expect(stage.setNodes).not.toHaveBeenCalled();
    expect(stage.setTool).not.toHaveBeenCalled();
    expect(stage.setSelection).not.toHaveBeenCalled();
    expect(stage.setUiTheme).not.toHaveBeenCalled();
    expect(stage.setUiMessages).not.toHaveBeenCalled();
    expect(stage.refreshMaterialDependentNodes).not.toHaveBeenCalled();

    raf.restore();
  });

  it("materials 更新：resolver 读取最新 materials，并触发 refreshMaterialDependentNodes", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    const createStageMock = vi.mocked(createStage);
    let lastOptions: CreateStageOptions = {};
    createStageMock.mockImplementation(
      (_container: HTMLDivElement, options?: CreateStageOptions) => {
        lastOptions = options ?? {};
        return stage;
      },
    );

    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [] }),
      initialSession: { materials: [] },
    });

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    raf.flush();

    expect(lastOptions.resolveMaterialByType?.("mat_a")).toBeNull();

    vi.mocked(stage.refreshMaterialDependentNodes).mockClear();
    await act(async () => {
      controller.setMaterials([createMaterial({ type: "mat_a" })]);
    });

    expect(stage.refreshMaterialDependentNodes).toHaveBeenCalledTimes(1);
    expect(lastOptions.resolveMaterialByType?.("mat_a")).toMatchObject({ type: "mat_a" });

    raf.restore();
  });

  it("非 edit 模式：tool 强制 select、selection 清空，且 stage callbacks 不会写 controller", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    const createStageMock = vi.mocked(createStage);
    let lastOptions: CreateStageOptions = {};
    createStageMock.mockImplementation(
      (_container: HTMLDivElement, options?: CreateStageOptions) => {
        lastOptions = options ?? {};
        return stage;
      },
    );

    const node = createRectNode({ id: "n1" });
    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [node] }),
      initialMode: EditorMode.PREVIEW,
      initialSession: {
        activeTool: EditorTool.DRAW_PIPE,
        selectedNodeIds: ["n1"],
      },
    });

    const selectSpy = vi.spyOn(controller.actions, "setSelectedNodeIds");
    const toolSpy = vi.spyOn(controller.actions, "setActiveTool");

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    raf.flush();

    expect(stage.setTool).toHaveBeenCalledWith(EditorTool.SELECT);
    expect(stage.setSelection).toHaveBeenCalledWith([]);

    await act(async () => {
      lastOptions.onSelectionChange?.(["n1"]);
      lastOptions.onToolRequest?.(EditorTool.SELECT);
    });

    expect(selectSpy).not.toHaveBeenCalled();
    expect(toolSpy).not.toHaveBeenCalled();

    raf.restore();
  });

  it("edit 模式：completed intents 分类到 typed actions，selection 只由 facade hint 更新", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    const createStageMock = vi.mocked(createStage);
    let lastOptions: CreateStageOptions = {};
    createStageMock.mockImplementation(
      (_container: HTMLDivElement, options?: CreateStageOptions) => {
        lastOptions = options ?? {};
        return stage;
      },
    );

    const node = createRectNode({ id: "n1" });
    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [node] }),
    });

    const selectionSpy = vi.spyOn(controller.actions, "setSelectedNodeIds");
    const moveSpy = vi.spyOn(controller.actions, "moveNodes");
    const transformSpy = vi.spyOn(controller.actions, "transformNodes");
    const textSpy = vi.spyOn(controller.actions, "patchNodeText");
    const addPipeSpy = vi
      .spyOn(controller.actions, "addPipeFromWorldPoints")
      .mockReturnValue({ status: "changed", output: { pipeId: "pipe-1" } });
    const patchPipeSpy = vi.spyOn(controller.actions, "patchPipeFromWorldPoints");

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    raf.flush();

    vi.mocked(stage.setSelection).mockClear();

    await act(async () => {
      lastOptions.onSelectionChange?.(["n1"]);
    });
    expect(selectionSpy).toHaveBeenCalledWith(["n1"]);
    expect(stage.setSelection).toHaveBeenCalledWith(["n1"]);

    vi.mocked(stage.setNodes).mockClear();

    await act(async () => {
      lastOptions.onNodesVisualPatch?.([{ id: "n1", patch: { x: 1, y: 2 } }]);
    });
    expect(moveSpy).toHaveBeenCalledWith([{ id: "n1", patch: { x: 1, y: 2 } }]);
    expect(transformSpy).not.toHaveBeenCalled();
    expect(stage.setNodes).toHaveBeenCalledTimes(1);

    vi.mocked(stage.setNodes).mockClear();
    await act(async () => {
      lastOptions.onNodesVisualPatch?.([
        { id: "n1", patch: { x: 3, y: 4, width: 200, rotation: 15 } },
      ]);
    });
    expect(transformSpy).toHaveBeenCalledWith([
      { id: "n1", patch: { x: 3, y: 4, width: 200, rotation: 15 } },
    ]);
    expect(stage.setNodes).toHaveBeenCalledTimes(1);

    await act(async () => {
      lastOptions.onNodeTextPatch?.({ id: "n1", text: "Hello" });
    });
    expect(textSpy).toHaveBeenCalledWith({ id: "n1", text: "Hello" });

    await act(async () => {
      lastOptions.onPipeDrawCommit?.({
        pointsWorld: [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
      });
    });
    expect(addPipeSpy).toHaveBeenCalled();
    expect(selectionSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      lastOptions.onPipeEditCommit?.({
        id: "pipe-1",
        pointsWorld: [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
      });
    });
    expect(patchPipeSpy).toHaveBeenCalledWith({
      id: "pipe-1",
      pointsWorld: [
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ],
    });

    vi.mocked(stage.cancelActivePreview).mockClear();
    await act(async () => {
      lastOptions.onToolRequest?.(EditorTool.DRAW_PIPE);
    });
    expect(controller.getSnapshot().session.activeTool).toBe(EditorTool.DRAW_PIPE);
    expect(stage.cancelActivePreview).not.toHaveBeenCalled();

    raf.restore();
  });

  it("drop：edit 模式下调用 addNodeFromMaterial，selection 只由 command hint 更新", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    const createStageMock = vi.mocked(createStage);
    createStageMock.mockReturnValue(stage);

    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [] }),
    });

    const addSpy = vi
      .spyOn(controller.actions, "addNodeFromMaterial")
      .mockReturnValue({ status: "changed", output: { nodeId: "node-123" } });
    const selectSpy = vi.spyOn(controller.actions, "setSelectedNodeIds");

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    raf.flush();

    const host = container.querySelector(".ek-editor-react-canvas-host") as HTMLDivElement;
    expect(host).toBeTruthy();

    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      setData: vi.fn(),
      getData: (format: string) => (format === "application/x-ek-editor-material" ? "mat_a" : ""),
    } as unknown as DataTransfer;

    const dropEvent = new Event("drop", { bubbles: true, cancelable: true }) as DragEvent;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (dropEvent as any).dataTransfer = dataTransfer;
    Object.defineProperty(dropEvent, "clientX", { value: 100 });
    Object.defineProperty(dropEvent, "clientY", { value: 50 });

    host.dispatchEvent(dropEvent);

    expect(dropEvent.defaultPrevented).toBe(true);
    expect(stage.clientToWorldPoint).toHaveBeenCalledWith({ x: 100, y: 50 });
    expect(addSpy).toHaveBeenCalledWith({
      materialType: "mat_a",
      dropWorld: { x: 10, y: 20 },
      textMultiFallback: DEFAULT_STAGE_UI_MESSAGES.textMultiFallback,
      fallbackTextMultiFallback: DEFAULT_STAGE_UI_MESSAGES.textMultiFallback,
    });
    expect(selectSpy).not.toHaveBeenCalled();

    await act(async () => {
      controller.setMode(EditorMode.DISPLAY);
    });

    addSpy.mockClear();
    selectSpy.mockClear();

    const dropEvent2 = new Event("drop", { bubbles: true, cancelable: true }) as DragEvent;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (dropEvent2 as any).dataTransfer = dataTransfer;
    Object.defineProperty(dropEvent2, "clientX", { value: 100 });
    Object.defineProperty(dropEvent2, "clientY", { value: 50 });
    host.dispatchEvent(dropEvent2);

    expect(dropEvent2.defaultPrevented).toBe(false);
    expect(addSpy).not.toHaveBeenCalled();
    expect(selectSpy).not.toHaveBeenCalled();

    raf.restore();
  });

  it("failed/no-op/unexpected visual terminal：只尝试一次 command 并强制恢复 canonical nodes", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    let lastOptions: CreateStageOptions = {};
    vi.mocked(createStage).mockImplementation((_container, options) => {
      lastOptions = options ?? {};
      return stage;
    });
    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [createRectNode({ id: "n1" })] }),
    });
    const moveSpy = vi.spyOn(controller.actions, "moveNodes").mockReturnValue({ status: "no-op" });
    const transformSpy = vi.spyOn(controller.actions, "transformNodes").mockReturnValue({
      status: "failed",
      reason: "invalid-command",
      message: "rejected",
    });

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    raf.flush();
    vi.mocked(stage.setNodes).mockClear();

    await act(async () => {
      lastOptions.onNodesVisualPatch?.([{ id: "n1", patch: { x: 0, y: 0 } }]);
    });
    expect(moveSpy).toHaveBeenCalledTimes(1);
    expect(stage.setNodes).toHaveBeenCalledTimes(1);
    expect(stage.setNodes).toHaveBeenLastCalledWith([expect.objectContaining({ id: "n1" })]);

    vi.mocked(stage.setNodes).mockClear();
    await act(async () => {
      lastOptions.onNodesVisualPatch?.([{ id: "n1", patch: { width: 300 } }]);
    });
    expect(transformSpy).toHaveBeenCalledTimes(1);
    expect(stage.setNodes).toHaveBeenCalledTimes(1);

    moveSpy.mockClear();
    transformSpy.mockClear();
    vi.mocked(stage.setNodes).mockClear();
    await act(async () => {
      lastOptions.onNodesVisualPatch?.([{ id: "n1", patch: { fill: "#000000" } }]);
    });
    expect(moveSpy).not.toHaveBeenCalled();
    expect(transformSpy).not.toHaveBeenCalled();
    expect(stage.setNodes).toHaveBeenCalledTimes(1);

    await act(async () => root.unmount());
    raf.restore();
  });

  it("端口几何 command 被拒绝时只尝试一次并恢复 canonical nodes", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    let lastOptions: CreateStageOptions = {};
    vi.mocked(createStage).mockImplementation((_container, options) => {
      lastOptions = options ?? {};
      return stage;
    });
    const node = createRectNode({ id: "n1" });
    node.connectionPorts = [
      {
        id: "supply",
        name: "Supply",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ];
    const controller = createEditorController({ initialDocument: createDoc({ nodes: [node] }) });
    const patchPort = vi.spyOn(controller.actions, "patchInstanceConnectionPort").mockReturnValue({
      status: "failed",
      reason: "execution-error",
      message: "blocked",
      domainError: { code: "route_not_found", message: "blocked", details: {} },
    });
    const onConnectionPortEditIntent = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost onConnectionPortEditIntent={onConnectionPortEditIntent} />
        </EditorControllerProvider>,
      );
    });
    raf.flush();
    vi.mocked(stage.setNodes).mockClear();
    const revision = controller.getSnapshot().documentRevision;

    await act(async () => {
      lastOptions.onConnectionPortEditIntent?.({
        kind: "update-geometry",
        nodeId: "n1",
        portId: "supply",
        patch: { position: { x: 0.25, y: 0.75 } },
      });
    });

    expect(patchPort).toHaveBeenCalledOnce();
    expect(onConnectionPortEditIntent).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().documentRevision).toBe(revision);
    expect(stage.setNodes).toHaveBeenCalledOnce();
    expect(vi.mocked(stage.setNodes).mock.calls[0]?.[0][0]?.connectionPorts?.[0]?.position).toEqual(
      { x: 1, y: 0.5 },
    );

    patchPort.mockImplementationOnce(() => {
      throw new Error("controller rejected");
    });
    vi.mocked(stage.setNodes).mockClear();
    await act(async () => {
      lastOptions.onConnectionPortEditIntent?.({
        kind: "update-geometry",
        nodeId: "n1",
        portId: "supply",
        patch: { position: { x: 0.5, y: 0.5 } },
      });
    });
    expect(stage.setNodes).toHaveBeenCalledOnce();

    await act(async () => controller.setMode(EditorMode.DISPLAY));
    onConnectionPortEditIntent.mockClear();
    await act(async () => {
      lastOptions.onConnectionPortEditIntent?.({
        kind: "select",
        nodeId: "n1",
        portId: "supply",
      });
    });
    expect(onConnectionPortEditIntent).not.toHaveBeenCalled();

    await act(async () => root.unmount());
    lastOptions.onConnectionPortEditIntent?.({
      kind: "select",
      nodeId: "n1",
      portId: "supply",
    });
    expect(onConnectionPortEditIntent).not.toHaveBeenCalled();
    raf.restore();
  });

  it("controller replacement：旧 Stage 的迟到端口终止不能写入新 controller", async () => {
    const raf = installMockRaf();
    const stages = [createMockStageHandle(), createMockStageHandle()];
    const options: CreateStageOptions[] = [];
    vi.mocked(createStage).mockImplementation((_container, nextOptions) => {
      options.push(nextOptions ?? {});
      return stages[options.length - 1] ?? createMockStageHandle();
    });
    const nodeA = createRectNode({ id: "n1" });
    nodeA.connectionPorts = [
      {
        id: "supply",
        name: "Supply",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ];
    const controllerA = createEditorController({
      initialDocument: createDoc({ nodes: [nodeA] }),
    });
    const controllerB = createEditorController({
      initialDocument: createDoc({ nodes: [structuredClone(nodeA)] }),
    });
    const patchB = vi.spyOn(controllerB.actions, "patchInstanceConnectionPort");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controllerA}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    const oldOptions = options[0];
    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controllerB}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });

    oldOptions?.onConnectionPortEditIntent?.({
      kind: "update-geometry",
      nodeId: "n1",
      portId: "supply",
      patch: { position: { x: 0.25, y: 0.75 } },
    });

    expect(patchB).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    raf.restore();
  });

  it("controller context mutation：在 facade 状态改变前同步取消当前 Stage preview", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);
    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [createRectNode({ id: "n1" })] }),
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });

    controller.actions.setSelectedNodeIds(["n1"]);
    expect(stage.cancelActivePreview).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().selectedNodeIds).toEqual(["n1"]);

    await act(async () => root.unmount());
    raf.restore();
  });
});
