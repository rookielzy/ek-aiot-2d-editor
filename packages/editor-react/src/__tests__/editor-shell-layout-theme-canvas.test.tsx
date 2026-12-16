import { act, useLayoutEffect } from "react";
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
  EditorMode,
  createDefaultCanvasConfig,
  createEmptyDataSources,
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
  it("only the active shell changes its document and restores focus after its modal", async () => {
    const controllers = [0, 1].map(() =>
      createEditorController({ initialDocument: createDoc([createRectNode({ id: "n1" })]) }),
    );
    const shells = (preview = false, multiple = true) => (
      <>
        {controllers.slice(0, multiple ? 2 : 1).map((controller, index) => (
          <ReactEditorShell
            key={index}
            controller={controller}
            messages={{ shell: { brand: `Editor ${index + 1}` } }}
            mode={preview && index === 1 ? EditorMode.PREVIEW : EditorMode.EDIT}
          />
        ))}
      </>
    );
    const { container, root } = await render(shells());
    const shell = document.querySelector<HTMLElement>('[role="region"][aria-label="Editor 2"]')!;
    for (const label of ["Editor 1", "Editor 2"]) {
      const region = document.querySelector<HTMLElement>(`[role="region"][aria-label="${label}"]`)!;
      await click(
        [...region.querySelectorAll('[role="tab"]')].find(
          (element) => element.textContent?.trim() === "图层",
        ) ?? null,
      );
      const layer = [...region.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
        (element) => element.textContent?.includes("Rect"),
      )!;
      await act(async () => {
        layer.focus();
        layer.click();
      });
    }
    await act(async () => {
      shell.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    });
    expect(controllers[0]!.exportDocument().nodes.map((node) => node.id)).toEqual(["n1"]);
    expect(controllers[1]!.exportDocument().nodes).toEqual([]);
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
      );
    });
    expect(controllers[1]!.exportDocument().nodes.map((node) => node.id)).toEqual(["n1"]);
    const host = document.createElement("input");
    document.body.append(host);
    await act(async () => host.focus());
    const before = controllers.map((controller) => controller.exportDocument());
    await act(async () => {
      host.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
      host.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    expect(controllers.map((controller) => controller.exportDocument())).toEqual(before);
    const dataRailButton = shell.querySelector<HTMLButtonElement>('button[aria-label="数据源"]')!;
    await act(async () => {
      dataRailButton.focus();
      dataRailButton.click();
    });
    const newConnectionButton = [...shell.querySelectorAll<HTMLButtonElement>("button")].find(
      (element) => element.textContent?.trim() === "新建连接",
    )!;
    await act(async () => {
      newConnectionButton.focus();
      newConnectionButton.click();
    });
    const dialog = shell.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.contains(document.activeElement)).toBe(true);
    await act(async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Delete", bubbles: true }),
      );
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
      );
    });
    expect(controllers.map((controller) => controller.exportDocument())).toEqual(before);
    await act(async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(shell.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(newConnectionButton);
    await act(async () => {
      newConnectionButton.click();
    });
    expect(shell.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => root.render(shells(true)));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(shell.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(shell);
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true })),
    );
    expect(controllers.map((controller) => controller.exportDocument())).toEqual(before);
    await act(async () => root.render(shells()));
    await act(async () => {
      shell.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      [...shell.querySelectorAll<HTMLButtonElement>('[role="option"]')]
        .find((element) => element.textContent?.includes("Rect"))!
        .click();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(controllers[1]!.exportDocument().nodes[0]!.visual.x).toBe(2);
    await act(async () => root.render(shells(false, false)));
    await act(async () => {
      document.querySelector<HTMLElement>('[role="region"][aria-label="Editor 1"]')!.focus();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(controllers[0]!.exportDocument().nodes[0]!.visual.x).toBe(2);
    const after = controllers.map((controller) => controller.exportDocument());
    await act(async () => root.unmount());
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    expect(controllers.map((controller) => controller.exportDocument())).toEqual(after);
    container.remove();
    host.remove();
  });
});

it("searches materials by configured names without changing the document", async () => {
  const controller = createEditorController({ initialDocument: createDoc() });
  const { container, root } = await render(
    <ReactEditorShell
      controller={controller}
      messages={{
        materials: {
          rect: "Rectangle",
          materialSearchPlaceholder: "Find materials",
          materialNoResults: "No matching materials",
        },
      }}
    />,
  );
  try {
    const before = controller.exportDocument();
    const search = container.querySelector<HTMLInputElement>('input[aria-label="Find materials"]');
    expect(search).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "  RECTANGLE  ",
      );
      search!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
      [...container.querySelectorAll('[draggable="true"]')].map((e) =>
        e.getAttribute("aria-label"),
      ),
    ).toEqual(["Rectangle"]);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "unmatched",
      );
      search!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("No matching materials");
    expect(controller.exportDocument()).toEqual(before);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("searches layers and applies Shift selection to the real document", async () => {
  const first = createRectNode({ id: "first" });
  first.name = "Upper";
  first.visual.zIndex = 10;
  const second = createRectNode({ id: "second" });
  second.name = "Lower";
  const controller = createEditorController({ initialDocument: createDoc([second, first]) });
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  try {
    await click(
      [...container.querySelectorAll('[role="tab"]')].find((e) => e.textContent === "图层") ?? null,
    );
    const options = () => [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    expect(options().map((e) => e.textContent?.includes("Upper"))).toEqual([true, false]);
    await click(options()[0]!);
    await act(async () =>
      options()[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })),
    );
    expect(controller.getSnapshot().selectedNodeIds).toEqual(["first", "second"]);
    expect(options().map((e) => e.getAttribute("aria-selected"))).toEqual(["true", "true"]);
    const search = container.querySelector<HTMLInputElement>('input[aria-label="搜索画布对象"]');
    expect(search).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "lower",
      );
      search!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(options()).toHaveLength(1);
    await click(options()[0]!);
    expect(controller.getSnapshot().selectedNodeIds).toEqual(["second"]);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "unmatched",
      );
      search!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("没有匹配的画布对象");
    expect(controller.exportDocument().nodes).toEqual([second, first]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it.each(["append", "replace"] as const)(
  "creates undoable host materials through the shell (%s)",
  async (materialMergeStrategy) => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "existing" })]),
    });
    const stage = createMockStageHandle();
    vi.mocked(stage.clientToWorldPoint).mockReturnValue({ x: 300, y: 220 });
    vi.mocked(createStage).mockReturnValue(stage);
    const { container, root } = await render(
      <ReactEditorShell
        controller={controller}
        materialMergeStrategy={materialMergeStrategy}
        materials={[
          {
            type: "rect",
            name: "Host rectangle",
            category: "sensor",
            thumbnail: "",
            defaultVisual: { width: 80, height: 60, renderType: "rect" },
          },
          {
            type: "host_sensor",
            name: "Host sensor",
            category: "sensor",
            thumbnail: "",
            defaultVisual: { width: 40, height: 40, renderType: "rect" },
          },
        ]}
      />,
    );
    const settle = async (action: () => void) => {
      await act(async () => {
        action();
      });
    };
    const getDocument = () => controller.exportDocument();
    const selection = () => [...controller.getSnapshot().selectedNodeIds];
    const history = () => controller.actions.getResolvedHistoryTargets();
    const undo = () => controller.actions.undo();
    const redo = () => controller.actions.redo();
    const canvas = vi.mocked(createStage).mock.calls.at(-1)![0] as HTMLElement;
    try {
      const before = getDocument();
      const cards = () => [...container.querySelectorAll<HTMLElement>('[draggable="true"]')];
      expect(cards().filter((e) => e.getAttribute("aria-label") === "Host rectangle")).toHaveLength(
        1,
      );
      expect(cards().some((e) => e.getAttribute("aria-label") === "矩形")).toBe(false);
      expect(cards().some((e) => e.getAttribute("aria-label") === "圆形")).toBe(
        materialMergeStrategy === "append",
      );
      const data = new Map<string, string>();
      const dataTransfer = {
        setData: (key: string, value: string) => data.set(key, value),
        getData: (key: string) => data.get(key) ?? "",
        effectAllowed: "none",
      };
      const drag = (target: HTMLElement, type: string) => {
        const event = new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: 500,
          clientY: 400,
        });
        Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
        target.dispatchEvent(event);
      };
      const drop = async () => {
        await settle(() =>
          drag(
            cards().find((e) => e.getAttribute("aria-label") === "Host rectangle")!,
            "dragstart",
          ),
        );
        await settle(() => drag(canvas, "drop"));
        await settle(() =>
          drag(cards().find((e) => e.getAttribute("aria-label") === "Host rectangle")!, "dragend"),
        );
      };
      await drop();
      const added = getDocument().nodes.at(-1)!;
      expect(getDocument().nodes).toHaveLength(before.nodes.length + 1);
      expect(added.type).toBe("rect");
      expect(added.visual).toMatchObject({ x: 260, y: 190, width: 80, height: 60 });
      expect(selection()).toEqual([added.id]);
      expect(history().undoTarget?.commandType).toBe("node.add-from-material");
      await settle(undo);
      expect(getDocument()).toEqual(before);
      await settle(redo);
      expect(getDocument().nodes.at(-1)?.id).toBe(added.id);
      const resourceButton = container.querySelector<HTMLButtonElement>(
        'button[aria-label="资源面板"]',
      )!;
      await settle(() => resourceButton.click());
      await settle(() => resourceButton.click());
      await drop();
      expect(getDocument().nodes).toHaveLength(before.nodes.length + 2);
      await settle(() =>
        [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
          .find((e) => e.textContent?.trim() === "图层")!
          .click(),
      );
      const options = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')];
      await settle(() => options[0]!.click());
      await settle(() =>
        options[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })),
      );
      expect(selection()).toHaveLength(2);
      expect(options.slice(0, 2).map((e) => e.getAttribute("aria-selected"))).toEqual([
        "true",
        "true",
      ]);
      await settle(() =>
        options[0]!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })),
      );
      expect(selection()).toHaveLength(1);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

it.each(["edit", "preview", "display"] as const)(
  "explains empty/missing materials and protects creation (%s)",
  async (mode) => {
    const node = createRectNode({ id: "missing" });
    node.type = "missing-material";
    const controller = createEditorController({ initialDocument: createDoc([node]) });
    const { container, root } = await render(
      <ReactEditorShell
        controller={controller}
        materials={[]}
        materialMergeStrategy="replace"
        mode={mode}
        layout="full"
      />,
    );
    const settle = async (action: () => void) => {
      await act(async () => {
        action();
      });
    };
    const getDocument = () => controller.exportDocument();
    const selection = () => [...controller.getSnapshot().selectedNodeIds];
    const canvas = vi.mocked(createStage).mock.calls.at(-1)![0] as HTMLElement;
    try {
      expect(container.textContent).toContain("暂无可用物料");
      await settle(() =>
        [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
          .find((e) => e.textContent?.trim() === "图层")!
          .click(),
      );
      const missing = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
        (e) => e.textContent?.includes("未知类型"),
      )!;
      expect(missing).toBeDefined();
      expect(missing.disabled).toBe(mode !== "edit");
      await settle(() => missing.click());
      expect(selection()).toHaveLength(mode === "edit" ? 1 : 0);
      const before = getDocument();
      const event = new MouseEvent("drop", {
        bubbles: true,
        cancelable: true,
        clientX: 300,
        clientY: 220,
      });
      Object.defineProperty(event, "dataTransfer", { value: { getData: () => "rect" } });
      await settle(() => canvas.dispatchEvent(event));
      expect(getDocument()).toEqual(before);
      await settle(() =>
        controller.resetDocument(createDoc(), { lifecycleType: "reset", reason: "test" }),
      );
      expect(container.textContent).toContain("画布中暂无对象");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

it("groups canvas and selected properties and disables unavailable batch actions", async () => {
  const first = createRectNode({ id: "first", x: 10 });
  const second = createRectNode({ id: "second", x: 160 });
  second.visual.zIndex = 1;
  const controller = createEditorController({ initialDocument: createDoc([first, second]) });
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  const button = (name: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (e) => e.textContent?.trim() === name,
    )!;
  try {
    expect(
      [...container.querySelectorAll('[role="tab"]')].some((e) => e.textContent === "画布设置"),
    ).toBe(true);
    await act(async () => {
      controller.actions.setSelectedNodeIds(["first", "second"]);
    });
    expect(button("水平间距").disabled).toBe(true);
    expect(button("置顶").disabled).toBe(true);
    expect(button("置底").disabled).toBe(true);
    await click(button("左"));
    expect(controller.exportDocument().nodes.map((n) => n.visual.x)).toEqual([10, 10]);
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().nodes.map((n) => n.visual.x)).toEqual([10, 160]);
    await click(button("隐藏"));
    expect(controller.exportDocument().nodes.every((n) => !n.visual.visible)).toBe(true);
    expect(button("隐藏").disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("commits appearance and geometry, cancels old drafts and protects preview", async () => {
  const controller = createEditorController({
    initialDocument: createDoc([
      createRectNode({ id: "first", x: 10 }),
      createRectNode({ id: "second", x: 160 }),
    ]),
  });
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  const field = (name: string) =>
    [...container.querySelectorAll("label")]
      .filter((e) => e.firstElementChild?.textContent?.trim() === name)[0]!
      .querySelector<HTMLInputElement>("input")!;
  const input = async (name: string, value: string, terminal = "blur") => {
    const element = field(name);
    await act(async () => {
      element.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        element,
        value,
      );
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
    if (terminal === "blur") await act(async () => element.blur());
    else if (terminal !== "draft")
      await act(async () => {
        element.dispatchEvent(
          new KeyboardEvent("keydown", { key: terminal, bubbles: true, cancelable: true }),
        );
      });
    return element;
  };
  try {
    await act(async () => {
      controller.actions.setSelectedNodeIds(["first"]);
    });
    await input("名称", "Renamed", "Enter");
    await input("透明度", "0.45");
    expect(controller.exportDocument().nodes[0]!).toMatchObject({
      name: "Renamed",
      visual: { opacity: 0.45 },
    });
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().nodes[0]!.visual.opacity).toBe(1);
    await act(async () => {
      controller.actions.redo();
    });
    await input("透明度", "");
    expect(field("透明度").value).toBe("0.45");
    await input("填充", "#225588", "draft");
    expect(controller.exportDocument().nodes[0]!.visual.fill).toBe("#ffffff");
    await act(async () => {
      field("填充").dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(controller.exportDocument().nodes[0]!.visual.fill).toBe("#225588");
    await click(field("边框"));
    expect(controller.exportDocument().nodes[0]!.visual.strokeWidth).toBe(0);
    await input("边框色", "#224466", "draft");
    expect(controller.exportDocument().nodes[0]!.visual.strokeWidth).toBe(0);
    await act(async () => {
      field("边框色").dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(controller.exportDocument().nodes[0]!.visual).toMatchObject({
      stroke: "#224466",
      strokeWidth: 2,
    });
    await input("X", "75", "Enter");
    await input("W", "100", "Enter");
    await input("角度", "30", "Enter");
    expect(controller.exportDocument().nodes[0]!.visual).toMatchObject({
      x: 75,
      width: 100,
      height: 80,
      rotation: 30,
    });
    const x = await input("X", "999", "draft");
    await act(async () => {
      controller.actions.setSelectedNodeIds(["second"]);
    });
    await act(async () => {
      x.dispatchEvent(new Event("blur"));
    });
    expect(controller.exportDocument().nodes.map((n) => n.visual.x)).toEqual([75, 160]);
    expect(field("X").value).toBe("160");
    await input("名称", "Discarded", "Escape");
    expect(controller.exportDocument().nodes[1]!.name).toBe("Rect");
    await click(field("显示"));
    expect(controller.exportDocument().nodes[1]!.visual.visible).toBe(false);
    await act(async () => {
      root.render(<ReactEditorShell controller={controller} mode="preview" />);
    });
    expect(field("X").disabled).toBe(true);
    expect(field("名称").disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("matches sizes, distributes rotated objects and preserves internal layer order", async () => {
  const nodes = [0, 1, 2, 3].map((i) => {
    const node = createRectNode({ id: `n${i}`, x: [10, 160, 400, 600][i] });
    node.visual.width = i === 1 ? 80 : 40;
    node.visual.rotation = i === 1 ? 30 : 0;
    node.visual.zIndex = i;
    return node;
  });
  const controller = createEditorController({ initialDocument: createDoc(nodes) });
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  const button = (name: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (e) => e.textContent?.trim() === name,
    )!;
  try {
    await act(async () => {
      controller.actions.setSelectedNodeIds(["n0", "n1", "n2"]);
    });
    await click(button("水平间距"));
    expect(controller.exportDocument().nodes.map((n) => n.visual.x)).toEqual([10, 185, 400, 600]);
    await act(async () => {
      controller.actions.undo();
    });
    await click(button("等宽"));
    expect(controller.exportDocument().nodes.map((n) => n.visual.width)).toEqual([80, 80, 80, 40]);
    await act(async () => {
      controller.actions.undo();
      controller.actions.setSelectedNodeIds(["n0", "n1"]);
    });
    await click(button("置顶"));
    expect(controller.exportDocument().nodes.map((n) => n.visual.zIndex)).toEqual([2, 3, 0, 1]);
    expect(button("置顶").disabled).toBe(true);
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().nodes.map((n) => n.visual.zIndex)).toEqual([0, 1, 2, 3]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("preserves the circle ratio and omits missing-material appearance fields", async () => {
  const circle = createRectNode({ id: "circle" });
  circle.type = "circle";
  circle.visual.width = 80;
  const missing = createRectNode({ id: "missing" });
  missing.type = "missing-material";
  const controller = createEditorController({ initialDocument: createDoc([circle, missing]) });
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  try {
    await act(async () => {
      controller.actions.setSelectedNodeIds(["circle"]);
    });
    expect(container.textContent).toContain("保持比例：锁定");
    const width = [...container.querySelectorAll("label")]
      .find((e) => e.firstElementChild?.textContent === "W")!
      .querySelector("input")!;
    await act(async () => {
      width.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(width, "96");
      width.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => width.blur());
    expect(controller.exportDocument().nodes[0]!.visual).toMatchObject({ width: 96, height: 96 });
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().nodes[0]!.visual).toMatchObject({ width: 80, height: 80 });
    await act(async () => {
      controller.actions.setSelectedNodeIds(["missing"]);
    });
    expect(container.textContent).toContain("missing-material");
    expect(container.querySelector('input[type="color"]')).toBeNull();
    await act(async () => {
      controller.actions.setSelectedNodeIds([]);
    });
    const propertiesTab = [...container.querySelectorAll('[role="tab"]')].find(
      (e) => e.textContent === "属性",
    )!;
    await act(async () => {
      propertiesTab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
    expect(container.textContent).toContain("请选择一个图元");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("commits device points through the public shell and cancels point drafts on undo", async () => {
  const controller = createEditorController({
    initialDocument: createDoc([
      createRectNode({ id: "device" }),
      createRectNode({ id: "target" }),
    ]),
  });
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  const tick = async () => {
    await act(async () => {});
  };
  const store = {
    exportDocument: controller.exportDocument,
    setSelectedNodeIds: async (ids: string[]) => {
      await act(async () => {
        controller.actions.setSelectedNodeIds(ids);
      });
    },
    undo: async () => {
      await act(async () => {
        controller.actions.undo();
      });
    },
  };
  const field = (name: string) =>
    [
      ...(name.startsWith("设备")
        ? container
        : container.querySelector('[aria-label="动态测点挂载"]')!
      ).querySelectorAll("label"),
    ]
      .find((e) => e.firstElementChild?.textContent?.trim() === name)!
      .querySelector<HTMLInputElement>("input")!;
  const button = (name: string) =>
    [
      ...(name === "删除"
        ? container.querySelector('[aria-label="动态测点挂载"]')!
        : container
      ).querySelectorAll<HTMLButtonElement>("button"),
    ].find((e) => e.textContent?.trim() === name)!;
  const edit = async (name: string, value: string, terminal = "Enter") => {
    const input = field(name);
    await act(async () => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    if (terminal !== "draft")
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: terminal, bubbles: true, cancelable: true }),
        );
      });
    return input;
  };
  try {
    await store.setSelectedNodeIds(["device"]);
    await tick();
    expect(button("新增测点").disabled).toBe(true);
    await edit("设备 ID", " probe ");
    await edit("设备名称", " Probe ");
    expect(store.exportDocument().nodes[0]!.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "probe",
      deviceName: "Probe",
    });
    await click(button("新增测点"));
    await tick();
    const manualAddition = container.querySelector<HTMLInputElement>(
      '[aria-label="动态测点挂载"] details input',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        manualAddition,
        "temperature",
      );
      manualAddition.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("确认新增"));
    await tick();
    await edit("测点名称", "Temperature");
    await edit("单位", "°C");
    await edit("前缀", "T=");
    await edit("精度", "2");
    const point = () => store.exportDocument().nodes[0]!.businessData.dataBindings[0]!;
    expect(point().format).toMatchObject({ unit: "°C", precision: 2, prefix: "T=" });
    const old = await edit("测点名称", "Discarded", "draft");
    await store.undo();
    await tick();
    await act(async () => {
      old.dispatchEvent(new Event("blur"));
    });
    await tick();
    expect(point().propertyName).toBe("Temperature");
    expect(point().format.precision).toBe(1);
    await edit("精度", "");
    expect(point().format.precision).toBe(1);
    await click(button("删除"));
    await tick();
    expect(store.exportDocument().nodes[0]!.businessData.dataBindings).toHaveLength(0);
    await store.undo();
    await tick();
    expect(point().propertyId).toBe("temperature");
    for (const [name, value] of [
      ["X", "12"],
      ["Y", "-30"],
      ["字号", "18"],
      ["字体", "Verdana"],
      ["后缀", "!"],
    ])
      await edit(name!, value!);
    const align = container.querySelector<HTMLSelectElement>('[aria-label="动态测点挂载"] select')!;
    await act(async () => {
      align.value = "right";
      align.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await tick();
    expect(point().relativeVisual).toMatchObject({
      x: 12,
      y: -30,
      fontSize: 18,
      fontFamily: "Verdana",
      align: "right",
      visible: true,
    });
    expect(point().format.suffix).toBe("!");
    const color = await edit("颜色", "#224466", "draft");
    expect(point().relativeVisual.fill).toBe("#0f172a");
    await act(async () => {
      color.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await tick();
    expect(point().relativeVisual.fill).toBe("#224466");
    const oldName = await edit("测点名称", "Wrong target", "draft");
    await store.setSelectedNodeIds(["target"]);
    await tick();
    await act(async () => {
      oldName.dispatchEvent(new Event("blur"));
    });
    await tick();
    expect(point().propertyName).toBe("Temperature");
    expect(store.exportDocument().nodes[1]!.businessData.dataBindings).toHaveLength(0);
    await store.setSelectedNodeIds(["device"]);
    await tick();
    await edit("设备 ID", "");
    expect(button("新增测点").disabled).toBe(true);
    expect(field("测点名称").disabled).toBe(true);
    expect(point().propertyId).toBe("temperature");
    await store.undo();
    await tick();
    await act(async () => {
      root.render(<ReactEditorShell controller={controller} mode="preview" />);
    });
    await tick();
    expect(field("设备 ID").disabled).toBe(true);
    expect(button("新增测点").disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("configures all runtime targets through the public shell with matching draft and history semantics", async () => {
  const controller = createEditorController({
    initialDocument: createDoc([
      createRectNode({ id: "device" }),
      createRectNode({ id: "target" }),
    ]),
  });
  const { container, root } = await render(
    <ReactEditorShell
      controller={controller}
      messages={{ ruleCommon: { show: "Shown", hide: "Hidden" } }}
    />,
  );
  const store = { exportDocument: controller.exportDocument };
  const run = async (action: () => void) => {
    await act(async () => {
      action();
    });
  };
  const select = async (ids: string[]) => run(() => controller.actions.setSelectedNodeIds(ids));
  const bind = async () =>
    run(() => {
      controller.actions.patchNodeDeviceInfo({
        id: "device",
        deviceId: "probe",
        deviceName: "Probe",
      });
    });
  const undo = async () => run(() => controller.actions.undo());
  const preview = async () =>
    run(() => root.render(<ReactEditorShell controller={controller} mode="preview" />));
  const replaceWithText = async () =>
    run(() => {
      const node = createRectNode({ id: "device" });
      node.type = "text_single";
      controller.resetDocument(createDoc([node]), { lifecycleType: "reset", reason: "test" });
      controller.actions.setSelectedNodeIds(["device"]);
    });
  const disposeShell = async () => {
    await run(() => root.unmount());
    container.remove();
  };
  const edit = async (target: string, name: string, value: string, terminal = "Enter") => {
    const element = field(target, name);
    await run(() => {
      element.focus();
      Object.getOwnPropertyDescriptor(
        element instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype,
        "value",
      )!.set!.call(element, value);
      element.dispatchEvent(
        new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
      );
    });
    if (terminal !== "draft")
      await run(() =>
        element.dispatchEvent(
          new KeyboardEvent("keydown", { key: terminal, bubbles: true, cancelable: true }),
        ),
      );
    return element;
  };

  const region = (name: string) => {
    const found = container.querySelector<HTMLElement>(`[role="region"][aria-label="${name}"]`);
    if (!found) throw new Error(`Missing rule region ${name}`);
    return found;
  };
  const field = (target: string, name: string) => {
    const found = region(target).querySelector<HTMLInputElement | HTMLSelectElement>(
      `[aria-label="${name}"]`,
    );
    if (!found) throw new Error(`Missing ${target} field ${name}`);
    return found;
  };
  const rule = (target: string) =>
    store
      .exportDocument()
      .nodes[0]!.runtimeStyle?.visualRules?.find((item) => item.target === target);
  const addCase = async (target: string) => {
    const button = [...region(target).querySelectorAll("button")].find(
      (e) => e.textContent?.trim() === "新增",
    )!;
    await run(() => button.click());
  };
  try {
    await select(["device"]);
    expect(field("填充", "填充").disabled).toBe(true);
    await bind();
    for (const target of ["填充", "描边", "透明度", "显示", "闪烁"]) {
      await run(() => field(target, target).click());
      expect(region(target).textContent).toContain("暂无条件");
      await edit(target, "测点标识", target === "透明度" ? "temperature" : "alarm");
    }
    expect(field("显示", "测点标识").value).toBe("alarm");
    await edit("填充", "模式", "boolean");
    expect(rule("fill")?.cases).toEqual([
      { when: true, value: "#22c55e" },
      { when: false, value: "#ef4444" },
    ]);
    await edit("显示", "模式", "boolean");
    expect([...field("显示", "假").querySelectorAll("option")].map((e) => e.textContent)).toEqual([
      "Shown",
      "Hidden",
    ]);
    await edit("显示", "假", "show");
    expect(rule("visible")?.cases[1]?.value).toBe(true);
    await edit("描边", "模式", "enum");
    await addCase("描边");
    await edit("描边", "条件 1", "running");
    expect(rule("stroke")?.cases).toEqual([{ when: "running", value: "#22c55e" }]);
    await edit("透明度", "模式", "threshold");
    await addCase("透明度");
    await edit("透明度", "最小值 1", "10");
    await edit("透明度", "最大值 1", "20");
    await edit("透明度", "映射值 1", "0.4");
    expect(rule("opacity")?.cases).toEqual([{ when: { min: 10, max: 20 }, value: 0.4 }]);
    await edit("透明度", "映射值 1", "");
    expect(rule("opacity")?.cases[0]?.value).toBe(1);
    await undo();
    expect(rule("opacity")?.cases[0]?.value).toBe(0.4);
    await edit("闪烁", "模式", "boolean");
    await edit("闪烁", "真值暗相", "0.3");
    await edit("闪烁", "假值暗相", "");
    expect(rule("blink")?.cases).toEqual([
      { when: true, value: 0.3 },
      { when: false, value: 1 },
    ]);
    await edit("描边", "测点标识", "");
    expect(region("描边").textContent).toContain("测点标识为空则不会命中运行态值");
    await edit("描边", "测点标识", "alarm");
    await edit("描边", "模式", "boolean");
    await edit("描边", "模式", "enum");
    expect(rule("stroke")?.cases).toEqual([]);
    expect(rule("stroke")?.propertyId).toBe("alarm");
    const staleNumber = await edit("透明度", "映射值 1", "0.9", "draft");
    await undo();
    await run(() => staleNumber.dispatchEvent(new Event("blur")));
    expect(rule("opacity")?.cases[0]?.value).toBe(0.4);
    const old = await edit("填充", "测点标识", "discarded", "draft");
    await select(["target"]);
    await run(() => old.dispatchEvent(new Event("blur")));
    expect(rule("fill")?.propertyId).toBe("alarm");
    await select(["device"]);
    await preview();
    for (const target of ["填充", "描边", "透明度", "显示", "闪烁"]) {
      expect(field(target, target).disabled).toBe(true);
      expect(field(target, "测点标识").disabled).toBe(true);
    }
    await replaceWithText();
    expect(container.querySelector('[role="region"][aria-label="描边"]')).toBeNull();
    expect(field("填充", "填充").disabled).toBe(true);
  } finally {
    await disposeShell();
  }
});

it("requires explicit endpoints to promote a visual pipe, reroutes and undoes each command", async () => {
  const controller = createEditorController({ initialDocument: createPromotionDocument() });
  const before = controller.exportDocument();
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  const button = (text: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (e) => e.textContent?.trim() === text,
    )!;
  const select = async (name: string, value: string) => {
    const field = container.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
    expect(field).not.toBeNull();
    await act(async () => {
      field.value = value;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  try {
    await act(async () => controller.actions.setSelectedNodeIds(["pipe"]));
    expect(button("升级连接")).toBeDefined();
    expect(button("升级连接").disabled).toBe(true);
    await select("promotion-source-node", "source");
    await select("promotion-source-port", "out");
    await select("promotion-target-node", "target");
    expect(button("升级连接").disabled).toBe(true);
    await select("promotion-target-port", "in");
    await click(button("升级连接"));
    const promoted = controller.exportDocument();
    expect(promoted.nodes.some((n) => n.id === "pipe")).toBe(false);
    expect(promoted.topologicalConnections).toMatchObject([
      { source: { nodeId: "source", portId: "out" }, target: { nodeId: "target", portId: "in" } },
    ]);
    expect(controller.getSnapshot().singleSelectedNode?.type).toBe("connection_route");
    expect(container.textContent).not.toContain("透明度");
    await click(button("自由"));
    expect(controller.getSnapshot().singleSelectedNode?.geometryData).toMatchObject({
      kind: "connection_route",
      mode: "free",
    });
    await act(async () => controller.actions.undo());
    expect(controller.exportDocument()).toEqual(promoted);
    await act(async () => controller.actions.undo());
    expect(controller.exportDocument()).toEqual(before);
    expect(controller.actions.undo().status).toBe("no-op");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

function createPromotionDocument(): EditorDocument {
  const source = createRectNode({ id: "source", x: 20 });
  source.connectionPorts = [
    {
      id: "out",
      name: "Outlet",
      role: "outlet",
      category: "process-piping",
      position: { x: 1, y: 0.5 },
      outward: { x: 1, y: 0 },
    },
  ];
  const target = createRectNode({ id: "target", x: 300 });
  target.connectionPorts = [
    {
      id: "in",
      name: "Inlet",
      role: "inlet",
      category: "process-piping",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
  ];
  const pipe: NodeInstance = {
    ...createRectNode({ id: "pipe", x: 140 }),
    type: "pipe_path",
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 40 },
        { x: 160, y: 40 },
      ],
      cornerRadius: 8,
      dashed: true,
      arrowStart: false,
      arrowEnd: true,
    },
  };
  return createDoc([source, target, pipe]);
}

it("shows routing diagnostics without changing the route or adding history", async () => {
  const controller = createEditorController({ initialDocument: createPromotionDocument() });
  const result = controller.actions.promoteVisualConnection({
    visualPipeNodeId: "pipe",
    source: { nodeId: "source", portId: "out" },
    target: { nodeId: "target", portId: "in" },
    routeMode: "free",
  });
  expect(result.status).toBe("changed");
  const document = controller.exportDocument();
  const route = document.nodes.find((n) => n.type === "connection_route")!;
  if (route.geometryData?.kind !== "connection_route") throw new Error("Missing route");
  route.geometryData.waypoints = [{ id: "blocked", position: { x: 50, y: 40 } }];
  controller.resetDocument(document, { lifecycleType: "reset", reason: "test" });
  controller.actions.setSelectedNodeIds([route.id]);
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  try {
    const before = controller.exportDocument();
    const button = [...container.querySelectorAll("button")].find(
      (e) => e.textContent?.trim() === "重新布线",
    )!;
    await click(button);
    expect(container.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(controller.exportDocument()).toEqual(before);
    expect(controller.actions.undo().status).toBe("no-op");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("reports promotion routing failure and keeps the visual pipe and history", async () => {
  const doc = createPromotionDocument();
  const blocker = createRectNode({ id: "blocker", x: 144 });
  blocker.visual = { ...blocker.visual, y: -20, width: 8, height: 120 };
  doc.nodes.push(blocker);
  const controller = createEditorController({ initialDocument: doc });
  controller.actions.setSelectedNodeIds(["pipe"]);
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  try {
    const before = controller.exportDocument();
    for (const [name, value] of [
      ["source-node", "source"],
      ["source-port", "out"],
      ["target-node", "target"],
      ["target-port", "in"],
    ]) {
      const field = container.querySelector<HTMLSelectElement>(`select[name="promotion-${name}"]`)!;
      await act(async () => {
        field.value = value!;
        field.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    await click(
      [...container.querySelectorAll("button")].find((e) => e.textContent?.trim() === "升级连接")!,
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(controller.exportDocument()).toEqual(before);
    expect(controller.actions.undo().status).toBe("no-op");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("edits stable port facts through the shell and retains unavailable historical values", async () => {
  const doc = createPromotionDocument();
  const node = doc.nodes[0]!;
  node.connectionPorts![0]!.category = "legacy-category";
  node.connectionPorts![0]!.medium = "legacy-medium";
  const controller = createEditorController({ initialDocument: doc });
  controller.actions.setSelectedNodeIds([node.id]);
  const { container, root } = await render(<ReactEditorShell controller={controller} />);
  const settle = async (action: () => void) => {
    await act(async () => action());
  };
  const exportDoc = () => controller.exportDocument();
  const button = (name: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (e) => e.textContent?.trim() === name,
    )!;
  try {
    await settle(() => button("编辑端口").click());
    const category = container.querySelector<HTMLSelectElement>('select[aria-label="连接类别"]')!;
    const medium = container.querySelector<HTMLSelectElement>('select[aria-label="介质"]')!;
    expect(category.selectedOptions[0]?.textContent).toContain("不可用历史值");
    expect(medium.selectedOptions[0]?.textContent).toContain("不可用历史值");
    expect(category.selectedOptions[0]?.disabled).toBe(true);
    expect(medium.selectedOptions[0]?.disabled).toBe(true);
    const id = exportDoc().nodes[0]!.connectionPorts![0]!.id;
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="connection-port-name"]',
    )!;
    const value = "Renamed port";
    await settle(() => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(() => input.blur());

    expect(exportDoc().nodes[0]!.connectionPorts![0]).toMatchObject({
      id,
      name: "Renamed port",
      category: "legacy-category",
      medium: "legacy-medium",
    });
    await settle(() => {
      category.value = "process-piping";
      category.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(exportDoc().nodes[0]!.connectionPorts![0]).toMatchObject({
      id,
      category: "process-piping",
      medium: "legacy-medium",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

describe("host toolbar contract", () => {
  it("calls the host with current selection, disables unavailable actions and respects mode", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    const invoke = vi.fn();
    const actions = [
      {
        id: "publish",
        label: "Host publish",
        disabled: (context: import("../hostExtensions").ReactEditorShellContext) =>
          !context.selectedNodes.length,
        onInvoke: invoke,
      },
    ];
    const { container, root } = await render(
      <ReactEditorShell controller={controller} toolbarActions={actions} />,
    );
    const button = () =>
      [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => b.textContent === "Host publish",
      );
    try {
      expect(button()!.disabled).toBe(true);
      await click(button()!);
      expect(invoke).not.toHaveBeenCalled();
      await act(async () => {
        controller.actions.setSelectedNodeIds(["n1"]);
      });
      await click(button()!);
      expect(invoke).toHaveBeenCalledOnce();
      expect(invoke.mock.calls[0]![0].selectedNodes[0].id).toBe("n1");
      expect(invoke.mock.calls[0]![0].editable).toBe(true);
      await act(async () => {
        controller.setMode("preview");
      });
      expect(button()).toBeUndefined();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});

describe("host properties and panels contract", () => {
  it("extends default properties using real history and restores focus on a controlled hide", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    controller.actions.setSelectedNodeIds(["n1"]);
    const panelsChanged = vi.fn();
    const extension = (context: import("../hostExtensions").ReactEditorShellContext) => (
      <button
        disabled={!context.editable || !context.selectedNodes.length}
        onClick={() =>
          context.edit((actions) =>
            actions.setNodesName({
              targetIds: context.selectedNodeIds,
              name: "Host name",
            }),
          )
        }
      >
        Rename {context.selectedNodes[0]?.name ?? "selection"}
      </button>
    );
    const { container, root } = await render(
      <ReactEditorShell
        controller={controller}
        onPanelsChange={panelsChanged}
        panels={{ resources: false, properties: true }}
        renderPropertiesExtension={extension}
      />,
    );
    const button = (name: string) =>
      [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name,
      )!;
    try {
      expect(button("资源面板").getAttribute("aria-expanded")).toBe("false");
      await click(button("资源面板"));
      expect(panelsChanged).toHaveBeenLastCalledWith({ resources: true, properties: true });
      expect(button("资源面板").getAttribute("aria-expanded")).toBe("false");
      button("Rename Rect").focus();
      await act(async () => {
        button("Rename Rect").dispatchEvent(
          new KeyboardEvent("keydown", { key: "Delete", bubbles: true }),
        );
      });
      expect(controller.exportDocument().nodes).toHaveLength(1);
      await click(button("Rename Rect"));
      expect(controller.exportDocument().nodes[0]!.name).toBe("Host name");
      await act(async () => {
        controller.actions.undo();
      });
      expect(controller.exportDocument().nodes[0]!.name).toBe("Rect");
      button("Rename Rect").focus();
      await act(async () => {
        root.render(
          <ReactEditorShell
            controller={controller}
            panels={{ resources: false, properties: false }}
            renderPropertiesExtension={extension}
          />,
        );
      });
      expect(document.activeElement).toBe(button("属性面板"));
      await act(async () => {
        root.render(
          <ReactEditorShell
            controller={controller}
            onPanelsChange={panelsChanged}
            panels={{ resources: false, properties: true }}
            renderPropertiesExtension={extension}
          />,
        );
      });
      expect(button("属性面板").getAttribute("aria-expanded")).toBe("true");
      await act(async () => {
        controller.setMode("preview");
      });
      expect(button("Rename Rect").disabled).toBe(true);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});

describe("host extension instance isolation", () => {
  it("keeps messages, theme, callbacks and real edits scoped to the owning shell", async () => {
    const first = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" }), createRectNode({ id: "n2" })]),
    });
    const second = createEditorController({
      initialDocument: createDoc([createRectNode({ id: "n1" })]),
    });
    first.actions.setSelectedNodeIds(["n2", "n1"]);
    const invoked = vi.fn();
    const actions: import("../hostExtensions").ReactEditorToolbarAction[] = [
      {
        id: "inspect",
        modes: ["edit", "preview"],
        label: (context) => `${context.messages.toolbar.exportPng} ${context.theme}`,
        onInvoke: invoked,
      },
    ];
    const extension = (context: import("../hostExtensions").ReactEditorShellContext) => (
      <button
        onClick={() =>
          context.edit((actions) =>
            actions.setNodesName({
              targetIds: context.selectedNodeIds,
              name: "Only first",
            }),
          )
        }
      >
        Host {context.theme} {context.selectedNodes.length}
      </button>
    );
    const { container, root } = await render(
      <>
        <ReactEditorShell
          controller={first}
          theme="light"
          toolbarActions={actions}
          renderPropertiesExtension={extension}
        />
        <ReactEditorShell
          controller={second}
          theme="dark"
          messages={{ toolbar: { exportPng: "Export PNG" } }}
          toolbarActions={actions}
          renderPropertiesExtension={extension}
        />
      </>,
    );
    const button = (text: string) =>
      [...container.querySelectorAll("button")].find((b) => b.textContent === text)!;
    try {
      expect(button("Export PNG dark")).toBeDefined();
      await click(button("Host light 2"));
      expect(first.exportDocument().nodes.map((node) => node.name)).toEqual([
        "Only first",
        "Only first",
      ]);
      expect(second.exportDocument().nodes[0]!.name).toBe("Rect");
      await click(button("导出 PNG light"));
      expect(invoked.mock.calls[0]![0].selectedNodes.map((node: NodeInstance) => node.id)).toEqual([
        "n2",
        "n1",
      ]);
      expect(invoked.mock.calls[0]![0].selectedNodeIds).toEqual(["n2", "n1"]);
      await act(async () => {
        first.setMode("preview");
      });
      await click(button("导出 PNG light"));
      expect(invoked.mock.calls[1]![0].editable).toBe(false);
      expect(button("Host dark 0")).toBeDefined();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});

it("guards host edits using the live shell mode even when an extension forgets to disable its button", async () => {
  const controller = createEditorController({
    initialDocument: createDoc([createRectNode({ id: "n1" })]),
  });
  let savedEdit: import("../hostExtensions").ReactEditorShellContext["edit"] | undefined;
  const { container, root } = await render(
    <ReactEditorShell
      controller={controller}
      layout="full"
      toolbarActions={[
        {
          id: "readonly",
          label: "Read-only host action",
          modes: ["edit", "preview", "display"],
          onInvoke: (context) =>
            context.edit((actions) =>
              actions.setNodesName({ targetIds: ["n1"], name: "Unexpected" }),
            ),
        },
      ]}
      renderPropertiesExtension={(context) => {
        savedEdit ??= context.edit;
        return (
          <button
            onClick={() =>
              savedEdit!((actions) => actions.setNodesName({ targetIds: ["n1"], name: "Guarded" }))
            }
          >
            Unguarded host button
          </button>
        );
      }}
    />,
  );
  try {
    await act(async () => {
      controller.setMode("preview");
    });
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Unguarded host button",
      )!,
    );
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Read-only host action",
      )!,
    );
    expect(controller.exportDocument().nodes[0]!.name).toBe("Rect");
    expect(controller.getSnapshot().capabilities.canUndo).toBe(false);
    await act(async () => {
      controller.setMode("edit");
    });
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Unguarded host button",
      )!,
    );
    expect(controller.exportDocument().nodes[0]!.name).toBe("Guarded");
    await act(async () => {
      controller.setMode("display");
    });
    expect(savedEdit!((actions) => actions.deleteSelectedNodes())).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("applies a controlled mode before host layout effects can invoke an old extension", async () => {
  const controller = createEditorController({
    initialDocument: createDoc([createRectNode({ id: "n1" })]),
  });
  let savedEdit: import("../hostExtensions").ReactEditorShellContext["edit"] | undefined;
  const invoke = vi.fn();
  function Host({ mode }: { mode: "edit" | "preview" }) {
    useLayoutEffect(() => {
      if (mode !== "preview") return;
      [...document.querySelectorAll("button")]
        .find((b) => b.textContent === "Old host action")
        ?.click();
      savedEdit?.((actions) => actions.setNodesName({ targetIds: ["n1"], name: "Unexpected" }));
    }, [mode]);
    return (
      <ReactEditorShell
        controller={controller}
        mode={mode}
        toolbarActions={[{ id: "old", label: "Old host action", onInvoke: invoke }]}
        renderPropertiesExtension={(context) => {
          savedEdit ??= context.edit;
          return <span>Host properties</span>;
        }}
      />
    );
  }
  const { container, root } = await render(<Host mode="edit" />);
  try {
    await act(async () => {
      root.render(<Host mode="preview" />);
    });
    expect(invoke).not.toHaveBeenCalled();
    expect(controller.exportDocument().nodes[0]!.name).toBe("Rect");
    expect(controller.getSnapshot().capabilities.canUndo).toBe(false);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("guards canvas underlay mutations through the live shell mode and supports undo/redo in edit mode", async () => {
  const controller = createEditorController({
    initialDocument: createDoc([createRectNode({ id: "n1" })]),
  });
  const sampleUnderlay = {
    src: "asset://floor-1.pdf",
    page: 1,
    pageSize: { width: 1190.55, height: 841.89 },
    fileName: "floor-1.pdf",
  };
  const replacementUnderlay = {
    src: "asset://floor-2.pdf",
    page: 2,
    pageSize: { width: 595.28, height: 841.89 },
  };
  let savedEdit: import("../hostExtensions").ReactEditorShellContext["edit"] | undefined;
  const { container, root } = await render(
    <ReactEditorShell
      controller={controller}
      layout="full"
      renderPropertiesExtension={(context) => {
        savedEdit ??= context.edit;
        return <span>Underlay host extension</span>;
      }}
    />,
  );
  try {
    const initial = controller.exportDocument();
    const initialRevision = controller.getSnapshot().documentRevision;

    await act(async () => {
      controller.setMode(EditorMode.PREVIEW);
    });
    expect(savedEdit!((actions) => actions.setCanvasUnderlay(sampleUnderlay))).toBeUndefined();
    expect(controller.exportDocument()).toEqual(initial);
    expect(controller.getSnapshot().documentRevision).toBe(initialRevision);
    expect(controller.getSnapshot().capabilities.canUndo).toBe(false);

    await act(async () => {
      controller.setMode(EditorMode.EDIT);
    });
    let setResult: ReturnType<typeof controller.actions.setCanvasUnderlay> | undefined;
    await act(async () => {
      setResult = savedEdit!((actions) => actions.setCanvasUnderlay(sampleUnderlay));
    });
    expect(setResult).toEqual({
      status: "changed",
      output: { outOfBoundsNodeIds: [] },
    });
    expect(controller.exportDocument().canvas).toMatchObject({
      sizeMode: "fixed",
      fixedSize: { width: 1587, height: 1123 },
      underlay: {
        kind: "pdf",
        src: "asset://floor-1.pdf",
        page: 1,
        width: 1587,
        height: 1123,
        opacity: 1,
        visible: true,
        fileName: "floor-1.pdf",
      },
    });
    let updateResult: ReturnType<typeof controller.actions.updateCanvasUnderlay> | undefined;
    await act(async () => {
      updateResult = savedEdit!((actions) =>
        actions.updateCanvasUnderlay({ opacity: 0.4, visible: false }),
      );
    });
    expect(updateResult).toEqual({ status: "changed" });
    const afterUpdate = controller.exportDocument();
    const revisionAfterUpdate = controller.getSnapshot().documentRevision;

    await act(async () => {
      controller.setMode(EditorMode.DISPLAY);
    });
    expect(savedEdit!((actions) => actions.setCanvasUnderlay(replacementUnderlay))).toBeUndefined();
    expect(savedEdit!((actions) => actions.updateCanvasUnderlay({ opacity: 1 }))).toBeUndefined();
    expect(savedEdit!((actions) => actions.removeCanvasUnderlay())).toBeUndefined();
    expect(controller.exportDocument()).toEqual(afterUpdate);
    expect(controller.getSnapshot().documentRevision).toBe(revisionAfterUpdate);

    await act(async () => {
      controller.setMode(EditorMode.EDIT);
    });
    let removeResult: ReturnType<typeof controller.actions.removeCanvasUnderlay> | undefined;
    await act(async () => {
      removeResult = savedEdit!((actions) => actions.removeCanvasUnderlay());
    });
    expect(removeResult).toEqual({ status: "changed" });
    expect(controller.exportDocument().canvas).not.toHaveProperty("underlay");
    expect(controller.exportDocument().canvas.fixedSize).toEqual({ width: 1587, height: 1123 });

    let undo1: ReturnType<typeof controller.actions.undo> | undefined;
    await act(async () => {
      undo1 = controller.actions.undo();
    });
    expect(undo1).toEqual({ status: "changed" });
    expect(controller.exportDocument()).toEqual(afterUpdate);
    let undo2: ReturnType<typeof controller.actions.undo> | undefined;
    let undo3: ReturnType<typeof controller.actions.undo> | undefined;
    await act(async () => {
      undo2 = controller.actions.undo();
      undo3 = controller.actions.undo();
    });
    expect(undo2).toEqual({ status: "changed" });
    expect(undo3).toEqual({ status: "changed" });
    expect(controller.exportDocument()).toEqual(initial);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
