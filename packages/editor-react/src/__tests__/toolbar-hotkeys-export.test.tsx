import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import {
  documentImportFixture,
  importVersions,
} from "../../../../test-support/documentImportFixture";
import { StrictMode, act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../utils/download", () => {
  return {
    downloadBlob: vi.fn(),
    downloadJson: vi.fn(),
  };
});

vi.mock("../components/MaterialPanel", () => ({ MaterialPanel: () => null }));
vi.mock("../components/RightSidebar", () => ({ RightSidebar: () => null }));
vi.mock("../components/dataSources/DataSourcesPanel", () => ({ DataSourcesPanel: () => null }));

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
    createWindowHotkeysController: vi.fn((options) =>
      actual.createWindowHotkeysController(options),
    ),
  };
});

import {
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  createSetGridSizeCommand,
  createStage,
  createWindowHotkeysController,
  type EditorDocument,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { ReactEditorShell } from "../ReactEditorShell";
import { EditorToolbar } from "../components/EditorToolbar";
import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { useEditorHotkeys } from "../hooks/useEditorHotkeys";
import { downloadBlob, downloadJson } from "../utils/download";

function createRectNode(params: { id: string; x?: number; y?: number }): NodeInstance {
  return {
    id: params.id,
    type: "rect",
    name: "Rect",
    visual: {
      x: params.x ?? 0,
      y: params.y ?? 0,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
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

function createDoc(nodes: NodeInstance[] = []): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes,
    dataSources: createEmptyDataSources(),
  };
}

function createMockStageHandle(): StageHandle {
  return {
    stage: {} as StageHandle["stage"],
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
    clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    exportPng: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
    cancelActivePreview: vi.fn(),
    destroy: vi.fn(),
  };
}

async function render(ui: ReactNode): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(ui);
  });

  return { container, root };
}

async function click(element: Element | null): Promise<void> {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Missing clickable element");
  }

  await act(async () => {
    element.click();
  });
}

function buttonByText(container: ParentNode, text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent === text,
  );
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`Missing button: ${text}`);
  }
  return button;
}

async function flushPromises(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());
  vi.mocked(createWindowHotkeysController).mockClear();
  vi.mocked(downloadBlob).mockReset();
  vi.mocked(downloadJson).mockReset();
});

describe("ReactEditorShell toolbar, hotkeys and export flows", () => {
  it("exports a saved scenario without seeking the active player", async () => {
    const doc = createDoc([createRectNode({ id: "n1" })]);
    doc.canvas.motion = {
      purpose: "process",
      scenarios: [{ name: "Pump", frames: [{ at: 0, inputs: [] }] }],
    };
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);
    const { container, root } = await render(
      <ReactEditorShell initialDocument={doc} locale="en-US" />,
    );
    const source = container.querySelector<HTMLSelectElement>('[aria-label="PNG source"]')!;
    await act(async () => {
      source.value = "simulation:Pump";
      source.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(buttonByText(container, "Export PNG"));
    await flushPromises();
    expect(stage.exportPng).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "simulation",
        at: 0,
        frames: [expect.objectContaining({ at: 0 })],
      }),
    );
    expect(stage.seekSimulation).not.toHaveBeenCalled();
    expect(downloadBlob).toHaveBeenCalledWith(
      expect.stringContaining("simulation-0ms.png"),
      expect.any(Blob),
    );
    const format = container.querySelector<HTMLSelectElement>('[aria-label="Export format"]')!;
    await act(async () => {
      format.value = "mp4";
      format.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector('[aria-label="Transparent background"]')).toBeNull();
    expect(container.textContent).toContain("sensitive");
    await click(buttonByText(container, "Export animation"));
    await vi.waitFor(() => expect(container.textContent).toContain("PNG ZIP / GIF"));
    await act(async () => {
      format.value = "zip";
      format.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(buttonByText(container, "Export animation"));
    await vi.waitFor(() =>
      expect(downloadBlob).toHaveBeenCalledWith(expect.stringContaining(".zip"), expect.any(Blob)),
    );
    expect(stage.exportPng).toHaveBeenLastCalledWith(
      expect.objectContaining({ source: "simulation", at: 900 }),
    );
    expect(stage.seekSimulation).not.toHaveBeenCalled();
    await act(async () => {
      format.value = "mp4";
      format.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      root.render(
        <ReactEditorShell initialDocument={doc} locale="en-US" mode={EditorMode.DISPLAY} />,
      );
    });
    expect(container.querySelector('[aria-label="Export format"]')).toBeNull();
    await act(async () => root.unmount());
  });
  it("warns English viewers about live readings before and after exporting the frame", async () => {
    const { container, root } = await render(<ReactEditorShell locale="en-US" />);
    const button = buttonByText(container, "Export PNG");
    expect(button.title).toContain("live readings");
    await click(button);
    await flushPromises();
    expect(container.querySelector('[role="status"]')?.textContent).toContain("live readings");
    await act(async () => root.unmount());
  });

  it("组合 controller provider、toolbar、CanvasHost，并通过 StageHandle 执行视图和 PNG 命令", async () => {
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);

    const onStageHandleChange = vi.fn();
    const { container, root } = await render(
      <ReactEditorShell
        initialDocument={createDoc([createRectNode({ id: "n1" })])}
        onStageHandleChange={onStageHandleChange}
      />,
    );

    expect(container.textContent).toContain("2D Editor");
    expect(container.querySelector(".ek-editor-react-canvas-host")).not.toBeNull();
    expect(onStageHandleChange).toHaveBeenCalledWith(stage);

    await click(buttonByText(container, "放大"));
    await click(buttonByText(container, "缩小"));
    await click(buttonByText(container, "重置视角"));
    await click(buttonByText(container, "适配画布"));

    expect(stage.zoomBy).toHaveBeenCalledWith(1.05);
    expect(stage.zoomBy).toHaveBeenCalledWith(1 / 1.05);
    expect(stage.resetView).toHaveBeenCalledTimes(1);
    expect(stage.fitToWorld).toHaveBeenCalledTimes(1);

    expect(buttonByText(container, "导出 PNG").title).toContain("当前帧可能包含真实读数");
    await click(buttonByText(container, "导出 PNG"));
    await flushPromises();

    expect(stage.exportPng).toHaveBeenCalledWith(
      expect.objectContaining({ pixelRatio: 2, source: "current" }),
    );
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("已导出 PNG");

    await act(async () => {
      root.unmount();
    });
    expect(onStageHandleChange).toHaveBeenLastCalledWith(null);
  });

  it("owned controller 在 Strict Mode 中保持有效单实例，initial props 只参与首次构造并转发最新 callback", async () => {
    const firstCallback = vi.fn();
    const latestCallback = vi.fn();
    const firstDocument = createDoc([createRectNode({ id: "first" })]);
    const replacementDocument = createDoc([
      createRectNode({ id: "second" }),
      createRectNode({ id: "third" }),
    ]);
    const { container, root } = await render(
      <StrictMode>
        <ReactEditorShell
          initialDocument={firstDocument}
          initialSession={{ activeTool: EditorTool.DRAW_PIPE }}
          onDocumentChange={firstCallback}
        />
      </StrictMode>,
    );

    expect(container.textContent).toContain("图元: 1");
    expect(buttonByText(container, "管道").getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      root.render(
        <StrictMode>
          <ReactEditorShell
            initialDocument={replacementDocument}
            initialSession={{ activeTool: EditorTool.SELECT }}
            onDocumentChange={latestCallback}
          />
        </StrictMode>,
      );
    });

    expect(container.textContent).toContain("图元: 1");
    expect(buttonByText(container, "管道").getAttribute("aria-pressed")).toBe("true");

    const input = container.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("Missing import input");
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File([JSON.stringify(createDoc())], "replacement.json")],
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushPromises();

    expect(firstCallback).not.toHaveBeenCalled();
    expect(latestCallback).toHaveBeenCalledTimes(1);
    expect(latestCallback.mock.calls[0]?.[0]).toMatchObject({
      kind: "command",
      operation: "execute",
      commandType: "document.replace",
      document: { nodes: [] },
    });

    await act(async () => root.unmount());
  });

  it("external controller 始终转发当前 event callback，swap 与 unmount 会清理旧订阅", async () => {
    const firstController = createEditorController({ initialDocument: createDoc() });
    const secondController = createEditorController({ initialDocument: createDoc() });
    const firstCallback = vi.fn();
    const latestCallback = vi.fn();
    const { root } = await render(
      <ReactEditorShell
        controller={firstController}
        initialDocument={createDoc([createRectNode({ id: "ignored" })])}
        mode={EditorMode.EDIT}
        bindingValues={{}}
        materials={[]}
        onDocumentChange={firstCallback}
      />,
    );
    expect(firstController.getSnapshot().document.nodes).toHaveLength(0);
    const snapshotListener = vi.fn();
    const unsubscribeSnapshot = firstController.subscribe(snapshotListener);
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={firstController}
          mode={EditorMode.EDIT}
          bindingValues={{}}
          materials={[]}
          onDocumentChange={firstCallback}
        />,
      );
    });
    expect(snapshotListener).not.toHaveBeenCalled();
    unsubscribeSnapshot();

    await act(async () => {
      firstController.actions.execute(createSetGridSizeCommand(30));
    });
    expect(firstCallback).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "command", operation: "execute", revision: 1 }),
    );

    await act(async () => {
      root.render(
        <ReactEditorShell controller={firstController} onDocumentChange={latestCallback} />,
      );
    });
    await act(async () => {
      firstController.actions.undo();
    });
    expect(firstCallback).toHaveBeenCalledTimes(1);
    expect(latestCallback).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "command", operation: "undo", revision: 2 }),
    );

    await act(async () => {
      root.render(
        <ReactEditorShell controller={secondController} onDocumentChange={latestCallback} />,
      );
    });
    await act(async () => {
      firstController.actions.redo();
      secondController.resetDocument(createDoc([createRectNode({ id: "reset" })]), {
        lifecycleType: "reset",
        reason: "host-project-change",
      });
    });
    expect(latestCallback).toHaveBeenCalledTimes(2);
    expect(latestCallback).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: "lifecycle",
        lifecycleType: "reset",
        reason: "host-project-change",
      }),
    );

    await act(async () => root.unmount());
    secondController.actions.execute(createSetGridSizeCommand(31));
    expect(latestCallback).toHaveBeenCalledTimes(2);
  });

  it("toolbar 编辑按钮走 controller actions，并按 capability 禁用不可用动作", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    controller.actions.setSelectedNodeIds(["n1"]);

    const setToolSpy = vi.spyOn(controller.actions, "setActiveTool");
    const copySpy = vi.spyOn(controller.actions, "copySelectedNodes");
    const pasteSpy = vi.spyOn(controller.actions, "pasteClipboard");
    const deleteSpy = vi.spyOn(controller.actions, "deleteSelectedNodes");
    const undoSpy = vi.spyOn(controller.actions, "undo");

    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <EditorToolbar
          getPngBlob={vi.fn(async () => new Blob())}
          zoomBy={vi.fn()}
          resetView={vi.fn()}
          fitToWorld={vi.fn()}
        />
      </EditorControllerProvider>,
    );

    await click(buttonByText(container, "复制"));
    await click(buttonByText(container, "粘贴"));
    await click(buttonByText(container, "删除"));

    expect(copySpy).toHaveBeenCalledTimes(1);
    expect(pasteSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledTimes(1);

    expect(buttonByText(container, "撤销").disabled).toBe(false);
    await click(buttonByText(container, "撤销"));
    expect(undoSpy).toHaveBeenCalledTimes(1);

    await click(buttonByText(container, "管道"));
    expect(setToolSpy).toHaveBeenCalledWith(EditorTool.DRAW_PIPE);
    expect(buttonByText(container, "管道").getAttribute("aria-pressed")).toBe("true");

    await click(buttonByText(container, "拓扑连接"));
    expect(setToolSpy).toHaveBeenCalledWith(EditorTool.CONNECT_TOPOLOGY);
    expect(buttonByText(container, "拓扑连接").getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).toContain("从可用出口开始");
  });

  it("display mode 隐藏编辑组，但保留视图和 PNG 控制", async () => {
    const controller = createEditorController({ initialMode: EditorMode.DISPLAY });
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <EditorToolbar
          getPngBlob={vi.fn(async () => new Blob())}
          zoomBy={vi.fn()}
          resetView={vi.fn()}
          fitToWorld={vi.fn()}
        />
      </EditorControllerProvider>,
    );

    expect(container.textContent).not.toContain("复制");
    expect(container.textContent).not.toContain("导入 JSON");
    expect(container.textContent).toContain("放大");
    expect(container.textContent).toContain("导出 PNG");
  });

  it("JSON export/import 通过 controller 文档 API 和 core parse，并保留取消/失败反馈", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    const importSpy = vi.spyOn(controller, "importDocument");
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);

    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <EditorToolbar
          getPngBlob={vi.fn(async () => new Blob())}
          zoomBy={vi.fn()}
          resetView={vi.fn()}
          fitToWorld={vi.fn()}
        />
      </EditorControllerProvider>,
    );

    await act(async () => {
      buttonByText(container, "文档").dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(buttonByText(container, "导出工程包")).toBeTruthy();
    await click(buttonByText(container, "导出 JSON"));
    expect(downloadJson).toHaveBeenCalledTimes(1);
    expect(vi.mocked(downloadJson).mock.calls[0]?.[1]).toContain('\n  "schemaVersion"');
    expect(container.textContent).toContain("已导出 JSON");

    const input = container.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("Missing import input");

    const validFile = new File([JSON.stringify(createDoc())], "doc.json", {
      type: "application/json",
    });
    Object.defineProperty(input, "files", { configurable: true, value: [validFile] });

    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushPromises();

    expect(confirmSpy).toHaveBeenCalledWith("导入会覆盖当前画布与节点，是否继续？");
    expect(importSpy).toHaveBeenCalledTimes(1);
    expect(importSpy.mock.results[0]?.value).toMatchObject({ status: "changed" });
    expect(input.value).toBe("");
    expect(container.textContent).toContain("导入成功");

    confirmSpy.mockReturnValue(false);
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File([JSON.stringify(createDoc())], "doc.json")],
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushPromises();
    expect(importSpy).toHaveBeenCalledTimes(1);

    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File(["not json"], "bad.json")],
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushPromises();
    expect(container.textContent).toContain("导入失败");
    expect(importSpy).toHaveBeenCalledTimes(1);

    importSpy.mockReturnValueOnce({
      status: "failed",
      reason: "invalid-document",
      message: "document rejected",
    });
    confirmSpy.mockReturnValue(true);
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File([JSON.stringify(createDoc())], "rejected.json")],
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushPromises();
    expect(importSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("document rejected");
  });

  it("PNG 比例、pending 状态、失败反馈和视图错误都有有界 UI 反馈", async () => {
    let resolveExport: (blob: Blob) => void = () => {};
    const getPngBlob = vi.fn(
      () =>
        new Promise<Blob>((resolve) => {
          resolveExport = resolve;
        }),
    );
    const zoomBy = vi.fn(() => {
      throw new Error("画布未就绪");
    });

    const { container } = await render(
      <EditorControllerProvider controller={createEditorController()}>
        <EditorToolbar
          getPngBlob={getPngBlob}
          zoomBy={zoomBy}
          resetView={vi.fn()}
          fitToWorld={vi.fn()}
        />
      </EditorControllerProvider>,
    );

    const ratioSelect = container.querySelector("select");
    if (!(ratioSelect instanceof HTMLSelectElement)) throw new Error("Missing ratio select");

    await act(async () => {
      ratioSelect.value = "3";
      ratioSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const exportButton = buttonByText(container, "导出 PNG");
    await click(exportButton);
    expect(getPngBlob).toHaveBeenCalledWith(3, expect.objectContaining({ source: "current" }));
    expect(exportButton.disabled).toBe(true);

    await act(async () => {
      resolveExport(new Blob(["png"]));
    });
    await flushPromises();
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(exportButton.disabled).toBe(false);

    const source = container.querySelector<HTMLSelectElement>('[aria-label="PNG 来源"]')!;
    await act(async () => {
      source.value = "design";
      source.dispatchEvent(new Event("change", { bubbles: true }));
      container.querySelector<HTMLInputElement>('[aria-label="透明背景"]')!.click();
    });
    await click(exportButton);
    expect(getPngBlob).toHaveBeenLastCalledWith(
      3,
      expect.objectContaining({ source: "design", transparent: true }),
    );
    await click(buttonByText(container, "取消导出"));
    await act(async () => resolveExport(new Blob(["late"])));
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    getPngBlob.mockRejectedValueOnce(new Error("x".repeat(240)));
    await click(exportButton);
    await flushPromises();
    const feedback = container.querySelector(".ek-editor-react__toolbar-feedback");
    expect(feedback?.textContent?.startsWith("导出失败: ")).toBe(true);
    expect(feedback?.textContent?.length).toBeLessThanOrEqual(160);

    await click(buttonByText(container, "放大"));
    expect(container.textContent).toContain("画布未就绪");
  });

  it("useEditorHotkeys 只创建一个 core window controller，并通过 live getters dispatch 与 cleanup", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    controller.actions.setSelectedNodeIds(["n1"]);
    controller.actions.copySelectedNodes();

    const dispatchSpy = vi.spyOn(controller.actions, "dispatchHotkeyAction");

    function HotkeyProbe({ enabled = true }: { enabled?: boolean }) {
      useEditorHotkeys({ enabled });
      return null;
    }

    const { root } = await render(
      <EditorControllerProvider controller={controller}>
        <HotkeyProbe />
      </EditorControllerProvider>,
    );

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "c", ctrlKey: true }));
    });
    expect(createWindowHotkeysController).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenLastCalledWith({ kind: "copy-selected" });

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, shiftKey: true }),
      );
    });
    expect(dispatchSpy).toHaveBeenLastCalledWith({ kind: "nudge", dx: 5, dy: 0 });

    const input = document.createElement("input");
    document.body.appendChild(input);
    const beforeEditableTarget = dispatchSpy.mock.calls.length;
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    });
    expect(dispatchSpy).toHaveBeenCalledTimes(beforeEditableTarget);

    vi.spyOn(window, "getSelection").mockReturnValue({
      toString: () => "selected text",
    } as Selection);
    const beforeTextSelection = dispatchSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "c", ctrlKey: true }));
    });
    expect(dispatchSpy).toHaveBeenCalledTimes(beforeTextSelection);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <HotkeyProbe enabled={false} />
        </EditorControllerProvider>,
      );
    });
    const beforeDisabled = dispatchSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    });
    expect(dispatchSpy).toHaveBeenCalledTimes(beforeDisabled);

    const replacementController = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "replacement" })]),
    });
    replacementController.actions.setSelectedNodeIds(["replacement"]);
    const replacementDispatchSpy = vi.spyOn(replacementController.actions, "dispatchHotkeyAction");
    await act(async () => {
      root.render(
        <EditorControllerProvider controller={replacementController}>
          <HotkeyProbe />
        </EditorControllerProvider>,
      );
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    });
    expect(createWindowHotkeysController).toHaveBeenCalledTimes(1);
    expect(replacementDispatchSpy).toHaveBeenLastCalledWith({ kind: "delete-selected" });

    await act(async () => {
      root.unmount();
    });
    const beforeCleanup = dispatchSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    });
    expect(dispatchSpy).toHaveBeenCalledTimes(beforeCleanup);
  });

  it("hotkeys=false 和非 edit mode 都不会执行编辑快捷键", async () => {
    const controller = createEditorController({
      initialMode: EditorMode.DISPLAY,
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    controller.actions.setSelectedNodeIds(["n1"]);
    const dispatchSpy = vi.spyOn(controller.actions, "dispatchHotkeyAction");

    await render(<ReactEditorShell controller={controller} hotkeys={false} />);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    });

    expect(dispatchSpy).not.toHaveBeenCalled();
  });
});

it.each(importVersions)(
  "public shell imports v%s and exports real clipboard/history edits",
  async (version) => {
    const controller = createEditorController({ initialDocument: createDoc() });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { container, root } = await render(
      <ReactEditorShell
        controller={controller}
        messages={{ feedback: { exportJsonFailedFallback: "JSON download failed" } }}
      />,
    );
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const doc = createDoc([createRectNode({ id: "imported" })]);
    const { json, selectedId } = documentImportFixture(version, doc);
    const load = async (text: string) => {
      Object.defineProperty(input, "files", {
        configurable: true,
        value: [new File([text], "doc.json")],
      });
      await act(async () => {
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await flushPromises();
    };
    try {
      await load(json);
      await load(json);
      expect(container.querySelector('[role="status"]')?.textContent).toContain("导入成功");
      expect(controller.exportDocument().schemaVersion).toBe(EditorSchemaVersion);
      expect(controller.exportDocument().topologicalConnections).toEqual([]);
      expect(buttonByText(container, "复制").disabled).toBe(true);
      const unavailable = container.querySelector<HTMLElement>(
        '[role="note"][aria-label="请先选择图元"]',
      )!;
      await act(async () => unavailable.focus());
      expect(document.activeElement).toBe(unavailable);
      await act(async () => {
        controller.actions.setSelectedNodeIds([selectedId]);
      });
      await click(buttonByText(container, "复制"));
      expect(buttonByText(container, "粘贴").disabled).toBe(false);
      await click(buttonByText(container, "粘贴"));
      expect(controller.exportDocument().nodes).toHaveLength(2);
      await click(buttonByText(container, "撤销"));
      expect(controller.exportDocument().nodes).toHaveLength(1);
      await click(buttonByText(container, "重做"));
      expect(controller.exportDocument().nodes).toHaveLength(2);
      await act(async () => {
        controller.actions.setSelectedNodeIds([selectedId]);
      });
      await click(buttonByText(container, "删除"));
      expect(controller.exportDocument().nodes).toHaveLength(1);
      await click(buttonByText(container, "撤销"));
      const edited = controller.exportDocument();
      await act(async () => {
        buttonByText(container, "文档").dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      });
      await click(buttonByText(container, "导出 JSON"));
      expect(JSON.parse(vi.mocked(downloadJson).mock.lastCall![1])).toEqual(edited);
      if (version === 6) {
        await act(async () => {
          buttonByText(container, "文档").dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
          );
        });
        await click(buttonByText(container, "导出工程包"));
        const [name, data] = vi.mocked(downloadJson).mock.lastCall!;
        expect(name).toMatch(/\.ekproject$/);
        expect(JSON.parse(data).document).toEqual(edited);
        const project = container.querySelector<HTMLInputElement>('input[accept=".ekproject"]')!;
        const dispatch = async (text: string) => {
          Object.defineProperty(project, "files", {
            configurable: true,
            value: [{ text: async () => text }],
          });
          project.dispatchEvent(new Event("change", { bubbles: true }));
          await new Promise((resolve) => setTimeout(resolve, 0));
        };
        await load(json);
        await act(() => dispatch(data));
        expect(controller.exportDocument()).toEqual(edited);
      }

      vi.mocked(downloadJson).mockImplementationOnce(() => {
        throw new Error("Download unavailable");
      });
      await act(async () => {
        buttonByText(container, "文档").dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      });
      await click(buttonByText(container, "导出 JSON"));
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "JSON download failed: Download unavailable",
      );
      await load("bad json");
      expect(controller.exportDocument()).toEqual(edited);
      expect(container.querySelector('[role="alert"]')?.textContent).toContain("导入失败");
      await load(JSON.stringify({ ...doc, schemaVersion: 7 }));
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "Unsupported schemaVersion: 7",
      );
      expect(controller.exportDocument()).toEqual(edited);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.restoreAllMocks();
    }
  },
);
