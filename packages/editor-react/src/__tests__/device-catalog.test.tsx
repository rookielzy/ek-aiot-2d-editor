import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  createDefaultCanvasConfig,
  EditorSchemaVersion,
  createStaticBindingCatalog,
  type BindingCatalog,
  type EditorDocument,
  type NodeInstance,
  type StageHandle,
  createStage,
} from "@ek-aiot/2d-editor-core";
import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";
vi.mock("@ek-aiot/2d-editor-core", async (original) => ({
  ...(await original<typeof import("@ek-aiot/2d-editor-core")>()),
  createStage: vi.fn(),
}));
function createRectNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: "Rect",
    visual: {
      x: 0,
      y: 0,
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
    runtimeStyle: {
      visualRules: [
        {
          id: "rule",
          propertyId: "running",
          target: "opacity",
          mode: "boolean",
          cases: [
            { when: true, value: 1 },
            { when: false, value: 0.3 },
          ],
        },
      ],
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [
        {
          id: "binding",
          propertyId: "temperature",
          propertyName: "Temperature",
          relativeVisual: {
            x: 10,
            y: 20,
            fontSize: 13,
            fill: "#123456",
            fontFamily: "Arial",
            align: "left",
            visible: true,
          },
          format: { unit: "°C", precision: 2 },
        },
      ],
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
    cancelActivePreview: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    destroy: vi.fn(),
  };
}

async function render(ui: React.ReactNode): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(ui);
  });
  return { container, root };
}

describe("device catalog through ReactEditorShell", () => {
  it("selects same-name devices as one undoable operation and preserves names without metadata", async () => {
    vi.mocked(createStage).mockReturnValue(createMockStageHandle());
    const node = createRectNode("n1");
    node.businessData.deviceInfo = { isBound: true, deviceId: "old", deviceName: "Custom" };
    const controller = createEditorController({
      initialDocument: createDoc([node]),
      initialSession: { selectedNodeIds: ["n1"] },
    });
    const catalog = createStaticBindingCatalog({
      devices: [
        { deviceId: "a", name: "Pump" },
        { deviceId: "b", name: "Pump" },
        { deviceId: "c" },
      ],
    });
    const view = await render(
      <ReactEditorShell controller={controller} bindingCatalog={catalog} />,
    );
    const trigger = view.container.querySelector<HTMLButtonElement>(
      'button[aria-haspopup="listbox"]',
    )!;
    expect(trigger).not.toBeNull();
    await act(async () => trigger.click());
    const options = view.container.querySelectorAll<HTMLElement>(
      '[role="listbox"][aria-label="选择设备"] [role="option"]',
    );
    expect(options).toHaveLength(3);
    expect(options[0]?.textContent).toContain("a");
    const beforeSelection = controller.exportDocument();
    await act(async () => options[1]!.click());
    expect(controller.exportDocument().nodes[0]?.businessData.dataBindings).toEqual(
      beforeSelection.nodes[0]?.businessData.dataBindings,
    );
    expect(controller.exportDocument().nodes[0]?.runtimeStyle).toEqual(
      beforeSelection.nodes[0]?.runtimeStyle,
    );
    expect(controller.getSnapshot().document.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "b",
      deviceName: "Pump",
    });
    await act(async () => controller.actions.undo());
    expect(controller.getSnapshot().document.nodes[0]?.businessData.deviceInfo.deviceId).toBe(
      "old",
    );
    await act(async () => controller.actions.redo());
    await act(async () => trigger.click());
    await act(async () =>
      view.container
        .querySelectorAll<HTMLElement>(
          '[role="listbox"][aria-label="选择设备"] [role="option"]',
        )[2]!
        .click(),
    );
    expect(controller.getSnapshot().document.nodes[0]?.businessData.deviceInfo.deviceName).toBe(
      "Pump",
    );
    await act(async () => view.root.unmount());
  });
});

async function mountCatalog(catalog?: BindingCatalog) {
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());
  const node = createRectNode("n1");
  node.businessData.deviceInfo = { isBound: true, deviceId: "old", deviceName: "Custom" };
  const controller = createEditorController({
    initialDocument: createDoc([node, createRectNode("n2")]),
    initialSession: { selectedNodeIds: ["n1"] },
  });
  const view = await render(<ReactEditorShell controller={controller} bindingCatalog={catalog} />);
  const run = async (action: () => void) => {
    await act(async () => action());
  };
  const click = async (element: HTMLElement) => run(() => element.click());
  const input = async (value: string) => {
    const field = view.container.querySelector<HTMLInputElement>('[role="combobox"]')!;
    await run(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230));
    });
  };
  return {
    container: view.container,
    click,
    input,
    run,
    trigger: () =>
      view.container.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!,
    snapshot: () => controller.getSnapshot().document,
    undo: () =>
      run(() => {
        controller.actions.undo();
      }),
    setReadonly: () =>
      run(() => {
        controller.setMode("preview");
      }),
    select: (id: string) => run(() => controller.actions.setSelectedNodeIds([id])),
    replace: () =>
      run(() =>
        controller.importDocument(
          createDoc([{ ...node, name: "New document" }, createRectNode("n2")]),
        ),
      ),
    setCatalog: (source?: BindingCatalog) =>
      run(() =>
        view.root.render(<ReactEditorShell controller={controller} bindingCatalog={source} />),
      ),
    dispose: () =>
      run(() => {
        view.root.unmount();
        view.container.remove();
      }),
  };
}

describe("catalog selection lifecycle through the public shell", () => {
  it("renders bounded rows, pages with deduplication, retries failure and selects by keyboard", async () => {
    let fail = true;
    const catalog: BindingCatalog = {
      async queryDevices({ cursor }) {
        if (cursor && fail) throw new Error("offline");
        if (cursor)
          return {
            items: [
              { deviceId: "d0", name: "Same" },
              { deviceId: "d50", name: "Same" },
            ],
          };
        return {
          items: Array.from({ length: 50 }, (_, i) => ({ deviceId: `d${i}`, name: "Same" })),
          nextCursor: "page2",
        };
      },
    };
    const ui = await mountCatalog(catalog);
    const button = (text: string) =>
      [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (item) => item.textContent?.trim() === text,
      )!;
    try {
      const before = ui.snapshot();
      await ui.click(ui.trigger());
      expect(
        ui.container.querySelectorAll('[role="listbox"][aria-label="选择设备"] [role="option"]')
          .length,
      ).toBeLessThanOrEqual(10);
      expect(ui.container.textContent).toContain("未验证");
      await ui.click(button("加载更多设备"));
      expect(ui.container.textContent).toContain("设备目录请求失败");
      expect(ui.snapshot()).toEqual(before);
      fail = false;
      await ui.click(button("重试"));
      expect(
        ui.container
          .querySelector('[role="listbox"][aria-label="选择设备"] [role="option"]')
          ?.getAttribute("aria-setsize"),
      ).toBe("51");
      const search = ui.container.querySelector<HTMLInputElement>('[role="combobox"]')!;
      for (let i = 0; i < 30; i++)
        await ui.run(() =>
          search.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })),
        );
      const activeId = search.getAttribute("aria-activedescendant")!;
      expect(
        [
          ...ui.container.querySelectorAll(
            '[role="listbox"][aria-label="选择设备"] [role="option"]',
          ),
        ].some((row) => row.id === activeId),
      ).toBe(true);
      await ui.run(() =>
        search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
      );
      expect(ui.snapshot().nodes[0]?.businessData.deviceInfo.deviceId).toBe("d30");
      expect(document.activeElement).toBe(ui.trigger());
    } finally {
      await ui.dispose();
    }
  });

  it("debounces searches, ignores cancelled late responses and cancels browsing without changes", async () => {
    let finish!: (page: { items: { deviceId: string }[] }) => void;
    let oldSignal: AbortSignal | undefined;
    const catalog: BindingCatalog = {
      async queryDevices({ search, signal }) {
        if (search === "old") {
          oldSignal = signal;
          return new Promise((resolve) => {
            finish = resolve;
          });
        }
        return { items: search ? [{ deviceId: "new" }] : [] };
      },
    };
    const ui = await mountCatalog(catalog);
    try {
      const before = ui.snapshot();
      await ui.click(ui.trigger());
      expect(ui.container.textContent).toContain("目录暂无设备");
      await ui.input("old");
      await ui.input("new");
      expect(oldSignal?.aborted).toBe(true);
      await ui.run(() => finish({ items: [{ deviceId: "stale" }] }));
      expect(
        ui.container.querySelector('[role="listbox"][aria-label="选择设备"] [role="option"]')
          ?.textContent,
      ).toContain("new");
      expect(ui.container.textContent).not.toContain("stale");
      const field = ui.container.querySelector<HTMLInputElement>('[role="combobox"]')!;
      await ui.run(() =>
        field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
      );
      expect(ui.snapshot()).toEqual(before);
      expect(document.activeElement).toBe(ui.trigger());
    } finally {
      await ui.dispose();
    }
  });

  it("invalidates pending candidates on object, document, source changes and unmount", async () => {
    const pending: Array<{
      signal: AbortSignal;
      finish: (page: { items: { deviceId: string }[] }) => void;
    }> = [];
    const catalog: BindingCatalog = {
      queryDevices: ({ signal }) => new Promise((finish) => pending.push({ signal, finish })),
    };
    const ui = await mountCatalog(catalog);
    try {
      await ui.click(ui.trigger());
      await ui.select("n2");
      expect(pending[0]?.signal.aborted).toBe(true);
      await ui.run(() => pending[0]!.finish({ items: [{ deviceId: "wrong-object" }] }));
      expect(ui.container.querySelector('[role="combobox"]')).toBeNull();
      await ui.select("n1");
      await ui.click(ui.trigger());
      await ui.replace();
      expect(pending[1]?.signal.aborted).toBe(true);
      await ui.run(() => pending[1]!.finish({ items: [{ deviceId: "wrong-document" }] }));
      expect(ui.container.querySelector('[role="combobox"]')).toBeNull();
      await ui.click(ui.trigger());
      await ui.setCatalog(createStaticBindingCatalog({ devices: [{ deviceId: "fresh" }] }));
      expect(pending[2]?.signal.aborted).toBe(true);
      await ui.run(() => pending[2]!.finish({ items: [{ deviceId: "wrong-source" }] }));
      await ui.click(ui.trigger());
      expect(
        ui.container.querySelector('[role="listbox"][aria-label="选择设备"] [role="option"]')
          ?.textContent,
      ).toContain("fresh");
      await ui.setCatalog(catalog);
      await ui.click(ui.trigger());
    } finally {
      await ui.dispose();
    }
    expect(pending.at(-1)?.signal.aborted).toBe(true);
  });

  it("keeps advanced manual binding available when the host has no catalog", async () => {
    const ui = await mountCatalog();
    try {
      await ui.click(ui.trigger());
      expect(ui.container.textContent).toContain("宿主未提供设备目录");
      expect(ui.container.querySelector("details summary")?.textContent).toContain(
        "高级：手动绑定",
      );
      expect(ui.snapshot().nodes[0]?.businessData.deviceInfo.deviceId).toBe("old");
    } finally {
      await ui.dispose();
    }
  });
});

describe("catalog draft and readonly boundaries", () => {
  it("cancels an old manual draft before selection and its later blur cannot overwrite the selection", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({ devices: [{ deviceId: "chosen", name: "Chosen device" }] }),
    );
    try {
      const before = ui.snapshot();
      const manual = ui.container.querySelector<HTMLInputElement>('input[aria-label="设备 ID"]')!;
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "stale",
        );
        manual.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await ui.click(ui.trigger());
      await ui.click(
        ui.container.querySelector<HTMLElement>(
          '[role="listbox"][aria-label="选择设备"] [role="option"]',
        )!,
      );
      await ui.run(() => {
        manual.dispatchEvent(new Event("blur", { bubbles: true }));
        manual.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      expect(ui.snapshot().nodes[0]?.businessData.deviceInfo.deviceId).toBe("chosen");
      expect(
        ui.container.querySelector<HTMLInputElement>('input[aria-label="设备名称"]')?.value,
      ).toBe("Chosen device");
      await ui.undo();
      expect(ui.snapshot()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });

  it("distinguishes an empty directory and a nonmatching search, and closes an active picker in readonly mode", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({ devices: [{ deviceId: "available" }] }),
    );
    try {
      await ui.click(ui.trigger());
      await ui.input("not-in-catalog");
      expect(ui.container.textContent).toContain("没有匹配设备");
      await ui.setCatalog(createStaticBindingCatalog({ devices: [] }));
      await ui.click(ui.trigger());
      expect(ui.container.textContent).toContain("目录暂无设备");
      const before = ui.snapshot();
      await ui.setReadonly();
      expect(ui.container.querySelector('[role="combobox"]')).toBeNull();
      expect(ui.trigger().disabled).toBe(true);
      expect(
        ui.container.querySelector<HTMLInputElement>('input[aria-label="设备 ID"]')?.disabled,
      ).toBe(true);
      expect(ui.snapshot()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });
});
