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
    createWindowHotkeysController: vi.fn((options) =>
      actual.createWindowHotkeysController(options),
    ),
  };
});

import {
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createStage,
  createWindowHotkeysController,
  type EditorDocument,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";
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
    topologicalConnections: [],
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
    setTopologicalConnections: vi.fn(),
    setSelection: vi.fn(),
    setConnectionPortContext: vi.fn(),
    setConnectionPortClarification: vi.fn(),
    setConnectionPortEditTarget: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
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

beforeEach(() => {
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());
  vi.mocked(createWindowHotkeysController).mockClear();
  vi.mocked(downloadBlob).mockReset();
  vi.mocked(downloadJson).mockReset();
});

describe("ReactEditorShell layout, theme and canvas bridge", () => {
  it("selects the loaded document and keeps shell state out of it", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    const before = controller.getSnapshot().document;
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);
    const { container, root } = await render(
      <ReactEditorShell controller={controller} theme="dark" accentColor="#087e72" />,
    );
    const options = vi.mocked(createStage).mock.calls.at(-1)?.[1];
    await act(async () => {
      options?.onSelectionChange?.(["n1"]);
    });
    expect(controller.getSnapshot().selectedNodeIds).toEqual(["n1"]);
    expect([...container.querySelectorAll("input")].some((input) => input.value === "Rect")).toBe(
      true,
    );
    const button = (label: string) => {
      const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
      if (!found) throw new Error(`Missing button ${label}`);
      return found;
    };
    await click(button("放大"));
    await click(button("缩小"));
    await click(button("适配画布"));
    await click(button("重置视角"));
    expect(stage.zoomBy).toHaveBeenCalledWith(1.05);
    expect(stage.zoomBy).toHaveBeenCalledWith(1 / 1.05);
    expect(stage.fitToWorld).toHaveBeenCalledOnce();
    expect(stage.resetView).toHaveBeenCalledOnce();
    await click(button("资源面板"));
    expect(button("资源面板").getAttribute("aria-expanded")).toBe("false");
    await click(button("资源面板"));
    expect(button("资源面板").getAttribute("aria-expanded")).toBe("true");
    const shell = container.firstElementChild as HTMLElement;
    expect(shell.dataset.ekTheme).toBe("dark");
    expect(shell.style.getPropertyValue("--ek-accent")).toBe("#087e72");
    expect(controller.getSnapshot().document).toEqual(before);
    await act(async () => {
      root.unmount();
    });
    expect(stage.destroy).toHaveBeenCalledOnce();
  });
});
