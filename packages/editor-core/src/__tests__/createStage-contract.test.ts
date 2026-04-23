import { describe, expect, it, vi } from "vitest";

interface CreateStageTestSpies {
  stageBatchDraw: ReturnType<typeof vi.fn>;
  stageDestroy: ReturnType<typeof vi.fn>;
  setNodes: ReturnType<typeof vi.fn>;
  setSelection: ReturnType<typeof vi.fn>;
  setBindingValues: ReturnType<typeof vi.fn>;
  setUiTheme: ReturnType<typeof vi.fn>;
  setUiMessages: ReturnType<typeof vi.fn>;
  refreshMaterialDependentNodes: ReturnType<typeof vi.fn>;
  inputDestroy: ReturnType<typeof vi.fn>;
  runtimeDestroy: ReturnType<typeof vi.fn>;
  hideGuides: ReturnType<typeof vi.fn>;
  exportPng: ReturnType<typeof vi.fn>;
  modeToolOptions: Record<string, unknown> | null;
  selectionOptions: Record<string, unknown> | null;
  textEditOptions: Record<string, unknown> | null;
  pipeEditOptions: Record<string, unknown> | null;
}

async function setupCreateStageModule(): Promise<{
  createStage: (container: HTMLDivElement, options?: Record<string, unknown>) => {
    setNodes: (nodes: unknown[]) => void;
    setSelection: (ids: string[]) => void;
    setBindingValues: (values: Record<string, unknown>) => void;
    setUiTheme: (theme: Record<string, string>) => void;
    setUiMessages: (messages: Record<string, unknown>) => void;
    refreshMaterialDependentNodes: () => void;
    exportPng: (options: { pixelRatio: number }) => Promise<Blob>;
    destroy: () => void;
  };
  spies: CreateStageTestSpies;
}> {
  vi.resetModules();

  const spies: CreateStageTestSpies = {
    stageBatchDraw: vi.fn(),
    stageDestroy: vi.fn(),
    setNodes: vi.fn(),
    setSelection: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    inputDestroy: vi.fn(),
    runtimeDestroy: vi.fn(),
    hideGuides: vi.fn(),
    exportPng: vi.fn(async () => new Blob(["png"])),
    modeToolOptions: null,
    selectionOptions: null,
    textEditOptions: null,
    pipeEditOptions: null,
  };

  vi.doMock("../stage/math", () => ({
    getWorldSize: () => ({ width: 640, height: 480 }),
  }));
  vi.doMock("../stage/exportPng", () => ({
    createPngExporter: () => ({ exportPng: spies.exportPng }),
  }));
  vi.doMock("../stage/imageCache", () => ({
    createImageCache: () => ({
      getCachedImage: vi.fn(),
      loadHtmlImage: vi.fn(),
    }),
  }));
  vi.doMock("../stage/nodeRenderer", () => ({
    createNodeRenderer: () => ({
      getTextContentFromNode: vi.fn(() => ""),
    }),
  }));
  vi.doMock("../stage/textEditOverlay", () => ({
    createTextEditOverlay: (options: Record<string, unknown>) => {
      spies.textEditOptions = options;
      return {
        getActiveNodeId: vi.fn(() => null),
        finish: vi.fn(() => ({ pendingPatch: null })),
      };
    },
  }));
  vi.doMock("../stage/transformerController", () => ({
    attachTransformerHandlers: vi.fn(),
  }));

  vi.doMock("../stage/createStage/helpers", () => ({
    normalizeSnappingConfig: (config: Record<string, unknown>) => config,
  }));
  vi.doMock("../stage/createStage/input", () => ({
    createInput: () => ({
      updateCursor: vi.fn(),
      destroy: spies.inputDestroy,
    }),
  }));
  vi.doMock("../stage/createStage/materialResolver", () => ({
    createMaterialResolver: () => ({
      resolveRenderTypeForNodeType: vi.fn(() => "rect"),
      resolveSrcForNodeType: vi.fn(() => null),
    }),
  }));
  vi.doMock("../stage/createStage/modeTool", () => ({
    createModeTool: (options: Record<string, unknown>) => {
      spies.modeToolOptions = options;
      return {
        getMode: vi.fn(() => "edit"),
        getTool: vi.fn(() => "select"),
        requestToolChange: vi.fn(),
        setMode: vi.fn(),
        setTool: vi.fn(),
        attach: vi.fn(),
      };
    },
  }));
  vi.doMock("../stage/createStage/nodeRefresh", () => ({
    createNodeRefresh: () => ({
      setNodes: spies.setNodes,
      refreshMaterialDependentNodes: spies.refreshMaterialDependentNodes,
    }),
  }));
  vi.doMock("../stage/createStage/nodeRenderUpdate", () => ({
    createNodeRenderUpdate: () => ({}),
  }));
  vi.doMock("../stage/createStage/nodeTheme", () => ({
    createNodeTheme: () => ({}),
  }));
  vi.doMock("../stage/createStage/nodeTree", () => ({
    createNodeTree: () => ({}),
  }));
  vi.doMock("../stage/createStage/pipeAnchors", () => ({
    createPipeAnchorReference: () => ({
      buildPipeAnchorReferenceRects: vi.fn(() => []),
    }),
  }));
  vi.doMock("../stage/createStage/pipeDraft", () => ({
    createPipeDraft: () => ({}),
  }));
  vi.doMock("../stage/createStage/pipeEdit", () => ({
    createPipeEdit: (options: Record<string, unknown>) => {
      spies.pipeEditOptions = options;
      return {
        syncHandles: vi.fn(),
        applyHandleScale: vi.fn(),
        getHandles: vi.fn(() => []),
      };
    },
  }));
  vi.doMock("../stage/createStage/pipeSnap", () => ({
    createPipeSnap: () => ({}),
  }));
  vi.doMock("../stage/createStage/runtimeDisplay", () => ({
    createRuntimeDisplay: () => ({
      setBindingValues: spies.setBindingValues,
      destroy: spies.runtimeDestroy,
    }),
  }));
  vi.doMock("../stage/createStage/selection", () => ({
    createSelection: (options: Record<string, unknown>) => {
      spies.selectionOptions = options;
      return {
        detachTransformer: vi.fn(),
        getSelectedNodeIds: vi.fn(() => []),
        requestSelectionChange: vi.fn(),
        setSelection: spies.setSelection,
        applySelection: vi.fn(),
        applyTransformerForSelection: vi.fn(),
      };
    },
  }));
  vi.doMock("../stage/createStage/scene", () => ({
    createStageScene: () => ({
      stage: { batchDraw: spies.stageBatchDraw, destroy: spies.stageDestroy },
      content: {},
      gridLayer: { batchDraw: vi.fn() },
      worldLayer: { batchDraw: vi.fn() },
      uiLayer: { batchDraw: vi.fn() },
      background: { fill: vi.fn(), size: vi.fn() },
      grid: { setGrid: vi.fn() },
      worldGroup: {
        scaleX: vi.fn(() => 1),
      },
      worldBoundsRect: {},
      nodesGroup: {},
      pipeDraftLine: {},
      selectionRect: {},
      verticalGuideLine: {},
      horizontalGuideLine: {},
      transformer: {},
    }),
  }));
  vi.doMock("../stage/createStage/snapGuides", () => ({
    createSnapGuides: () => ({
      hide: spies.hideGuides,
    }),
  }));
  vi.doMock("../stage/createStage/stageUi", () => ({
    createStageUi: () => ({
      getUiTheme: vi.fn(() => ({
        accent: "#1d4ed8",
        accentSoftFill: "rgba(29, 78, 216, 0.12)",
        borderMuted: "#94a3b8",
        overlaySurface: "#ffffff",
        overlayText: "#0f172a",
        placeholderFill: "#f1f5f9",
        warning: "#d97706",
        worldBoundsStroke: "#94a3b8",
      })),
      getUiMessages: vi.fn(() => ({
        textSingleFallback: "单行文本",
        textMultiFallback: "多行文本\n双击编辑",
        materialWarning: { title: "物料缺失", typePrefix: "type" },
        exportPng: {
          blobFailed: "无法生成图片（可能跨域资源导致画布被污染）",
          invalidCanvasSize: "画布尺寸非法",
          canvasTooLarge: "画布过大或倍率过高",
          corsRequired: "图片包含跨域资源，需配置 CORS",
          unknownDetail: "发生未知导出错误",
        },
      })),
      setUiTheme: spies.setUiTheme,
      setUiMessages: spies.setUiMessages,
      applyUiTheme: vi.fn(),
      attach: vi.fn(),
    }),
  }));
  vi.doMock("../stage/createStage/viewTransform", () => ({
    createViewTransform: () => ({
      setStageSize: vi.fn((size: { width: number; height: number }) => size),
      setWorldSize: vi.fn((size: { width: number; height: number }) => size),
      clampWorldGroupPosition: vi.fn(),
      worldToViewportX: vi.fn((x: number) => x),
      worldToViewportY: vi.fn((y: number) => y),
      clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
      zoomBy: vi.fn(),
      resetView: vi.fn(),
      fitToWorld: vi.fn(),
    }),
  }));

  const mod = await import("../createStage");
  return {
    createStage: mod.createStage as unknown as (
      container: HTMLDivElement,
      options?: Record<string, unknown>,
    ) => {
      setNodes: (nodes: unknown[]) => void;
      setSelection: (ids: string[]) => void;
      setBindingValues: (values: Record<string, unknown>) => void;
      setUiTheme: (theme: Record<string, string>) => void;
      setUiMessages: (messages: Record<string, unknown>) => void;
      refreshMaterialDependentNodes: () => void;
      exportPng: (options: { pixelRatio: number }) => Promise<Blob>;
      destroy: () => void;
    },
    spies,
  };
}

describe("createStage contract", () => {
  it("返回 StageHandle 并保持 set 系列 API 可调用", async () => {
    const { createStage, spies } = await setupCreateStageModule();

    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { value: 640 });
    Object.defineProperty(container, "clientHeight", { value: 480 });

    const onSelectionChange = vi.fn();
    const onNodeTextPatch = vi.fn();
    const onPipeDrawCommit = vi.fn();
    const onPipeEditCommit = vi.fn();
    const onToolRequest = vi.fn();

    const stage = createStage(container as HTMLDivElement, {
      onSelectionChange,
      onNodeTextPatch,
      onPipeDrawCommit,
      onPipeEditCommit,
      onToolRequest,
    });

    stage.setNodes([]);
    stage.setSelection(["n-1"]);
    stage.setBindingValues({ "device-1:temp": 25 });
    stage.setUiTheme({
      accent: "#1d4ed8",
      accentSoftFill: "rgba(29, 78, 216, 0.12)",
      borderMuted: "#94a3b8",
      overlaySurface: "#ffffff",
      overlayText: "#0f172a",
      placeholderFill: "#f1f5f9",
      warning: "#d97706",
      worldBoundsStroke: "#94a3b8",
    });
    stage.setUiMessages({
      textSingleFallback: "单行文本",
      textMultiFallback: "多行文本",
      materialWarning: { title: "缺失", typePrefix: "type" },
      exportPng: {
        blobFailed: "blob 失败",
        invalidCanvasSize: "尺寸非法",
        canvasTooLarge: "过大",
        corsRequired: "CORS",
        unknownDetail: "未知",
      },
    });
    stage.refreshMaterialDependentNodes();
    await stage.exportPng({ pixelRatio: 2 });
    stage.destroy();

    expect(spies.setNodes).toHaveBeenCalledWith([]);
    expect(spies.setSelection).toHaveBeenCalledWith(["n-1"]);
    expect(spies.setBindingValues).toHaveBeenCalledWith({ "device-1:temp": 25 });
    expect(spies.setUiTheme).toHaveBeenCalledTimes(1);
    expect(spies.setUiMessages).toHaveBeenCalledTimes(1);
    expect(spies.refreshMaterialDependentNodes).toHaveBeenCalledTimes(1);
    expect(spies.exportPng).toHaveBeenCalledWith({ pixelRatio: 2 });
    expect(spies.runtimeDestroy).toHaveBeenCalledTimes(1);
    expect(spies.inputDestroy).toHaveBeenCalledTimes(1);
    expect(spies.hideGuides).toHaveBeenCalledTimes(1);
    expect(spies.stageDestroy).toHaveBeenCalledTimes(1);

    expect(spies.modeToolOptions?.onToolRequest).toBe(onToolRequest);
    expect(spies.modeToolOptions?.onPipeDrawCommit).toBe(onPipeDrawCommit);
    expect(spies.selectionOptions?.onSelectionChange).toBe(onSelectionChange);
    expect(spies.textEditOptions?.onNodeTextPatch).toBe(onNodeTextPatch);
    expect(spies.pipeEditOptions?.onCommit).toBe(onPipeEditCommit);
  });
});
