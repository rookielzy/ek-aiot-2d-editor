import { describe, expect, it, vi } from "vitest";

interface VisibleToggleNode {
  visible: (next?: boolean) => boolean;
}

interface CapturedPngExporterOptions {
  setGridViewTransform?: (view: { scale: number; position: { x: number; y: number } }) => void;
  getTransientHiddenNodes?: () => readonly VisibleToggleNode[];
  prepareUnderlayExport?: (...args: unknown[]) => unknown;
}

interface CreateStageTestSpies {
  stageBatchDraw: ReturnType<typeof vi.fn>;
  stageDestroy: ReturnType<typeof vi.fn>;
  setNodes: ReturnType<typeof vi.fn<(nodes: unknown[]) => void>>;
  setSelection: ReturnType<typeof vi.fn<(ids: string[]) => void>>;
  setAgentHighlights: ReturnType<typeof vi.fn>;
  clearAgentHighlights: ReturnType<typeof vi.fn>;
  refreshAgentHighlights: ReturnType<typeof vi.fn>;
  setConnectionPortSelection: ReturnType<typeof vi.fn<(ids: readonly string[]) => void>>;
  setConnectionPortContext: ReturnType<typeof vi.fn<(context: unknown) => void>>;
  setConnectionPortClarification: ReturnType<typeof vi.fn<(candidates: unknown[] | null) => void>>;
  setConnectionPortEditTarget: ReturnType<typeof vi.fn<(target: unknown) => void>>;
  refreshConnectionPortOverlays: ReturnType<typeof vi.fn>;
  clearConnectionPortOverlays: ReturnType<typeof vi.fn>;
  syncConnectionRouteCrossings: ReturnType<typeof vi.fn>;
  setBindingValues: ReturnType<typeof vi.fn>;
  setUiTheme: ReturnType<typeof vi.fn>;
  setUiMessages: ReturnType<typeof vi.fn>;
  refreshMaterialDependentNodes: ReturnType<typeof vi.fn<() => void>>;
  inputDestroy: ReturnType<typeof vi.fn>;
  inputRestoreSpatial: ReturnType<typeof vi.fn>;
  inputDiscardSpatial: ReturnType<typeof vi.fn>;
  runtimeDestroy: ReturnType<typeof vi.fn>;
  hideGuides: ReturnType<typeof vi.fn>;
  exportPng: ReturnType<typeof vi.fn>;
  pngExporterOptions: CapturedPngExporterOptions | null;
  underlayPrepareExport: ReturnType<typeof vi.fn>;
  gridSetViewTransform: ReturnType<typeof vi.fn>;
  transformerRestore: ReturnType<typeof vi.fn>;
  transformerDiscard: ReturnType<typeof vi.fn>;
  transformerDestroy: ReturnType<typeof vi.fn>;
  pipeRestore: ReturnType<typeof vi.fn>;
  pipeDiscard: ReturnType<typeof vi.fn>;
  textFinish: ReturnType<typeof vi.fn>;
  textDiscard: ReturnType<typeof vi.fn>;
  textRefreshPosition: ReturnType<typeof vi.fn>;
  pipeDraftClear: ReturnType<typeof vi.fn>;
  topologyDraftOptions: Record<string, unknown> | null;
  viewCalls: string[];
  pipeHandleVisible: () => boolean;
  transientOverlaysVisible: () => boolean;
  modeToolOptions: Record<string, unknown> | null;
  selectionOptions: Record<string, unknown> | null;
  textEditOptions: Record<string, unknown> | null;
  pipeEditOptions: Record<string, unknown> | null;
}

async function setupCreateStageModule(): Promise<{
  createStage: (
    container: HTMLDivElement,
    options?: Record<string, unknown>,
  ) => {
    setMode: (mode: string) => void;
    setTool: (tool: string) => void;
    setNodes: (nodes: unknown[]) => void;
    setTopologicalConnections: (connections: unknown[]) => void;
    setSelection: (ids: string[]) => void;
    setConnectionPortContext: (context: { targets: Array<{ nodeId: string }> } | null) => void;
    setConnectionPortClarification: (
      candidates: Array<{ nodeId: string; portId: string; label: string }> | null,
    ) => void;
    setConnectionPortEditTarget: (
      target: { nodeId: string; selectedPortId?: string } | null,
    ) => void;
    setAgentHighlights: (candidates: Array<{ targetId: string; label: string }>) => void;
    clearAgentHighlights: () => void;
    setBindingValues: (values: Record<string, unknown>) => void;
    setUiTheme: (theme: Record<string, string>) => void;
    setUiMessages: (messages: Record<string, unknown>) => void;
    refreshMaterialDependentNodes: () => void;
    cancelActivePreview: () => void;
    setSize: (size: { width: number; height: number }) => void;
    setCanvasConfig: (canvas: Record<string, unknown>) => void;
    zoomBy: (multiplier: number) => void;
    resetView: () => void;
    fitToWorld: () => void;
    exportPng: (options: { pixelRatio: number }) => Promise<Blob>;
    destroy: () => void;
  };
  spies: CreateStageTestSpies;
}> {
  vi.resetModules();

  let pipeHandleVisible = true;
  let transientOverlaysVisible = true;
  let draftPoints = [{ x: 0, y: 0 }];
  let currentMode = "edit";
  let currentTool = "select";
  const spies: CreateStageTestSpies = {
    stageBatchDraw: vi.fn(),
    stageDestroy: vi.fn(),
    setNodes: vi.fn(),
    setSelection: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
    refreshAgentHighlights: vi.fn(),
    setConnectionPortSelection: vi.fn(),
    setConnectionPortContext: vi.fn(),
    setConnectionPortClarification: vi.fn(),
    setConnectionPortEditTarget: vi.fn(),
    refreshConnectionPortOverlays: vi.fn(),
    clearConnectionPortOverlays: vi.fn(),
    syncConnectionRouteCrossings: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    inputDestroy: vi.fn(),
    inputRestoreSpatial: vi.fn(),
    inputDiscardSpatial: vi.fn(),
    runtimeDestroy: vi.fn(),
    hideGuides: vi.fn(),
    exportPng: vi.fn(async () => new Blob(["png"])),
    pngExporterOptions: null,
    underlayPrepareExport: vi.fn(() => null),
    gridSetViewTransform: vi.fn(),
    transformerRestore: vi.fn(),
    transformerDiscard: vi.fn(),
    transformerDestroy: vi.fn(),
    pipeRestore: vi.fn(),
    pipeDiscard: vi.fn(),
    textFinish: vi.fn(() => ({ pendingPatch: null })),
    textDiscard: vi.fn(),
    textRefreshPosition: vi.fn(),
    pipeDraftClear: vi.fn(() => {
      draftPoints = [];
    }),
    topologyDraftOptions: null,
    viewCalls: [],
    pipeHandleVisible: () => pipeHandleVisible,
    transientOverlaysVisible: () => transientOverlaysVisible,
    modeToolOptions: null,
    selectionOptions: null,
    textEditOptions: null,
    pipeEditOptions: null,
  };

  vi.doMock("../stage/math", () => ({
    getWorldSize: () => ({ width: 640, height: 480 }),
  }));
  vi.doMock("../stage/exportPng", () => ({
    createPngExporter: (options: CapturedPngExporterOptions) => {
      spies.pngExporterOptions = options;
      return { exportPng: spies.exportPng };
    },
  }));
  vi.doMock("../stage/imageCache", () => ({
    createImageCache: () => ({
      pending: () => [],
      getCachedImage: vi.fn(),
      loadHtmlImage: vi.fn(),
      prune: vi.fn(),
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
        isActive: vi.fn(() => false),
        getActiveNodeId: vi.fn(() => null),
        finish: spies.textFinish,
        discard: spies.textDiscard,
        refreshPosition: spies.textRefreshPosition,
      };
    },
  }));
  vi.doMock("../stage/transformerController", () => ({
    attachTransformerHandlers: vi.fn(() => ({
      getActiveTargetIds: vi.fn(() => []),
      restore: spies.transformerRestore,
      discard: spies.transformerDiscard,
      destroy: spies.transformerDestroy,
    })),
  }));

  vi.doMock("../stage/createStage/helpers", () => ({
    normalizeSnappingConfig: (config: Record<string, unknown>) => config,
  }));
  vi.doMock("../stage/createStage/agentHighlights", () => ({
    createAgentHighlights: () => ({
      setHighlights: spies.setAgentHighlights,
      clear: spies.clearAgentHighlights,
      refresh: spies.refreshAgentHighlights,
    }),
  }));
  vi.doMock("../stage/createStage/connectionPortOverlays", () => ({
    createConnectionPortOverlays: () => ({
      setSelection: spies.setConnectionPortSelection,
      setConnectionContext: spies.setConnectionPortContext,
      setClarificationCandidates: spies.setConnectionPortClarification,
      setEditTarget: spies.setConnectionPortEditTarget,
      refresh: spies.refreshConnectionPortOverlays,
      clear: spies.clearConnectionPortOverlays,
    }),
  }));
  vi.doMock("../stage/createStage/connectionRouteCrossings", () => ({
    createConnectionRouteCrossingRenderer: () => ({ sync: spies.syncConnectionRouteCrossings }),
  }));
  vi.doMock("../stage/createStage/input", () => ({
    createInput: () => ({
      updateCursor: vi.fn(),
      restoreSpatialGesture: spies.inputRestoreSpatial,
      discardSpatialGesture: spies.inputDiscardSpatial,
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
        getMode: vi.fn(() => currentMode),
        getTool: vi.fn(() => currentTool),
        requestToolChange: vi.fn(),
        setMode: vi.fn((mode: string) => {
          currentMode = mode;
        }),
        setTool: vi.fn((tool: string) => {
          currentTool = tool;
        }),
        attach: vi.fn(),
      };
    },
  }));
  vi.doMock("../stage/createStage/nodeRefresh", () => ({
    createNodeRefresh: (options: Record<string, () => void>) => ({
      setNodes: (nodes: unknown[]) => {
        options.discardSpatialPreviews?.();
        spies.setNodes(nodes);
      },
      refreshMaterialDependentNodes: () => {
        options.discardRenderBoundPreviews?.();
        spies.refreshMaterialDependentNodes();
      },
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
    createPipeDraft: () => ({
      hasPoints: vi.fn(() => draftPoints.length > 0),
      getPointsWorld: vi.fn(() => draftPoints.map((point) => ({ ...point }))),
      clear: spies.pipeDraftClear,
    }),
  }));
  vi.doMock("../stage/createStage/pipeEdit", () => ({
    createPipeEdit: (options: Record<string, unknown>) => {
      spies.pipeEditOptions = options;
      return {
        syncHandles: vi.fn(),
        applyHandleScale: vi.fn(),
        hasDrag: vi.fn(() => false),
        restoreDrag: spies.pipeRestore,
        discardDrag: spies.pipeDiscard,
        getHandles: vi.fn(() => [
          {
            visible: (next?: boolean) => {
              if (typeof next === "boolean") pipeHandleVisible = next;
              return pipeHandleVisible;
            },
          },
        ]),
      };
    },
  }));
  vi.doMock("../stage/createStage/topologyConnectionDraft", () => ({
    createTopologyConnectionDraft: (options: Record<string, unknown>) => {
      spies.topologyDraftOptions = options;
      return {
        activate: vi.fn(),
        isVisible: vi.fn(() => false),
        refresh: vi.fn(),
        clear: vi.fn(),
      };
    },
  }));
  vi.doMock("../stage/createStage/pipeSnap", () => ({
    createPipeSnap: () => ({}),
  }));
  vi.doMock("../stage/createStage/runtimeDisplay", () => ({
    createRuntimeDisplay: () => ({
      setProcessTrace: vi.fn(),
      setBindingValues: spies.setBindingValues,
      clearStyles: vi.fn(),
      syncMotionState: vi.fn(),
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
        setSelection: (ids: string[]) => {
          spies.setSelection(ids);
          const onSelectionApplied = options.onSelectionApplied as
            | ((selectedNodeIds: readonly string[]) => void)
            | undefined;
          onSelectionApplied?.(ids);
        },
        applySelection: vi.fn(),
        applyTransformerForSelection: vi.fn(),
      };
    },
  }));
  vi.doMock("../stage/createStage/scene", () => ({
    createStageScene: () => {
      const transientGroup = {
        visible: vi.fn((next?: boolean) => {
          if (typeof next === "boolean") transientOverlaysVisible = next;
          return transientOverlaysVisible;
        }),
      };
      return {
        stage: { batchDraw: spies.stageBatchDraw, destroy: spies.stageDestroy },
        content: {},
        gridLayer: { batchDraw: vi.fn() },
        worldLayer: { batchDraw: vi.fn() },
        uiLayer: { visible: vi.fn(), batchDraw: vi.fn() },
        background: { fill: vi.fn(), size: vi.fn() },
        underlayGroup: {},
        grid: {
          shape: { visible: vi.fn() },
          setGrid: vi.fn(),
          setViewTransform: spies.gridSetViewTransform,
        },
        worldGroup: {
          scaleX: vi.fn(() => 1),
        },
        worldBoundsRect: {},
        nodesGroup: {},
        routeCrossingsGroup: {},
        connectionPortOverlaysGroup: transientGroup,
        bindingOverlaysGroup: { ...transientGroup, destroyChildren: vi.fn() },
        agentHighlightsGroup: transientGroup,
        pipeDraftLine: transientGroup,
        topologyConnectionDraftLine: transientGroup,
        selectionRect: {},
        verticalGuideLine: {},
        horizontalGuideLine: {},
        transformer: { listening: vi.fn() },
      };
    },
  }));
  vi.doMock("../stage/createStage/snapGuides", () => ({
    createSnapGuides: () => ({
      hide: spies.hideGuides,
    }),
  }));
  vi.doMock("../stage/createStage/underlay", () => ({
    createCanvasUnderlay: () => ({
      setUnderlay: vi.fn(),
      handleViewportChange: vi.fn(),
      prepareExport: spies.underlayPrepareExport,
      refreshTheme: vi.fn(),
      refreshMessages: vi.fn(),
      destroy: vi.fn(),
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
      setStageSize: vi.fn((size: { width: number; height: number }) => {
        spies.viewCalls.push("set-size");
        return size;
      }),
      setWorldSize: vi.fn((size: { width: number; height: number }) => size),
      clampWorldGroupPosition: vi.fn(() => spies.viewCalls.push("clamp")),
      worldToViewportX: vi.fn((x: number) => x),
      worldToViewportY: vi.fn((y: number) => y),
      clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
      zoomBy: vi.fn(() => spies.viewCalls.push("zoom")),
      resetView: vi.fn(() => spies.viewCalls.push("reset")),
      fitToWorld: vi.fn(() => spies.viewCalls.push("fit")),
    }),
  }));

  const mod = await import("../createStage");
  return {
    createStage: mod.createStage as unknown as (
      container: HTMLDivElement,
      options?: Record<string, unknown>,
    ) => {
      setMode: (mode: string) => void;
      setTool: (tool: string) => void;
      setNodes: (nodes: unknown[]) => void;
      setTopologicalConnections: (connections: unknown[]) => void;
      setSelection: (ids: string[]) => void;
      setConnectionPortContext: (context: { targets: Array<{ nodeId: string }> } | null) => void;
      setConnectionPortClarification: (
        candidates: Array<{ nodeId: string; portId: string; label: string }> | null,
      ) => void;
      setConnectionPortEditTarget: (
        target: { nodeId: string; selectedPortId?: string } | null,
      ) => void;
      setAgentHighlights: (candidates: Array<{ targetId: string; label: string }>) => void;
      clearAgentHighlights: () => void;
      setBindingValues: (values: Record<string, unknown>) => void;
      setUiTheme: (theme: Record<string, string>) => void;
      setUiMessages: (messages: Record<string, unknown>) => void;
      refreshMaterialDependentNodes: () => void;
      cancelActivePreview: () => void;
      setSize: (size: { width: number; height: number }) => void;
      setCanvasConfig: (canvas: Record<string, unknown>) => void;
      zoomBy: (multiplier: number) => void;
      resetView: () => void;
      fitToWorld: () => void;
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
    const onTopologyConnectionCreateCommit = vi.fn();
    const onToolRequest = vi.fn();

    const stage = createStage(container as HTMLDivElement, {
      onSelectionChange,
      onNodeTextPatch,
      onPipeDrawCommit,
      onPipeEditCommit,
      onTopologyConnectionCreateCommit,
      onToolRequest,
    });

    stage.setNodes([]);
    stage.setTopologicalConnections([]);
    stage.setSelection(["n-1"]);
    stage.setConnectionPortContext({ targets: [{ nodeId: "n-1" }] });
    stage.setConnectionPortContext(null);
    stage.setConnectionPortClarification([{ nodeId: "n-2", portId: "outlet", label: "2" }]);
    stage.setConnectionPortClarification(null);
    stage.setConnectionPortEditTarget({ nodeId: "n-1", selectedPortId: "outlet" });
    stage.setConnectionPortEditTarget(null);
    stage.setAgentHighlights([{ targetId: "n-2", label: "2" }]);
    stage.clearAgentHighlights();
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
    expect(spies.setConnectionPortSelection).toHaveBeenCalledWith(["n-1"]);
    expect(spies.setConnectionPortContext).toHaveBeenCalledWith({
      targets: [{ nodeId: "n-1" }],
    });
    expect(spies.setConnectionPortContext).toHaveBeenCalledWith(null);
    expect(spies.setAgentHighlights).toHaveBeenCalledWith([{ targetId: "n-2", label: "2" }]);
    expect(spies.setConnectionPortClarification).toHaveBeenNthCalledWith(1, [
      { nodeId: "n-2", portId: "outlet", label: "2" },
    ]);
    expect(spies.setConnectionPortClarification).toHaveBeenNthCalledWith(2, null);
    expect(spies.setConnectionPortClarification).toHaveBeenCalledTimes(2);
    expect(spies.setConnectionPortEditTarget).toHaveBeenNthCalledWith(1, {
      nodeId: "n-1",
      selectedPortId: "outlet",
    });
    expect(spies.setConnectionPortEditTarget).toHaveBeenNthCalledWith(2, null);
    expect(spies.clearAgentHighlights).toHaveBeenCalledTimes(1);
    expect(spies.refreshConnectionPortOverlays).toHaveBeenCalled();
    expect(spies.syncConnectionRouteCrossings).toHaveBeenCalledTimes(2);
    expect(spies.clearConnectionPortOverlays).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).not.toHaveBeenCalled();
    expect(spies.setBindingValues).toHaveBeenCalledWith({ "device-1:temp": 25 });
    expect(spies.setUiTheme).toHaveBeenCalledTimes(1);
    expect(spies.setUiMessages).toHaveBeenCalledTimes(1);
    expect(spies.refreshMaterialDependentNodes).toHaveBeenCalledTimes(1);
    expect(spies.exportPng).toHaveBeenCalledWith({ pixelRatio: 2 });
    expect(spies.runtimeDestroy).toHaveBeenCalledTimes(1);
    expect(spies.inputDestroy).toHaveBeenCalledTimes(1);
    expect(spies.hideGuides).toHaveBeenCalled();
    expect(spies.stageDestroy).toHaveBeenCalledTimes(1);

    expect(spies.modeToolOptions?.onToolRequest).toBe(onToolRequest);
    expect(spies.modeToolOptions?.onPipeDrawCommit).toBe(onPipeDrawCommit);
    expect(spies.selectionOptions?.onSelectionChange).toBe(onSelectionChange);
    expect(spies.textEditOptions?.onNodeTextPatch).toBe(onNodeTextPatch);
    expect(spies.pipeEditOptions?.onCommit).toBe(onPipeEditCommit);
    expect(spies.topologyDraftOptions?.onCommit).toBe(onTopologyConnectionCreateCommit);
  });

  it("组合 public restore、canonical discard 与 destroy owner lifecycle", async () => {
    const { createStage, spies } = await setupCreateStageModule();
    const stage = createStage(document.createElement("div"));

    stage.cancelActivePreview();
    expect(spies.inputRestoreSpatial).toHaveBeenCalledTimes(1);
    expect(spies.transformerRestore).toHaveBeenCalledTimes(1);
    expect(spies.pipeRestore).toHaveBeenCalledTimes(1);
    expect(spies.pipeDraftClear).toHaveBeenCalledTimes(1);
    expect(spies.textFinish).toHaveBeenCalledWith({ commit: false });

    stage.setNodes([]);
    expect(spies.inputDiscardSpatial).toHaveBeenCalledTimes(1);
    expect(spies.transformerDiscard).toHaveBeenCalledTimes(1);
    expect(spies.pipeDiscard).toHaveBeenCalledTimes(1);
    expect(spies.textDiscard).not.toHaveBeenCalled();

    stage.refreshMaterialDependentNodes();
    expect(spies.inputDiscardSpatial).toHaveBeenCalledTimes(2);
    expect(spies.transformerDiscard).toHaveBeenCalledTimes(2);
    expect(spies.pipeDiscard).toHaveBeenCalledTimes(2);
    expect(spies.textDiscard).toHaveBeenCalledTimes(1);

    stage.destroy();
    expect(spies.transformerDestroy).toHaveBeenCalledTimes(1);
    expect(spies.inputDestroy).toHaveBeenCalledTimes(1);
    expect(spies.runtimeDestroy).toHaveBeenCalledTimes(1);
    expect(spies.stageDestroy).toHaveBeenCalledTimes(1);

    stage.destroy();
    expect(spies.transformerDestroy).toHaveBeenCalledTimes(1);
    expect(spies.stageDestroy).toHaveBeenCalledTimes(1);
  });

  it("工具或模式终止会话后，迟到与重入 target 不能在 readonly stage 复活", async () => {
    const { createStage, spies } = await setupCreateStageModule();
    const intents: unknown[] = [];
    const stage = createStage(document.createElement("div"), {
      onConnectionPortEditIntent: (intent: unknown) => {
        intents.push(intent);
        stage.setConnectionPortEditTarget({ nodeId: "stale", selectedPortId: "port" });
      },
    });

    stage.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "outlet" });
    stage.setTool("draw_pipe");

    expect(intents).toEqual([{ kind: "exit", nodeId: "device", reason: "tool-change" }]);
    expect(spies.setConnectionPortEditTarget).toHaveBeenLastCalledWith(null);

    stage.setMode("display");
    stage.setConnectionPortEditTarget({ nodeId: "late", selectedPortId: "port" });
    expect(spies.setConnectionPortEditTarget).toHaveBeenLastCalledWith(null);
  });

  it("fresh destroy 先取消所有 active previews，再按 owner lifecycle 幂等销毁", async () => {
    const { createStage, spies } = await setupCreateStageModule();
    const stage = createStage(document.createElement("div"));
    const order: string[] = [];

    spies.inputRestoreSpatial.mockImplementation(() => order.push("restore-input"));
    spies.transformerRestore.mockImplementation(() => order.push("restore-transformer"));
    spies.pipeRestore.mockImplementation(() => order.push("restore-pipe"));
    spies.pipeDraftClear.mockImplementation(() => order.push("clear-pipe-draft"));
    spies.textFinish.mockImplementation(() => {
      order.push("cancel-text");
    });
    spies.transformerDestroy.mockImplementation(() => order.push("destroy-transformer"));
    spies.inputDestroy.mockImplementation(() => order.push("destroy-input"));
    spies.runtimeDestroy.mockImplementation(() => order.push("destroy-runtime"));
    spies.stageDestroy.mockImplementation(() => order.push("destroy-stage"));

    stage.destroy();

    expect(order).toEqual([
      "restore-input",
      "restore-transformer",
      "restore-pipe",
      "clear-pipe-draft",
      "cancel-text",
      "destroy-transformer",
      "destroy-input",
      "destroy-runtime",
      "destroy-stage",
    ]);
    expect(spies.textFinish).toHaveBeenCalledWith({ commit: false });

    stage.destroy();

    expect(order).toHaveLength(9);
    expect(spies.inputRestoreSpatial).toHaveBeenCalledTimes(1);
    expect(spies.transformerRestore).toHaveBeenCalledTimes(1);
    expect(spies.pipeRestore).toHaveBeenCalledTimes(1);
    expect(spies.pipeDraftClear).toHaveBeenCalledTimes(1);
    expect(spies.textFinish).toHaveBeenCalledTimes(1);
    expect(spies.transformerDestroy).toHaveBeenCalledTimes(1);
    expect(spies.inputDestroy).toHaveBeenCalledTimes(1);
    expect(spies.runtimeDestroy).toHaveBeenCalledTimes(1);
    expect(spies.stageDestroy).toHaveBeenCalledTimes(1);
  });

  it("所有 public view changes 都在 mapping 前 restore、之后 refresh text", async () => {
    const { createStage, spies } = await setupCreateStageModule();
    const stage = createStage(document.createElement("div"));
    spies.inputRestoreSpatial.mockImplementation(() => spies.viewCalls.push("restore"));
    spies.textRefreshPosition.mockImplementation(() => spies.viewCalls.push("refresh-text"));
    spies.viewCalls.length = 0;

    stage.setSize({ width: 900, height: 700 });
    expect(spies.viewCalls[0]).toBe("restore");
    expect(spies.viewCalls.at(-1)).toBe("refresh-text");

    spies.viewCalls.length = 0;
    stage.setCanvasConfig({
      sizeMode: "fit",
      fixedSize: { width: 900, height: 700 },
      backgroundColor: "#ffffff",
      grid: { enabled: false, size: 20, color: "#dddddd", opacity: 1, strokeWidth: 1 },
    });
    expect(spies.viewCalls[0]).toBe("restore");
    expect(spies.viewCalls.at(-1)).toBe("refresh-text");
    expect(spies.syncConnectionRouteCrossings).toHaveBeenCalledTimes(1);

    for (const invoke of [
      () => stage.zoomBy(1.1),
      () => stage.resetView(),
      () => stage.fitToWorld(),
    ]) {
      spies.viewCalls.length = 0;
      invoke();
      expect(spies.viewCalls[0]).toBe("restore");
      expect(spies.viewCalls.at(-1)).toBe("refresh-text");
    }
  });

  it("将瞬态覆盖层、网格视图同步与底图导出准备接入 pngExporter", async () => {
    const { createStage, spies } = await setupCreateStageModule();
    const stage = createStage(document.createElement("div"));

    const getTransientHiddenNodes = spies.pngExporterOptions?.getTransientHiddenNodes;
    expect(typeof getTransientHiddenNodes).toBe("function");
    expect(spies.pngExporterOptions?.setGridViewTransform).toBe(spies.gridSetViewTransform);
    expect(spies.pngExporterOptions?.prepareUnderlayExport).toBe(spies.underlayPrepareExport);

    const hiddenNodes = getTransientHiddenNodes?.() ?? [];
    expect(hiddenNodes.length).toBeGreaterThanOrEqual(5);
    for (const node of hiddenNodes) node.visible(false);
    expect(spies.pipeHandleVisible()).toBe(false);
    expect(spies.transientOverlaysVisible()).toBe(false);
    for (const node of hiddenNodes) node.visible(true);
    expect(spies.pipeHandleVisible()).toBe(true);
    expect(spies.transientOverlaysVisible()).toBe(true);

    await expect(stage.exportPng({ pixelRatio: 2 })).resolves.toBeInstanceOf(Blob);
    expect(spies.exportPng).toHaveBeenCalledWith({ pixelRatio: 2 });
  });
});
