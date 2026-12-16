import { createUuid } from "@ek-aiot/uuid";
import { collectRequiredBindingKeys } from "@ek-aiot/2d-editor-core";
import { formatBindingRuntimeText } from "../../../editor-core/src/stage/bindingText";
import { resolveRuntimeVisualRuleOpacity } from "../../../editor-core/src/stage/createStage/runtimeVisualRules";
import { createApp, nextTick, h, shallowReactive } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import {
  createDefaultCanvasConfig,
  EditorSchemaVersion,
  createStaticBindingCatalog,
  type BindingCatalog,
  type CatalogDevice,
  type CatalogPage,
  type CatalogProperty,
  type CatalogResolution,
  type DataRequestExecutor,
  type EditorDocument,
  type NodeInstance,
  type RuntimeVisualRuleTargetType,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import EditorShell from "../app/EditorShell.vue";
import { createEditorStore } from "../stores/editor.store";
import type { BindingValues } from "../types/runtime";
const stage = vi.hoisted(() => vi.fn());
vi.mock("../canvas/createStage", async (original) => ({
  ...(await original<typeof import("../canvas/createStage")>()),
  createStage: stage,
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
    dataSources: { connections: {}, bindings: {} },
    canvas: createDefaultCanvasConfig(),
    nodes,
  };
}

function createStageHandle(): StageHandle {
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

async function mountCatalog(
  catalog?: BindingCatalog,
  bindingValues?: BindingValues,
  configure?: (node: NodeInstance) => void,
  dataRequestExecutor?: DataRequestExecutor | null,
) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`catalog-${createUuid()}`)();
  const node = createRectNode("n1");
  node.businessData.deviceInfo = { isBound: true, deviceId: "old", deviceName: "Custom" };
  configure?.(node);
  store.importDocument(createDoc([node, createRectNode("n2")]));
  store.setSelectedNodeIds(["n1"]);
  stage.mockReturnValue(createStageHandle());
  const container = document.createElement("div");
  document.body.append(container);
  const props = shallowReactive({
    bindingCatalog: catalog,
    bindingValues: bindingValues ?? {},
    dataRequestExecutor: dataRequestExecutor ?? null,
    mode: "edit" as "edit" | "preview",
    layout: "full" as const,
  });
  const app = createApp({ render: () => h(EditorShell, { storeId: store.$id, ...props }) });
  app.use(pinia);
  app.mount(container);
  await nextTick();
  const click = async (element: HTMLElement) => {
    element.click();
    await nextTick();
    await Promise.resolve();
    await nextTick();
  };
  const trigger = () =>
    container.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!;
  const run = async (action: () => void) => {
    action();
    await nextTick();
    await Promise.resolve();
    await nextTick();
  };
  const flush = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  };
  const input = async (value: string) => {
    const field = container.querySelector<HTMLInputElement>('[role="combobox"]')!;
    await run(() => {
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await new Promise((resolve) => setTimeout(resolve, 230));
    await nextTick();
  };
  return {
    store,
    container,
    props,
    click,
    trigger,
    run,
    flush,
    input,
    switchDeviceThenSelect: (option: HTMLElement) =>
      run(() => {
        store.patchNodeDeviceInfo({ id: "n1", deviceId: "next", deviceName: "Next" });
        option.click();
      }),
    snapshot: () => store.exportDocument(),
    undo: () =>
      run(() => {
        store.undo();
      }),
    setReadonly: () =>
      run(() => {
        props.mode = "preview";
      }),
    select: (id: string) => run(() => store.setSelectedNodeIds([id])),
    replace: () =>
      run(() => {
        store.importDocument(createDoc([{ ...node, name: "New document" }, createRectNode("n2")]));
        store.setSelectedNodeIds(["n1"]);
      }),
    setCatalog: (source?: BindingCatalog) =>
      run(() => {
        props.bindingCatalog = source;
      }),
    setBindingValues: (values: BindingValues) =>
      run(() => {
        props.bindingValues = values;
      }),
    dispose: () => {
      app.unmount();
      container.remove();
    },
  };
}

describe("device catalog through EditorShell", () => {
  it("selects same-name devices as one undoable operation and preserves names without metadata", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({
        devices: [
          { deviceId: "a", name: "Pump" },
          { deviceId: "b", name: "Pump" },
          { deviceId: "c" },
        ],
      }),
    );
    try {
      expect(ui.trigger()).not.toBeNull();
      await ui.click(ui.trigger());
      const options = ui.container.querySelectorAll<HTMLElement>(
        '[role="listbox"][aria-label="选择设备"] [role="option"]',
      );
      expect(options).toHaveLength(3);
      expect(options[0]?.textContent).toContain("a");
      const beforeSelection = ui.snapshot();
      await ui.click(options[1]!);
      expect(ui.snapshot().nodes[0]?.businessData.dataBindings).toEqual(
        beforeSelection.nodes[0]?.businessData.dataBindings,
      );
      expect(ui.snapshot().nodes[0]?.runtimeStyle).toEqual(beforeSelection.nodes[0]?.runtimeStyle);
      expect(ui.store.exportDocument().nodes[0]?.businessData.deviceInfo).toEqual({
        isBound: true,
        deviceId: "b",
        deviceName: "Pump",
      });
      ui.store.undo();
      await nextTick();
      expect(ui.store.exportDocument().nodes[0]?.businessData.deviceInfo.deviceId).toBe("old");
      ui.store.redo();
      await nextTick();
      await ui.click(ui.trigger());
      await ui.click(
        ui.container.querySelectorAll<HTMLElement>(
          '[role="listbox"][aria-label="选择设备"] [role="option"]',
        )[2]!,
      );
      expect(ui.store.exportDocument().nodes[0]?.businessData.deviceInfo.deviceName).toBe("Pump");
    } finally {
      ui.dispose();
    }
  });
});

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
    expect(pending[pending.length - 1]?.signal.aborted).toBe(true);
  });

  it("keeps advanced manual binding available when the host has no catalog", async () => {
    const ui = await mountCatalog();
    try {
      await ui.click(ui.trigger());
      expect(ui.container.textContent).toContain("宿主未提供设备目录");
      expect(
        [...ui.container.querySelectorAll("details summary")]
          .map((element) => element.textContent ?? "")
          .join(" "),
      ).toContain("高级：手动绑定");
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

describe("measurement selection through the public shell", () => {
  it("browses and cancels without an empty binding, then adds complete metadata in one undo step", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({
        devices: [{ deviceId: "old" }],
        properties: { old: [{ propertyId: "pressure", name: "Pressure", unit: "kPa" }] },
      }),
    );
    const button = (text: string) =>
      [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (item) => item.textContent?.trim() === text,
      )!;
    try {
      const before = structuredClone(ui.snapshot());
      await ui.click(button("新增测点"));
      expect(ui.snapshot()).toEqual(before);
      await ui.click(button("取消"));
      expect(ui.snapshot()).toEqual(before);
      await ui.click(button("新增测点"));
      await ui.click(
        ui.container.querySelector<HTMLElement>(
          '[role="listbox"][aria-label="选择测点"] [role="option"]',
        )!,
      );
      const binding = ui.snapshot().nodes[0]!.businessData.dataBindings[1]!;
      expect(binding).toMatchObject({
        propertyId: "pressure",
        propertyName: "Pressure",
        format: { unit: "kPa", precision: 1 },
      });
      await ui.undo();
      expect(ui.snapshot()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });
});

describe("measurement metadata and lifecycle", () => {
  it("reselects without changing layout, cancels stale manual blur and preserves custom metadata when absent", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({
        devices: [{ deviceId: "old" }],
        properties: {
          old: [{ propertyId: "pressure", name: "Pressure", unit: "kPa" }, { propertyId: "plain" }],
        },
      }),
    );
    const trigger = () =>
      ui.container.querySelector<HTMLButtonElement>('button[aria-label="选择测点"]')!;
    const option = (index: number) =>
      ui.container.querySelectorAll<HTMLElement>(
        '[role="listbox"][aria-label="选择测点"] [role="option"]',
      )[index]!;
    try {
      const before = structuredClone(ui.snapshot());
      const manual = [...ui.container.querySelectorAll<HTMLInputElement>("details input")].find(
        (field) => field.value === "temperature",
      )!;
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "stale",
        );
        manual.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await ui.click(trigger());
      await ui.click(option(0));
      await ui.run(() => {
        manual.dispatchEvent(new Event("blur", { bubbles: true }));
        manual.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      const selected = ui.snapshot().nodes[0]!.businessData.dataBindings[0]!;
      expect(selected).toMatchObject({
        propertyId: "pressure",
        propertyName: "Pressure",
        format: { unit: "kPa", precision: 2 },
      });
      expect(selected.relativeVisual).toEqual(
        before.nodes[0]!.businessData.dataBindings[0]!.relativeVisual,
      );
      await ui.click(trigger());
      await ui.click(option(1));
      expect(ui.snapshot().nodes[0]!.businessData.dataBindings[0]).toEqual({
        ...selected,
        propertyId: "plain",
      });
      await ui.undo();
      expect(ui.snapshot().nodes[0]!.businessData.dataBindings[0]).toEqual(selected);
      await ui.undo();
      expect(ui.snapshot()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });

  it("scopes remote searches, pages and exact resolution independently and keeps existing bindings on failure", async () => {
    let fail = true;
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [] }),
      async queryProperties({ deviceId, search, cursor }) {
        expect(deviceId).toBe("old");
        if (search === "offline") throw new Error("offline");
        if (cursor && fail) throw new Error("next page failed");
        if (cursor) return { items: [{ propertyId: "p0" }, { propertyId: "last", name: "Last" }] };
        if (search) return { items: [] };
        return {
          items: Array.from({ length: 50 }, (_, i) => ({ propertyId: `p${i}` })),
          nextCursor: "page2",
        };
      },
    };
    const ui = await mountCatalog(catalog);
    const trigger = () =>
      ui.container.querySelector<HTMLButtonElement>('button[aria-label="选择测点"]')!;
    const button = (text: string) =>
      [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (item) => item.textContent?.trim() === text,
      )!;
    try {
      const before = structuredClone(ui.snapshot());
      expect(trigger().textContent).toContain("Temperature");
      await ui.click(trigger());
      expect(
        ui.container.querySelectorAll('[role="listbox"][aria-label="选择测点"] [role="option"]')
          .length,
      ).toBeLessThanOrEqual(10);
      await ui.click(button("加载更多测点"));
      expect(ui.container.textContent).toContain("测点目录请求失败");
      expect(ui.snapshot()).toEqual(before);
      fail = false;
      await ui.click(button("重试"));
      expect(
        ui.container
          .querySelector('[role="listbox"][aria-label="选择测点"] [role="option"]')
          ?.getAttribute("aria-setsize"),
      ).toBe("51");
      await ui.input("not-found");
      expect(ui.container.textContent).toContain("没有匹配测点");
      expect(ui.container.textContent).not.toContain("需重新选择");
      await ui.input("offline");
      expect(ui.snapshot()).toEqual(before);
      expect(trigger().textContent).toContain("Temperature");
      await ui.setReadonly();
      expect(trigger().disabled).toBe(true);
      expect(ui.container.querySelector('[role="combobox"]')).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("discards old responses on object, document and source changes and on unmount", async () => {
    const pending: Array<{
      signal: AbortSignal;
      finish: (page: { items: { propertyId: string }[] }) => void;
    }> = [];
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [] }),
      queryProperties: ({ signal }) => new Promise((finish) => pending.push({ signal, finish })),
    };
    const ui = await mountCatalog(catalog);
    const trigger = () =>
      ui.container.querySelector<HTMLButtonElement>('button[aria-label="选择测点"]')!;
    try {
      await ui.click(trigger());
      await ui.select("n2");
      expect(pending[0]!.signal.aborted).toBe(true);
      await ui.run(() => pending[0]!.finish({ items: [{ propertyId: "wrong-object" }] }));
      await ui.select("n1");
      await ui.click(trigger());
      await ui.replace();
      expect(pending[1]!.signal.aborted).toBe(true);
      await ui.run(() => pending[1]!.finish({ items: [{ propertyId: "wrong-document" }] }));
      await ui.click(trigger());
      await ui.setCatalog(
        createStaticBindingCatalog({ devices: [], properties: { old: [{ propertyId: "fresh" }] } }),
      );
      expect(pending[2]!.signal.aborted).toBe(true);
      await ui.run(() => pending[2]!.finish({ items: [{ propertyId: "wrong-source" }] }));
      await ui.click(trigger());
      expect(
        ui.container.querySelector('[role="listbox"][aria-label="选择测点"] [role="option"]')
          ?.textContent,
      ).toContain("fresh");
      await ui.setCatalog(catalog);
      await ui.click(trigger());
    } finally {
      await ui.dispose();
    }
    expect(pending[pending.length - 1]!.signal.aborted).toBe(true);
  });

  it("requires an explicit nonempty manual addition and leaves unbound objects unchanged", async () => {
    const ui = await mountCatalog();
    const button = (text: string) =>
      [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (item) => item.textContent?.trim() === text,
      )!;
    try {
      const before = structuredClone(ui.snapshot());
      await ui.click(button("新增测点"));
      expect(ui.container.textContent).toContain("宿主未提供测点目录");
      expect(button("确认新增").disabled).toBe(true);
      const manual = [...ui.container.querySelectorAll<HTMLInputElement>("details input")].find(
        (field) => field.value === "",
      )!;
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "manual-property",
        );
        manual.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "a:b",
        );
        manual.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(button("确认新增").disabled).toBe(true);
      expect(ui.container.textContent).toContain("测点标识不能包含冒号");
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "manual-property",
        );
        manual.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(ui.snapshot()).toEqual(before);
      await ui.click(button("确认新增"));
      expect(ui.snapshot().nodes[0]!.businessData.dataBindings[1]).toMatchObject({
        propertyId: "manual-property",
        propertyName: "新测点",
        format: { unit: "" },
      });
      await ui.undo();
      expect(ui.snapshot()).toEqual(before);
      await ui.select("n2");
      expect(button("新增测点").disabled).toBe(true);
      expect(ui.container.textContent).toContain("请先绑定设备");
      expect(
        ui.container.querySelector<HTMLButtonElement>('button[aria-label="选择测点"]')!.disabled,
      ).toBe(true);
    } finally {
      await ui.dispose();
    }
  });
});

describe("measurement target and device boundaries", () => {
  it("keeps the device/property runtime key and formatted runtime text after selection", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({
        devices: [],
        properties: { old: [{ propertyId: "pressure", name: "Pressure", unit: "kPa" }] },
      }),
    );
    try {
      await ui.click(
        ui.container.querySelector<HTMLButtonElement>('button[aria-label="选择测点"]')!,
      );
      await ui.click(
        ui.container.querySelector<HTMLElement>(
          '[role="listbox"][aria-label="选择测点"] [role="option"]',
        )!,
      );
      const doc = ui.snapshot();
      expect(collectRequiredBindingKeys(doc)).toContain("old:pressure");
      expect(collectRequiredBindingKeys(doc)).not.toContain("old:temperature");
      expect(
        formatBindingRuntimeText({
          mode: "display",
          deviceId: "old",
          binding: doc.nodes[0]!.businessData.dataBindings[0]!,
          bindingValues: { "old:pressure": 12.345 },
        }),
      ).toBe("Pressure: 12.35 kPa");
    } finally {
      await ui.dispose();
    }
  });

  it("ignores superseded searches and resets candidates, cache and stale drafts on device change", async () => {
    let finish!: (page: { items: { propertyId: string }[] }) => void;
    let oldSignal: AbortSignal | undefined;
    const queries: string[] = [];
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [{ deviceId: "next" }] }),
      queryProperties: async ({ search, signal, deviceId }) => {
        queries.push(deviceId);
        if (search === "slow") {
          oldSignal = signal;
          return new Promise((resolve) => {
            finish = resolve;
          });
        }
        return { items: [{ propertyId: `${deviceId}-${search || "first"}` }] };
      },
    };
    const ui = await mountCatalog(catalog);
    const trigger = () =>
      ui.container.querySelector<HTMLButtonElement>('button[aria-label="选择测点"]')!;
    try {
      await ui.click(trigger());
      await ui.input("slow");
      await ui.input("fast");
      expect(oldSignal?.aborted).toBe(true);
      await ui.run(() => finish({ items: [{ propertyId: "stale-search" }] }));
      expect(ui.container.textContent).not.toContain("stale-search");
      expect(
        ui.container.querySelector('[role="listbox"][aria-label="选择测点"] [role="option"]')
          ?.textContent,
      ).toContain("old-fast");
      const search = ui.container.querySelector<HTMLInputElement>('[role="combobox"]')!;
      await ui.run(() =>
        search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
      );
      const manual = [...ui.container.querySelectorAll<HTMLInputElement>("details input")].find(
        (field) => field.value === "temperature",
      )!;
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "wrong-device",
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
      expect(ui.snapshot().nodes[0]!.businessData.dataBindings[0]!.propertyId).toBe("temperature");
      await ui.click(trigger());
      expect(queries).toContain("next");
      expect(
        ui.container.querySelector('[role="listbox"][aria-label="选择测点"] [role="option"]')
          ?.textContent,
      ).toContain("next-first");
      expect(ui.container.textContent).not.toContain("old-fast");
    } finally {
      await ui.dispose();
    }
  });
});

it("rejects an old-device addition before the shell has rendered its new device context", async () => {
  const ui = await mountCatalog(
    createStaticBindingCatalog({
      devices: [],
      properties: {
        old: [{ propertyId: "old-only" }],
        next: [{ propertyId: "next-only" }],
      },
    }),
  );
  try {
    const before = structuredClone(ui.snapshot().nodes[0]!.businessData.dataBindings);
    const add = [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent?.trim() === "新增测点",
    )!;
    await ui.click(add);
    const oldOption = ui.container.querySelector<HTMLElement>(
      '[role="listbox"][aria-label="选择测点"] [role="option"]',
    )!;
    await ui.switchDeviceThenSelect(oldOption);
    expect(ui.snapshot().nodes[0]!.businessData.deviceInfo.deviceId).toBe("next");
    expect(ui.snapshot().nodes[0]!.businessData.dataBindings).toEqual(before);
  } finally {
    await ui.dispose();
  }
});

type RuleTarget = RuntimeVisualRuleTargetType;
function ruleRegion(container: HTMLElement, label: string): HTMLElement {
  const region = container.querySelector<HTMLElement>(`[role="region"][aria-label="${label}"]`);
  if (!region) throw new Error(`Missing rule region ${label}`);
  return region;
}
function ruleTrigger(container: HTMLElement, label: string): HTMLButtonElement {
  const trigger = ruleRegion(container, label).querySelector<HTMLButtonElement>(
    'button[aria-label="选择规则测点"]',
  );
  if (!trigger) throw new Error(`Missing rule picker for ${label}`);
  return trigger;
}
function ruleOption(container: HTMLElement, label: string, index = 0): HTMLElement {
  const option = ruleRegion(container, label).querySelectorAll<HTMLElement>(
    '[role="listbox"][aria-label="选择规则测点"] [role="option"]',
  )[index];
  if (!option) throw new Error(`Missing rule option ${index} for ${label}`);
  return option;
}
function rulePropertyId(snapshot: EditorDocument, target: RuleTarget): string | undefined {
  return snapshot.nodes[0]!.runtimeStyle?.visualRules?.find((rule) => rule.target === target)
    ?.propertyId;
}

describe("visual rule measurement selection through the public shell", () => {
  it("selects a measurement for every rule category", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({
        devices: [{ deviceId: "old" }],
        properties: { old: [{ propertyId: "pressure", name: "Pressure" }] },
      }),
    );
    try {
      const categories: Array<{ label: string; target: RuleTarget }> = [
        { label: "填充", target: "fill" },
        { label: "描边", target: "stroke" },
        { label: "透明度", target: "opacity" },
        { label: "显示", target: "visible" },
        { label: "闪烁", target: "blink" },
      ];
      for (const { label } of categories) {
        const toggle = ruleRegion(ui.container, label).querySelector<HTMLInputElement>(
          `input[aria-label="${label}"]`,
        )!;
        if (!toggle.checked) await ui.click(toggle);
        await ui.click(ruleTrigger(ui.container, label));
        await ui.click(ruleOption(ui.container, label));
      }
      const rules = ui.snapshot().nodes[0]!.runtimeStyle!.visualRules!;
      for (const { target } of categories) {
        expect(rules.find((rule) => rule.target === target)?.propertyId).toBe("pressure");
      }
    } finally {
      await ui.dispose();
    }
  });

  it("selects a rule measurement in one undo, preserves the rule cases and drives the runtime effect", async () => {
    const ui = await mountCatalog(
      createStaticBindingCatalog({
        devices: [{ deviceId: "old" }],
        properties: {
          old: [{ propertyId: "pressure", name: "Pressure", unit: "kPa" }, { propertyId: "plain" }],
        },
      }),
    );
    try {
      const before = structuredClone(ui.snapshot());
      await ui.click(ruleTrigger(ui.container, "透明度"));
      await ui.click(ruleOption(ui.container, "透明度"));
      const selected = ui.snapshot();
      const rule = selected.nodes[0]!.runtimeStyle!.visualRules!.find(
        (item) => item.target === "opacity",
      )!;
      expect(rule).toEqual({
        id: "rule",
        propertyId: "pressure",
        target: "opacity",
        mode: "boolean",
        cases: [
          { when: true, value: 1 },
          { when: false, value: 0.3 },
        ],
      });
      expect(selected.nodes[0]!.businessData.dataBindings).toEqual(
        before.nodes[0]!.businessData.dataBindings,
      );
      expect(collectRequiredBindingKeys(selected)).toContain("old:pressure");
      expect(collectRequiredBindingKeys(selected)).not.toContain("old:running");
      const node = selected.nodes[0]!;
      expect(resolveRuntimeVisualRuleOpacity({ "old:pressure": true }, node)).toBe(1);
      expect(resolveRuntimeVisualRuleOpacity({ "old:pressure": false }, node)).toBe(0.3);
      await ui.undo();
      expect(rulePropertyId(ui.snapshot(), "opacity")).toBe("running");
      ui.store.redo();
      await nextTick();
      expect(rulePropertyId(ui.snapshot(), "opacity")).toBe("pressure");
    } finally {
      await ui.dispose();
    }
  });

  it("browses and cancels without changing the rule, keeps it on failure and marks unresolved selections", async () => {
    const seenDevices: string[] = [];
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [] }),
      async queryProperties({ deviceId, search }) {
        seenDevices.push(deviceId);
        if (search === "boom") throw new Error("offline");
        return { items: [{ propertyId: "pressure" }, { propertyId: "flow" }] };
      },
    };
    const ui = await mountCatalog(catalog);
    try {
      const before = structuredClone(ui.snapshot());
      await ui.click(ruleTrigger(ui.container, "透明度"));
      expect(seenDevices).toContain("old");
      expect(ui.snapshot()).toEqual(before);
      const search = ruleRegion(ui.container, "透明度").querySelector<HTMLInputElement>(
        '[role="combobox"]',
      )!;
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          search,
          "boom",
        );
        search.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await new Promise((resolve) => setTimeout(resolve, 230));
      await nextTick();
      expect(ui.container.textContent).toContain("测点目录请求失败");
      expect(ui.snapshot()).toEqual(before);
      const cancel = [...ruleRegion(ui.container, "透明度").querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "取消选择",
      )!;
      await ui.click(cancel);
      expect(ui.snapshot()).toEqual(before);
      expect(ruleTrigger(ui.container, "透明度").textContent).toContain("running");
      expect(ruleRegion(ui.container, "透明度").textContent).toContain("未验证");
    } finally {
      await ui.dispose();
    }
  });

  it("rejects a stale rule selection after the device changes and disables the picker when read-only or unbound", async () => {
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [] }),
      queryProperties: async () => ({ items: [{ propertyId: "old-only" }] }),
    };
    const ui = await mountCatalog(catalog);
    try {
      await ui.click(ruleTrigger(ui.container, "透明度"));
      const stale = ruleOption(ui.container, "透明度");
      await ui.switchDeviceThenSelect(stale);
      expect(ui.snapshot().nodes[0]!.businessData.deviceInfo.deviceId).toBe("next");
      expect(rulePropertyId(ui.snapshot(), "opacity")).toBe("running");
      await ui.select("n2");
      expect(ui.store.selectedNodeIds).toEqual(["n2"]);
      expect(ui.container.textContent).toContain("请先绑定设备");
      expect(ruleTrigger(ui.container, "透明度").disabled).toBe(true);
      await ui.select("n1");
      await ui.setReadonly();
      expect(ruleTrigger(ui.container, "透明度").disabled).toBe(true);
    } finally {
      await ui.dispose();
    }
  });
});

describe("observed binding candidates through the public shell", () => {
  it("offers host binding values as observed candidates without any catalog", async () => {
    const ui = await mountCatalog(undefined, {
      "DEMO_1:temp_out": 7.1,
      "DEMO_1:temp_in": 12.3,
      "not-a-key": 1,
      "two:colons:here": 2,
      " spaced:key": 3,
    });
    try {
      await ui.click(ui.trigger());
      const options = ui.container.querySelectorAll<HTMLElement>(
        '[role="listbox"][aria-label="选择设备"] [role="option"]',
      );
      expect(options).toHaveLength(1);
      expect(options[0]!.textContent).toContain("DEMO_1");
      expect(options[0]!.querySelector("[data-observed-badge]")).not.toBeNull();
      expect(ui.container.querySelector("[data-observed-notice]")).not.toBeNull();
      expect(ui.container.textContent).not.toContain("宿主未提供设备目录");
      const before = structuredClone(ui.snapshot());
      await ui.click(options[0]!);
      expect(ui.snapshot().nodes[0]!.businessData.deviceInfo).toEqual({
        isBound: true,
        deviceId: "DEMO_1",
        deviceName: "Custom",
      });
      // Observation proves the identity was received but never claims verification.
      expect(ui.container.textContent).toContain("未验证");
      await ui.undo();
      expect(ui.snapshot()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });

  it("merges catalog metadata with observed-only devices and drops them when the source changes", async () => {
    const catalog = createStaticBindingCatalog({
      devices: [
        { deviceId: "CAT", name: "CatalogDevice" },
        { deviceId: "DEMO_1", name: "演示设备" },
      ],
    });
    const ui = await mountCatalog(catalog, {
      "DEMO_1:temp_in": 1,
      "GHOST:pressure": 2,
    });
    try {
      await ui.click(ui.trigger());
      const options = ui.container.querySelectorAll<HTMLElement>(
        '[role="listbox"][aria-label="选择设备"] [role="option"]',
      );
      expect(options).toHaveLength(3);
      // Same identity keeps catalog metadata and provenance even though it was also observed.
      expect(options[1]!.textContent).toContain("演示设备");
      expect(options[1]!.querySelector("[data-observed-badge]")).toBeNull();
      // An observed-only identity is unverified and labeled.
      expect(options[2]!.textContent).toContain("GHOST");
      expect(options[2]!.querySelector("[data-observed-badge]")).not.toBeNull();
      await ui.setBindingValues({});
      await ui.click(ui.trigger());
      const after = ui.container.querySelectorAll<HTMLElement>(
        '[role="listbox"][aria-label="选择设备"] [role="option"]',
      );
      expect(after).toHaveLength(2);
      expect(ui.container.textContent).not.toContain("GHOST");
      expect(ui.container.querySelector("[data-observed-notice]")).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("selects an observed measurement over a partial catalog and keeps custom metadata", async () => {
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [{ deviceId: "old" }] }),
      queryProperties: async () => ({
        items: [{ propertyId: "temperature", name: "Temperature" }],
      }),
    };
    const ui = await mountCatalog(catalog, { "old:pressure": 3, "old:temperature": 1 });
    const trigger = ui.container.querySelector<HTMLButtonElement>('button[aria-label="选择测点"]')!;
    try {
      const before = structuredClone(ui.snapshot());
      await ui.click(trigger);
      const options = ui.container.querySelectorAll<HTMLElement>(
        '[role="listbox"][aria-label="选择测点"] [role="option"]',
      );
      expect(options).toHaveLength(2);
      expect(options[0]!.textContent).toContain("Temperature");
      expect(options[0]!.querySelector("[data-observed-badge]")).toBeNull();
      expect(options[1]!.textContent).toContain("pressure");
      expect(ui.container.querySelector("[data-observed-notice]")).not.toBeNull();
      await ui.click(options[1]!);
      const binding = ui.snapshot().nodes[0]!.businessData.dataBindings[0]!;
      expect(binding.propertyId).toBe("pressure");
      // No observed metadata is invented; the existing custom name/unit and layout are preserved.
      expect(binding.propertyName).toBe("Temperature");
      expect(binding.format.unit).toBe("°C");
      expect(binding.relativeVisual).toEqual(
        before.nodes[0]!.businessData.dataBindings[0]!.relativeVisual,
      );
      await ui.undo();
      expect(ui.snapshot()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });

  it("keeps observed candidates stable across value churn and clears them on document replace", async () => {
    const ui = await mountCatalog(undefined, { "DEMO_1:temp_out": 1 });
    try {
      await ui.click(ui.trigger());
      const first = ui.container.querySelector<HTMLElement>(
        '[role="listbox"][aria-label="选择设备"] [role="option"]',
      )!;
      expect(first.textContent).toContain("DEMO_1");
      // Same key set with a new value does not rebuild the session, so the picker stays open.
      await ui.setBindingValues({ "DEMO_1:temp_out": 99 });
      expect(ui.container.textContent).toContain("DEMO_1");
      await ui.setBindingValues({});
      await ui.click(ui.trigger());
      expect(ui.container.textContent).toContain("宿主未提供设备目录");
      expect(ui.container.querySelector("[data-observed-badge]")).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("turns a successful edit-time data source test response into observed candidates", async () => {
    const executor: DataRequestExecutor = vi.fn(async () => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          deviceId: "GHOST",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "运行中" }],
          data: [{ key: "pressure", desc: "压力", valueType: "number", value: 1, unit: "kPa" }],
        },
      ]),
    }));
    const ui = await mountCatalog(undefined, undefined, undefined, executor);
    try {
      await ui.run(() => {
        const created = ui.store.createDataConnection({
          connection: {
            name: "Runtime API",
            baseUrl: "https://api.test",
            auth: { kind: "none" },
            headers: {},
            timeoutMs: 10_000,
            deviceEndpoints: {
              deviceRealtime: {
                method: "GET",
                readOnly: true,
                path: "/live",
                parameters: [],
              },
            },
          },
        });
        expect(created.status).toBe("changed");
      });
      await ui.click(ui.container.querySelector<HTMLButtonElement>('button[aria-label="数据源"]')!);
      await ui.click(
        ui.container.querySelector<HTMLButtonElement>(
          'button[aria-label="配置 Runtime API 的设备实时数据接口"]',
        )!,
      );
      const dialog = ui.container.querySelector<HTMLElement>('dialog[role="dialog"]')!;
      await ui.click(
        [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
          (button) => button.textContent?.trim() === "运行请求",
        )!,
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      await nextTick();
      await ui.click(
        [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
          (button) => button.textContent?.trim() === "关闭请求",
        )!,
      );
      await ui.click(ui.trigger());
      expect(ui.container.textContent).toContain("GHOST");
      expect(ui.container.querySelector("[data-observed-notice]")).not.toBeNull();
      // A document switch discards the edit-time observation context.
      await ui.replace();
      await ui.click(ui.trigger());
      expect(ui.container.textContent).not.toContain("GHOST");
      expect(ui.container.textContent).toContain("宿主未提供设备目录");
    } finally {
      await ui.dispose();
    }
  });
});

describe("device switch binding validation through the public shell", () => {
  function bindingRegion(container: HTMLElement): HTMLElement {
    const region = container.querySelector<HTMLElement>('section[aria-label="Temperature"]');
    if (!region) throw new Error("Missing measurement binding region");
    return region;
  }
  function withFillRule(propertyId: string): (node: NodeInstance) => void {
    return (node) => {
      node.runtimeStyle = {
        visualRules: [
          ...(node.runtimeStyle?.visualRules ?? []),
          {
            id: "rule-fill",
            propertyId,
            target: "fill",
            mode: "boolean",
            cases: [
              { when: true, value: "#22c55e" },
              { when: false, value: "#ef4444" },
            ],
          },
        ],
      };
    };
  }

  it("keeps every binding, rule and display config and merges the request shared by two references", async () => {
    const calls: Array<{ deviceId: string; propertyId: string }> = [];
    const catalog: BindingCatalog = {
      queryDevices: async () => ({
        items: [
          { deviceId: "old", name: "Old" },
          { deviceId: "next", name: "Next" },
        ],
      }),
      queryProperties: async () => ({ items: [] }),
      async resolveProperty({ deviceId, propertyId }) {
        calls.push({ deviceId, propertyId });
        return { status: "found", item: { propertyId } };
      },
    };
    const ui = await mountCatalog(catalog, undefined, (node) => {
      node.runtimeStyle!.visualRules![0]!.propertyId = "temperature";
    });
    try {
      const before = structuredClone(ui.snapshot());
      await ui.run(() => {
        ui.store.patchNodeDeviceInfo({ id: "n1", deviceId: "next", deviceName: "Next" });
      });
      await ui.flush();
      expect(bindingRegion(ui.container).textContent).toContain("目录已确认");
      expect(ruleRegion(ui.container, "透明度").textContent).toContain("目录已确认");
      expect(
        calls.filter((call) => call.deviceId === "next" && call.propertyId === "temperature"),
      ).toHaveLength(1);
      const after = ui.snapshot();
      expect(after.nodes[0]!.businessData.deviceInfo).toEqual({
        isBound: true,
        deviceId: "next",
        deviceName: "Next",
      });
      expect(after.nodes[0]!.businessData.dataBindings).toEqual(
        before.nodes[0]!.businessData.dataBindings,
      );
      expect(after.nodes[0]!.runtimeStyle).toEqual(before.nodes[0]!.runtimeStyle);
    } finally {
      await ui.dispose();
    }
  });

  it("shows found, confirmed-missing and unverified for the switched device", async () => {
    const catalog: BindingCatalog = {
      queryDevices: async () => ({
        items: [
          { deviceId: "old", name: "Old" },
          { deviceId: "next", name: "Next" },
        ],
      }),
      queryProperties: async () => ({ items: [] }),
      async resolveProperty({ deviceId, propertyId }) {
        if (deviceId !== "next") return { status: "found", item: { propertyId } };
        if (propertyId === "temperature") return { status: "found", item: { propertyId } };
        if (propertyId === "running") return { status: "missing" };
        throw new Error("offline");
      },
    };
    const ui = await mountCatalog(catalog, undefined, withFillRule("alarm"));
    try {
      const before = structuredClone(ui.snapshot());
      await ui.flush();
      expect(bindingRegion(ui.container).textContent).toContain("目录已确认");
      await ui.run(() => {
        ui.store.patchNodeDeviceInfo({ id: "n1", deviceId: "next", deviceName: "Next" });
      });
      await ui.flush();
      expect(bindingRegion(ui.container).textContent).toContain("目录已确认");
      expect(ruleRegion(ui.container, "透明度").textContent).toContain("需重新选择");
      expect(ruleRegion(ui.container, "填充").textContent).toContain("未验证");
      const after = ui.snapshot();
      expect(after.nodes[0]!.businessData.dataBindings).toEqual(
        before.nodes[0]!.businessData.dataBindings,
      );
      expect(after.nodes[0]!.runtimeStyle).toEqual(before.nodes[0]!.runtimeStyle);
    } finally {
      await ui.dispose();
    }
  });

  it("never turns an empty searched page or no match into confirmed absence", async () => {
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [{ deviceId: "old" }] }),
      queryProperties: async () => ({ items: [] }),
      async resolveProperty({ propertyId }) {
        return propertyId === "temperature"
          ? { status: "found", item: { propertyId } }
          : { status: "missing" };
      },
    };
    const ui = await mountCatalog(catalog);
    try {
      await ui.flush();
      expect(bindingRegion(ui.container).textContent).toContain("目录已确认");
      expect(ruleRegion(ui.container, "透明度").textContent).toContain("需重新选择");
      const trigger = ui.container.querySelector<HTMLButtonElement>(
        'button[aria-label="选择测点"]',
      )!;
      await ui.click(trigger);
      expect(ui.container.textContent).toContain("目录暂无测点");
      await ui.input("zzz");
      expect(ui.container.textContent).toContain("没有匹配测点");
      // A page miss is not authoritative absence, so the binding stays confirmed.
      expect(bindingRegion(ui.container).textContent).toContain("目录已确认");
    } finally {
      await ui.dispose();
    }
  });

  it("keeps validation aligned with the document across device switch undo and redo", async () => {
    const catalog: BindingCatalog = {
      queryDevices: async () => ({
        items: [
          { deviceId: "old", name: "Old" },
          { deviceId: "next", name: "Next" },
        ],
      }),
      queryProperties: async () => ({ items: [] }),
      async resolveProperty({ deviceId, propertyId }) {
        return deviceId === "next"
          ? { status: "missing" }
          : { status: "found", item: { propertyId } };
      },
    };
    const ui = await mountCatalog(catalog);
    try {
      const before = structuredClone(ui.snapshot());
      await ui.flush();
      expect(bindingRegion(ui.container).textContent).toContain("目录已确认");
      await ui.run(() => {
        ui.store.patchNodeDeviceInfo({ id: "n1", deviceId: "next", deviceName: "Next" });
      });
      await ui.flush();
      expect(bindingRegion(ui.container).textContent).toContain("需重新选择");
      expect(ui.snapshot().nodes[0]!.businessData.dataBindings).toEqual(
        before.nodes[0]!.businessData.dataBindings,
      );
      ui.store.undo();
      await nextTick();
      await ui.flush();
      expect(ui.snapshot().nodes[0]!.businessData.deviceInfo.deviceId).toBe("old");
      expect(bindingRegion(ui.container).textContent).toContain("目录已确认");
      ui.store.redo();
      await nextTick();
      await ui.flush();
      expect(ui.snapshot().nodes[0]!.businessData.deviceInfo.deviceId).toBe("next");
      expect(bindingRegion(ui.container).textContent).toContain("需重新选择");
    } finally {
      await ui.dispose();
    }
  });

  it("shows the same existence states for an advanced manual identifier", async () => {
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [{ deviceId: "old" }] }),
      queryProperties: async () => ({ items: [] }),
      async resolveProperty({ propertyId }) {
        return propertyId === "ghost"
          ? { status: "unknown" }
          : { status: "found", item: { propertyId } };
      },
    };
    const ui = await mountCatalog(catalog);
    try {
      const manual = [...ui.container.querySelectorAll<HTMLInputElement>("details input")].find(
        (field) => field.value === "temperature",
      )!;
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "ghost",
        );
        manual.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await ui.run(() => {
        manual.dispatchEvent(new Event("blur", { bubbles: true }));
        manual.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      await ui.flush();
      expect(ui.snapshot().nodes[0]!.businessData.dataBindings[0]!.propertyId).toBe("ghost");
      // A partial/incomplete resolver result is "unverified", never "missing".
      expect(bindingRegion(ui.container).textContent).toContain("未验证");
    } finally {
      await ui.dispose();
    }
  });

  it("does not let a late previous-device validation overwrite the current device", async () => {
    const pending: Array<{ deviceId: string; settle: (found: boolean) => void }> = [];
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [{ deviceId: "old" }, { deviceId: "next" }] }),
      queryProperties: async () => ({ items: [] }),
      resolveProperty({ deviceId, propertyId }) {
        return new Promise((resolve) => {
          pending.push({
            deviceId,
            settle: (found) =>
              resolve(found ? { status: "found", item: { propertyId } } : { status: "missing" }),
          });
        });
      },
    };
    const ui = await mountCatalog(catalog);
    try {
      await ui.flush();
      await ui.run(() => {
        ui.store.patchNodeDeviceInfo({ id: "n1", deviceId: "next", deviceName: "Next" });
      });
      await ui.flush();
      for (const item of pending.filter((entry) => entry.deviceId === "next")) item.settle(false);
      await ui.flush();
      expect(bindingRegion(ui.container).textContent).toContain("需重新选择");
      // The host ignored our abort; the stale "old" response must not overwrite the new device.
      for (const item of pending.filter((entry) => entry.deviceId === "old")) item.settle(true);
      await ui.flush();
      expect(ui.snapshot().nodes[0]!.businessData.deviceInfo.deviceId).toBe("next");
      expect(bindingRegion(ui.container).textContent).toContain("需重新选择");
    } finally {
      await ui.dispose();
    }
  });
});

describe("catalog race isolation across the public shell surfaces", () => {
  it("keeps a slow search, a fast search and an abort-ignoring host isolated for device, measurement, rule and validation", async () => {
    const pendingDevice: Array<{
      signal: AbortSignal;
      finish: (page: CatalogPage<CatalogDevice>) => void;
    }> = [];
    const pendingProperty: Array<{
      signal: AbortSignal;
      finish: (page: CatalogPage<CatalogProperty>) => void;
    }> = [];
    const pendingValidation: Array<{
      deviceId: string;
      propertyId: string;
      settle: (result: CatalogResolution<CatalogProperty>) => void;
    }> = [];
    const catalog: BindingCatalog = {
      queryDevices({ search, signal }) {
        if (search === "slow")
          return new Promise<CatalogPage<CatalogDevice>>((finish) =>
            pendingDevice.push({ signal, finish }),
          );
        if (search === "fast")
          return Promise.resolve({ items: [{ deviceId: "dev-fast", name: "Fast" }] });
        return Promise.resolve({ items: [{ deviceId: "old", name: "Old" }] });
      },
      queryProperties({ search, signal }) {
        if (search === "slow")
          return new Promise<CatalogPage<CatalogProperty>>((finish) =>
            pendingProperty.push({ signal, finish }),
          );
        if (search === "fast") return Promise.resolve({ items: [{ propertyId: "fast-point" }] });
        return Promise.resolve({ items: [{ propertyId: "point-old" }] });
      },
      resolveProperty({ deviceId, propertyId }) {
        return new Promise<CatalogResolution<CatalogProperty>>((settle) =>
          pendingValidation.push({ deviceId, propertyId, settle }),
        );
      },
    };
    const ui = await mountCatalog(catalog);
    const inputField = async (field: HTMLInputElement, value: string) => {
      await ui.run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          field,
          value,
        );
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await new Promise((resolve) => setTimeout(resolve, 230));
      await nextTick();
    };
    const field = () => ui.container.querySelector<HTMLInputElement>('[role="combobox"]')!;
    const optionIn = (label: string) =>
      ui.container.querySelector<HTMLElement>(
        `[role="listbox"][aria-label="${label}"] [role="option"]`,
      )!;
    try {
      await ui.flush();

      // Device: the fast search aborts the slow one, and the slow page never surfaces.
      await ui.click(ui.trigger());
      await inputField(field(), "slow");
      await inputField(field(), "fast");
      expect(pendingDevice[0]!.signal.aborted).toBe(true);
      expect(optionIn("选择设备").textContent).toContain("dev-fast");
      await ui.run(() => pendingDevice[0]!.finish({ items: [{ deviceId: "dev-stale" }] }));
      expect(ui.container.textContent).not.toContain("dev-stale");
      await ui.click(optionIn("选择设备"));
      expect(ui.snapshot().nodes[0]!.businessData.deviceInfo.deviceId).toBe("dev-fast");

      // Measurement: the same isolation on the device-scoped property query.
      const measurementTrigger = ui.container.querySelector<HTMLButtonElement>(
        'button[aria-label="选择测点"]',
      )!;
      await ui.click(measurementTrigger);
      await inputField(field(), "slow");
      await inputField(field(), "fast");
      expect(pendingProperty[0]!.signal.aborted).toBe(true);
      expect(optionIn("选择测点").textContent).toContain("fast-point");
      await ui.run(() => pendingProperty[0]!.finish({ items: [{ propertyId: "stale-point" }] }));
      expect(ui.container.textContent).not.toContain("stale-point");
      await ui.click(optionIn("选择测点"));
      expect(ui.snapshot().nodes[0]!.businessData.dataBindings[0]!.propertyId).toBe("fast-point");

      // Rule: the rule picker shares the same query boundary and therefore the same isolation.
      await ui.click(ruleTrigger(ui.container, "透明度"));
      const ruleField = () =>
        ruleRegion(ui.container, "透明度").querySelector<HTMLInputElement>('[role="combobox"]')!;
      await inputField(ruleField(), "slow");
      await inputField(ruleField(), "fast");
      expect(pendingProperty[1]!.signal.aborted).toBe(true);
      expect(ruleOption(ui.container, "透明度").textContent).toContain("fast-point");
      await ui.run(() => pendingProperty[1]!.finish({ items: [{ propertyId: "stale-rule" }] }));
      expect(ruleRegion(ui.container, "透明度").textContent).not.toContain("stale-rule");
      await ui.click(ruleOption(ui.container, "透明度"));
      expect(rulePropertyId(ui.snapshot(), "opacity")).toBe("fast-point");

      // Validation: drain the bounded queue so the current device's own answers confirm, and assert
      // the previous device's authoritative answers never surface for the new device.
      expect(pendingValidation.some((call) => call.deviceId === "old")).toBe(true);
      for (let round = 0; round < 12 && pendingValidation.length > 0; round++) {
        const batch = pendingValidation.splice(0);
        for (const call of batch) {
          call.settle(
            call.deviceId === "old"
              ? { status: "missing" }
              : { status: "found", item: { propertyId: call.propertyId } },
          );
        }
        await ui.flush();
      }
      expect(ui.snapshot().nodes[0]!.businessData.deviceInfo.deviceId).toBe("dev-fast");
      expect(ui.container.textContent).toContain("目录已确认");
      expect(ui.container.textContent).not.toContain("需重新选择");
    } finally {
      await ui.dispose();
    }
  });
});
