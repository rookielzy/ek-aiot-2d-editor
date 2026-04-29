import { act } from "react";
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
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createDoc(params: { nodes: NodeInstance[] }): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: params.nodes,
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
    setSelection: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 10, y: 20 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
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
      initialMaterials: [createMaterial({ type: "mat_a" })],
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
    expect(stage.destroy).toHaveBeenCalledTimes(1);
    expect(onStageHandleChange).toHaveBeenLastCalledWith(null);

    raf.restore();
    globalThis.ResizeObserver = originalResizeObserver;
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
      initialMaterials: [],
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
      initialHeadlessState: {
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

  it("edit 模式：stage callbacks 会通过 controller actions 写入（不直接 mutate core/stage）", async () => {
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
    const visualSpy = vi.spyOn(controller.actions, "patchNodesVisual");
    const textSpy = vi.spyOn(controller.actions, "patchNodeText");
    const addPipeSpy = vi
      .spyOn(controller.actions, "addPipeFromWorldPoints")
      .mockReturnValue("pipe-1");
    const patchPipeSpy = vi.spyOn(controller.actions, "patchPipeFromWorldPoints");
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

    vi.mocked(stage.setSelection).mockClear();

    await act(async () => {
      lastOptions.onSelectionChange?.(["n1"]);
    });
    expect(selectionSpy).toHaveBeenCalledWith(["n1"]);
    expect(stage.setSelection).toHaveBeenCalledWith(["n1"]);

    await act(async () => {
      lastOptions.onNodesVisualPatch?.([{ id: "n1", patch: { x: 1 } }]);
    });
    expect(visualSpy).toHaveBeenCalled();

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
    expect(selectionSpy).toHaveBeenCalledWith(["pipe-1"]);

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

    await act(async () => {
      lastOptions.onToolRequest?.(EditorTool.DRAW_PIPE);
    });
    expect(toolSpy).toHaveBeenCalledWith(EditorTool.DRAW_PIPE);

    raf.restore();
  });

  it("drop：edit 模式下根据 DataTransfer payload + clientToWorldPoint 调用 addNodeFromMaterial 并选中", async () => {
    const raf = installMockRaf();
    const stage = createMockStageHandle();
    const createStageMock = vi.mocked(createStage);
    createStageMock.mockReturnValue(stage);

    const controller = createEditorController({
      initialDocument: createDoc({ nodes: [] }),
    });

    const addSpy = vi.spyOn(controller.actions, "addNodeFromMaterial").mockReturnValue("node-123");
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
    expect(selectSpy).toHaveBeenCalledWith(["node-123"]);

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
});
