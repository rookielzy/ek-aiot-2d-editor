import { rotationEditorKey } from "../app/rotationEditor";
import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { createApp, defineComponent, h, nextTick, provide } from "vue";
import { afterEach, describe, expect, it } from "vitest";

import {
  createRotationEditor,
  EditorSchemaVersion,
  type EditorDocument,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import MaterialPanel from "../app/components/MaterialPanel.vue";
import NodePropertiesPanel from "../app/components/panels/NodePropertiesPanel.vue";
import { provideEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "../app/resolveEditorUiTheme";
import { resolveEditorMessages } from "../i18n/messages";
import { createEditorStore, type EditorStore } from "../stores/editor.store";
import { provideEditorOwner, provideEditorStore } from "../stores/editorStoreContext";

function buildNode(id: string, name: string): NodeInstance {
  return {
    id,
    type: "rect",
    name,
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 60,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 1,
    },
    businessData: { dataBindings: [] },
  };
}

function buildDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 800, height: 600 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes,
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

const mountedApps: Array<ReturnType<typeof createApp>> = [];

function buildTopologyDocument(): EditorDocument {
  const source = buildNode("source", "源设备");
  source.connectionPorts = [
    {
      id: "outlet",
      name: "出口",
      role: "outlet",
      category: "process-piping",
      position: { x: 1, y: 0.5 },
      outward: { x: 1, y: 0 },
    },
  ];
  const target = buildNode("target", "目标设备");
  target.visual.x = 160;
  target.connectionPorts = [
    {
      id: "inlet",
      name: "入口",
      role: "inlet",
      category: "process-piping",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
  ];
  const route = buildNode("route", "连接路径一");
  route.type = "connection_route";
  route.visual = { ...route.visual, x: 50, width: 110, height: 8, strokeWidth: 4 };
  route.geometryData = {
    kind: "connection_route",
    connectionId: "connection",
    mode: "orthogonal",
    waypoints: [],
    points: [
      { x: 0, y: 4 },
      { x: 110, y: 4 },
    ],
    clearance: 8,
    leadLength: 16,
  };
  const document = buildDocument([source, target, route]);
  document.topologicalConnections = [
    {
      id: "connection",
      source: { nodeId: "source", portId: "outlet" },
      target: { nodeId: "target", portId: "inlet" },
      routeNodeId: "route",
    },
  ];
  return document;
}

function mountEditor(
  options: { editable?: boolean; document?: EditorDocument; selectedNodeId?: string } = {},
): {
  container: HTMLElement;
  store: EditorStore;
} {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`node-name-${createUuid()}`)();
  expect(
    store.resetDocument(options.document ?? buildDocument([buildNode("node-a", "原名称")]), "test"),
  ).toMatchObject({ status: "applied" });
  store.setSelectedNodeIds([options.selectedNodeId ?? "node-a"]);

  const messages = resolveEditorMessages("zh-CN", {});
  const themeTokens = resolveEditorUiThemeTokens("light");
  const root = defineComponent({
    setup() {
      provide(
        rotationEditorKey,
        createRotationEditor(() => {}),
      );
      provideEditorStore(store);
      provideEditorOwner({});
      provideEditorUiRuntime({
        themeMode: "light",
        resolvedTheme: "light",
        locale: "zh-CN",
        messages,
        themeTokens,
        cssVars: toEditorCssVars(themeTokens),
        connectionPortEditTarget: null,
        setConnectionPortEditTarget: () => undefined,
      });
      return () =>
        h("div", [
          h(MaterialPanel, { editable: options.editable ?? true }),
          h(NodePropertiesPanel, { editable: options.editable ?? true }),
        ]);
    },
  });
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(root);
  app.use(pinia);
  app.mount(container);
  mountedApps.push(app);
  return { container, store };
}

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  document.body.replaceChildren();
});

describe("node name editing", () => {
  it("commits a custom name on blur and shows it in the layers panel", async () => {
    const { container, store } = mountEditor();
    container.querySelector<HTMLButtonElement>('[data-testid="left-panel-tab-layers"]')?.click();
    await nextTick();

    const input = container.querySelector<HTMLInputElement>('[data-testid="node-name-input"]');
    expect(input?.value).toBe("原名称");
    if (!input) throw new Error("Missing node name input");

    input.value = "冷冻水泵 A";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(store.nodes[0]?.name).toBe("原名称");

    input.dispatchEvent(new FocusEvent("blur"));
    await nextTick();

    expect(store.nodes[0]?.name).toBe("冷冻水泵 A");
    expect(container.querySelector<HTMLElement>('[data-node-id="node-a"]')?.textContent).toContain(
      "冷冻水泵 A",
    );
  });

  it("commits on Enter and cancels on Escape", async () => {
    const { container, store } = mountEditor();
    const input = container.querySelector<HTMLInputElement>('[data-testid="node-name-input"]');
    if (!input) throw new Error("Missing node name input");

    input.value = "按回车提交";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.name).toBe("按回车提交");

    input.value = "应当取消";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.name).toBe("按回车提交");
    expect(input.value).toBe("按回车提交");
  });

  it("disables name editing in readonly mode", () => {
    const { container } = mountEditor({ editable: false });
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="node-name-input"]')?.disabled,
    ).toBe(true);
  });

  it("shows name editing for a selected connection route", () => {
    const { container } = mountEditor({
      document: buildTopologyDocument(),
      selectedNodeId: "route",
    });
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="node-name-input"]')?.value,
    ).toBe("连接路径一");
  });
});

it.each([true, false])(
  "offers route flow without changing the ports (editable %s)",
  async (editable) => {
    const { container, store } = mountEditor({
      document: buildTopologyDocument(),
      selectedNodeId: "route",
      editable,
    });
    const click = async (el: HTMLElement) => {
      el.click();
      await nextTick();
    };
    const tab = (title: string) =>
      [...container.querySelectorAll<HTMLElement>("[role=tab]")].find(
        (t) => t.textContent?.trim() === title,
      )!;
    await click(tab("动效"));
    const toggle = () =>
      container.querySelector<HTMLInputElement>(
        "[role=tabpanel]:not([hidden]) input[type=checkbox]",
      )!;
    expect(toggle().disabled).toBe(!editable);
    if (editable) {
      await click(container.querySelector<HTMLElement>("[name=addMotion]")!);
      expect(container.querySelector("[name=motion-trace]")).toBeTruthy();
      await click(container.querySelector<HTMLElement>("[name=motion-flow]")!);
      await click(toggle());
      const speed = container.querySelector<HTMLInputElement>(
        "[role=tabpanel]:not([hidden]) input[type=number]",
      )!;
      speed.focus();
      speed.value = "65";
      speed.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      speed.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await nextTick();

      const style = container.querySelector<HTMLSelectElement>("[name=flowStyle]")!;
      style.value = "glow";
      style.dispatchEvent(new Event("change", { bubbles: true }));
      await nextTick();
      await click(container.querySelector<HTMLElement>("[name=pathTrace]")!);
      await click(tab("数据"));
      expect(
        container.querySelector('[data-testid="pipe-data-summary-card"]')?.textContent,
      ).toContain("示意流动");
      expect(
        container.querySelector(
          "[role=tabpanel]:not([hidden]) input[type=checkbox][name=flowEnabled]",
        ),
      ).toBeNull();
      await click(container.querySelector<HTMLElement>('[data-testid="pipe-goto-motion"]')!);
      expect(toggle().checked).toBe(true);
    }
    const saved = store.exportDocument();
    const route = saved.nodes.find((n) => n.id === "route");
    expect(route?.geometryData?.flowStyle?.kind).toBe(editable ? "glow" : undefined);
    expect(route?.motion?.trace?.progress).toBe(editable ? 100 : undefined);
    if (editable)
      expect(saved.nodes.find((n) => n.id === "route")?.geometryData?.flowSpeed).toBe(65);
    expect(saved.nodes.find((n) => n.id === "route")?.geometryData?.flowEnabled ?? false).toBe(
      editable,
    );
    expect(saved.topologicalConnections).toEqual(buildTopologyDocument().topologicalConnections);
  },
);

it.each([true, false])("edits local emphasis (editable %s)", async (editable) => {
  const { container, store } = mountEditor({
    document: buildTopologyDocument(),
    selectedNodeId: "source",
    editable,
  });
  const click = async (el: HTMLElement) => {
    el.click();
    await nextTick();
  };
  const tab = (title: string) =>
    [...container.querySelectorAll<HTMLElement>("[role=tab]")].find(
      (t) => t.textContent?.trim() === title,
    )!;
  await click(tab("动效"));
  const select = container.querySelector<HTMLSelectElement>("[name=emphasis]")!;
  expect(select.disabled).toBe(!editable);
  const change = () => {
    select.value = "blink";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  change();
  await nextTick();
  expect(store.exportDocument().nodes[0]?.motion?.emphasis?.kind).toBe(
    editable ? "blink" : undefined,
  );
});

import { fanImages, verifyBitmap } from "../../../editor-core/src/__tests__/bitmapFixture";
it("authors a bitmap fan", async () => {
  const { container, store } = mountEditor({
    document: buildDocument([{ ...buildNode("node-a", "Fan"), type: "fan" }]),
  });
  store.setMaterials(fanImages);
  await nextTick();
  await verifyBitmap(container, async (el) => {
    el.click();
    await nextTick();
  });
  expect(store.nodes[0]?.frameAsset).toMatchObject({ types: ["front", "back"], end: 1 });
  expect(store.nodes[0]?.bitmapLayers?.map((l) => l.type)).toEqual(["back", "front", "wheel"]);
});
