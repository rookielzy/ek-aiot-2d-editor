import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../utils/download", () => {
  return {
    downloadBlob: vi.fn(),
    downloadJson: vi.fn(),
  };
});

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import {
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createDefaultCanvasConfig,
  createStage,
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
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createDoc(nodes: NodeInstance[] = []): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes,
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
    setSelection: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    exportPng: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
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
  vi.mocked(downloadBlob).mockReset();
  vi.mocked(downloadJson).mockReset();
});

describe("ReactEditorShell toolbar, hotkeys and export flows", () => {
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

    await click(buttonByText(container, "导出 PNG"));
    await flushPromises();

    expect(stage.exportPng).toHaveBeenCalledWith({ pixelRatio: 2 });
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("已导出 PNG");

    await act(async () => {
      root.unmount();
    });
    expect(onStageHandleChange).toHaveBeenLastCalledWith(null);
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
    expect(getPngBlob).toHaveBeenCalledWith(3);
    expect(exportButton.disabled).toBe(true);

    await act(async () => {
      resolveExport(new Blob(["png"]));
    });
    await flushPromises();
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(exportButton.disabled).toBe(false);

    getPngBlob.mockRejectedValueOnce(new Error("x".repeat(240)));
    await click(exportButton);
    await flushPromises();
    const feedback = container.querySelector(".ek-editor-react__toolbar-feedback");
    expect(feedback?.textContent?.startsWith("导出失败: ")).toBe(true);
    expect(feedback?.textContent?.length).toBeLessThanOrEqual(160);

    await click(buttonByText(container, "放大"));
    expect(container.textContent).toContain("画布未就绪");
  });

  it("useEditorHotkeys 使用 core resolver 结果并通过 controller dispatcher 执行，且清理 window listener", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    controller.actions.setSelectedNodeIds(["n1"]);
    controller.actions.copySelectedNodes();

    const executeSpy = vi.spyOn(controller.actions, "executeHotkeyAction");

    function HotkeyProbe() {
      useEditorHotkeys();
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
    expect(executeSpy).toHaveBeenLastCalledWith({ kind: "copy-selected" });

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, shiftKey: true }),
      );
    });
    expect(executeSpy).toHaveBeenLastCalledWith({ kind: "nudge", dx: 5, dy: 0 });

    const input = document.createElement("input");
    document.body.appendChild(input);
    const beforeEditableTarget = executeSpy.mock.calls.length;
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    });
    expect(executeSpy).toHaveBeenCalledTimes(beforeEditableTarget);

    vi.spyOn(window, "getSelection").mockReturnValue({
      toString: () => "selected text",
    } as Selection);
    const beforeTextSelection = executeSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "c", ctrlKey: true }));
    });
    expect(executeSpy).toHaveBeenCalledTimes(beforeTextSelection);

    await act(async () => {
      root.unmount();
    });
    const beforeCleanup = executeSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    });
    expect(executeSpy).toHaveBeenCalledTimes(beforeCleanup);
  });

  it("hotkeys=false 和非 edit mode 都不会执行编辑快捷键", async () => {
    const controller = createEditorController({
      initialMode: EditorMode.DISPLAY,
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    controller.actions.setSelectedNodeIds(["n1"]);
    const executeSpy = vi.spyOn(controller.actions, "executeHotkeyAction");

    await render(<ReactEditorShell controller={controller} hotkeys={false} />);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    });

    expect(executeSpy).not.toHaveBeenCalled();
  });
});
