import { createUuid } from "@ek-aiot/uuid";
import { createApp, defineComponent, h, nextTick } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";

import VisualConnectionPromotionPanel from "../app/components/panels/node/VisualConnectionPromotionPanel.vue";
import { provideEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "../app/resolveEditorUiTheme";
import { resolveEditorMessages } from "../i18n/messages";
import { createEditorStore } from "../stores/editor.store";
import { provideEditorStore } from "../stores/editorStoreContext";
import { EditorSchemaVersion, type EditorDocument, type NodeInstance } from "../types/schema";

function buildNode(
  id: string,
  x: number,
  role: "inlet" | "outlet",
  portId: string,
  y = 0,
): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x,
      y,
      width: 40,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#000000",
      strokeWidth: 1,
    },
    connectionPorts: [
      {
        id: portId,
        name: portId,
        role,
        category: "process-piping",
        medium: "water",
        position: { x: role === "outlet" ? 1 : 0, y: 0.5 },
        outward: { x: role === "outlet" ? 1 : -1, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildPipe(): NodeInstance {
  return {
    id: "visual-pipe",
    type: "pipe_path",
    name: "Visual pipe",
    visual: {
      x: 40,
      y: 16,
      width: 120,
      height: 8,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 4 },
        { x: 120, y: 4 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 400, height: 240 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [
      buildNode("pump", 0, "outlet", "discharge"),
      buildNode("pump-2", 0, "outlet", "discharge", 120),
      buildNode("tank", 160, "inlet", "inlet"),
      buildNode("tank-2", 160, "inlet", "inlet", 120),
      buildPipe(),
    ],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

async function choose(container: HTMLElement, name: string, value: string): Promise<void> {
  const select = container.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
  if (!select) throw new Error(`Missing ${name} select`);
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await nextTick();
}

describe("visual connection promotion panel", () => {
  it("requires the user to select every endpoint ID before promotion", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = createEditorStore(`visual-promotion-${createUuid()}`)();
    expect(store.resetDocument(buildDocument(), "test")).toMatchObject({ status: "applied" });
    const pipe = store.nodes.find((node) => node.id === "visual-pipe");
    if (!pipe) throw new Error("Missing visual pipe fixture");
    const pipeProp = structuredClone(pipe) as NodeInstance;

    const root = defineComponent({
      setup() {
        provideEditorStore(store);
        const themeTokens = resolveEditorUiThemeTokens("light");
        provideEditorUiRuntime({
          themeMode: "light",
          resolvedTheme: "light",
          locale: "zh-CN",
          messages: resolveEditorMessages("zh-CN", {}),
          themeTokens,
          cssVars: toEditorCssVars(themeTokens),
          connectionPortEditTarget: null,
          setConnectionPortEditTarget: () => undefined,
        });
        return () => h(VisualConnectionPromotionPanel, { node: pipeProp, editable: true });
      },
    });
    const container = document.createElement("div");
    const app = createApp(root);
    app.use(pinia);
    app.mount(container);

    const button = container.querySelector<HTMLButtonElement>("button[data-promote-connection]");
    expect(button?.disabled).toBe(true);

    await choose(container, "promotion-source-node", "pump");
    await choose(container, "promotion-source-port", "discharge");
    await choose(container, "promotion-target-node", "tank");
    expect(button?.disabled).toBe(true);
    await choose(container, "promotion-target-port", "inlet");
    expect(button?.disabled).toBe(false);
    button?.click();
    await nextTick();

    expect(store.nodes.some((node) => node.id === "visual-pipe")).toBe(false);
    expect(store.document.topologicalConnections).toHaveLength(1);
    expect(store.document.topologicalConnections[0]).toMatchObject({
      source: { nodeId: "pump", portId: "discharge" },
      target: { nodeId: "tank", portId: "inlet" },
    });
    expect(store.nodes.some((node) => node.type === "connection_route")).toBe(true);

    app.unmount();
  });
});
