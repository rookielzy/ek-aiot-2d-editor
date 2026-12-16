import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { createApp, defineComponent, h, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";

import {
  EditorSchemaVersion,
  type ConnectionPortCatalog,
  type ConnectionPortEditTarget,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

const CUSTOM_CATALOG: ConnectionPortCatalog = {
  categories: [
    { id: "process-piping", label: "主机工艺管道" },
    { id: "known-history", label: "主机历史回路" },
  ],
  media: [{ id: "steam", label: "主机蒸汽" }],
};
import ConnectionPortsPanel from "../app/components/panels/node/ConnectionPortsPanel.vue";
import { provideEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "../app/resolveEditorUiTheme";
import { resolveEditorMessages } from "../i18n/messages";
import { createEditorStore } from "../stores/editor.store";
import { provideEditorStore } from "../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../stores/editorStoreRuntime";

function buildNode(id = "equipment"): NodeInstance {
  return {
    id,
    type: "rect",
    name: "Equipment",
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
      stroke: "#000000",
      strokeWidth: 1,
    },
    connectionPorts: [
      {
        id: "supply",
        name: "Supply",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
      {
        id: "return",
        name: "Return",
        role: "inlet",
        category: "process-piping",
        position: { x: 0, y: 0.5 },
        outward: { x: -1, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function click(button: Element | null): void {
  if (!(button instanceof HTMLButtonElement)) throw new Error("Missing button");
  button.click();
}

describe("Vue connection ports panel", () => {
  it("creates the first port from a transient placement draft and cancels without mutation", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`connection-port-add-${createUuid()}`)();
    const emptyNode = buildNode();
    delete emptyNode.connectionPorts;
    store.resetDocument(
      {
        schemaVersion: EditorSchemaVersion,
        canvas: store.exportDocument().canvas,
        nodes: [emptyNode],
        topologicalConnections: [],
        dataSources: { connections: {}, bindings: {} },
      },
      "test",
    );
    const target = ref<ConnectionPortEditTarget | null>(null);
    const messages = resolveEditorMessages("zh-CN", {});
    const themeTokens = resolveEditorUiThemeTokens("light");
    const root = defineComponent({
      setup() {
        provideEditorStore(store);
        provideEditorUiRuntime({
          themeMode: "light",
          resolvedTheme: "light",
          locale: "zh-CN",
          messages,
          themeTokens,
          cssVars: toEditorCssVars(themeTokens),
          get connectionPortEditTarget() {
            return target.value;
          },
          setConnectionPortEditTarget(nextTarget) {
            target.value = nextTarget;
          },
        });
        return () => {
          const node = store.nodes.find((candidate) => candidate.id === "equipment");
          return node ? h(ConnectionPortsPanel, { node, editable: true }) : null;
        };
      },
    });
    const container = document.createElement("div");
    const app = createApp(root);
    app.mount(container);

    expect(container.textContent).toContain("共 0 个");
    click(
      [...container.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("编辑端口"),
      ) ?? null,
    );
    await nextTick();
    click(container.querySelector('[data-testid="connection-port-add"]'));
    await nextTick();
    expect(target.value).toEqual({ nodeId: "equipment", placement: "placing" });

    const stableRevision = store.documentRevision;
    click(container.querySelector('[data-testid="connection-port-cancel"]'));
    await nextTick();
    expect(store.documentRevision).toBe(stableRevision);
    expect(store.nodes[0]?.connectionPorts).toBeUndefined();

    target.value = {
      nodeId: "equipment",
      placement: { position: { x: 0.25, y: 0.5 }, outward: { x: -1, y: 0 } },
    };
    await nextTick();
    const confirm = container.querySelector('[data-testid="connection-port-confirm"]');
    expect(confirm).toBeInstanceOf(HTMLButtonElement);
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    const role = container.querySelector('[data-testid="connection-port-role"]');
    if (!(role instanceof HTMLSelectElement)) throw new Error("Missing role select");
    role.value = "outlet";
    role.dispatchEvent(new Event("change", { bubbles: true }));
    const medium = container.querySelector('[data-testid="connection-port-medium"]');
    if (!(medium instanceof HTMLSelectElement)) throw new Error("Missing medium select");
    expect([...medium.options].map(({ value }) => value)).toEqual(["", "water"]);
    medium.value = "water";
    medium.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    click(confirm);
    await nextTick();

    expect(store.documentRevision).toBe(stableRevision + 1);
    expect(store.nodes[0]?.connectionPorts?.[0]).toMatchObject({
      name: "端口 1",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0.25, y: 0.5 },
      outward: { x: -1, y: 0 },
    });
    expect(target.value).toEqual({
      nodeId: "equipment",
      selectedPortId: store.nodes[0]?.connectionPorts?.[0]?.id,
    });
    app.unmount();
  });

  it("enters, selects, commits once, cancels, and exits through canonical shell state", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`connection-ports-${createUuid()}`)();
    const historicalNode = buildNode();
    historicalNode.connectionPorts![0]!.category = "missing-category";
    historicalNode.connectionPorts![0]!.medium = "missing-medium";
    const targetNode = buildNode("target");
    targetNode.connectionPorts = [targetNode.connectionPorts![1]!];
    targetNode.visual.x = 320;
    store.resetDocument(
      {
        schemaVersion: EditorSchemaVersion,
        canvas: store.exportDocument().canvas,
        nodes: [historicalNode, targetNode],
        topologicalConnections: [],
        dataSources: { connections: {}, bindings: {} },
      },
      "test",
    );
    const target = ref<ConnectionPortEditTarget | null>(null);
    const patchPort = vi.spyOn(store, "patchInstanceConnectionPort");
    const messages = resolveEditorMessages("zh-CN", {});
    const themeTokens = resolveEditorUiThemeTokens("light");
    const root = defineComponent({
      setup() {
        provideEditorStore(store);
        provideEditorUiRuntime({
          themeMode: "light",
          resolvedTheme: "light",
          locale: "zh-CN",
          messages,
          themeTokens,
          cssVars: toEditorCssVars(themeTokens),
          connectionPortCatalog: CUSTOM_CATALOG,
          get connectionPortEditTarget() {
            return target.value;
          },
          setConnectionPortEditTarget(nextTarget) {
            target.value = nextTarget;
          },
        });
        return () => {
          const node = store.nodes.find((candidate) => candidate.id === "equipment");
          return node ? h(ConnectionPortsPanel, { node, editable: true }) : null;
        };
      },
    });
    const container = document.createElement("div");
    const app = createApp(root);
    app.mount(container);

    expect(container.textContent).toContain("共 2 个");
    click(
      [...container.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("编辑端口"),
      ) ?? null,
    );
    await nextTick();
    expect(target.value).toEqual({ nodeId: "equipment", selectedPortId: "supply" });

    const categorySelect = container.querySelector(
      '[data-testid="connection-port-existing-category"]',
    );
    const mediumSelect = container.querySelector('[data-testid="connection-port-existing-medium"]');
    if (!(categorySelect instanceof HTMLSelectElement)) {
      throw new Error("Missing existing category select");
    }
    if (!(mediumSelect instanceof HTMLSelectElement)) {
      throw new Error("Missing existing medium select");
    }
    expect(categorySelect.value).toBe("missing-category");
    expect(categorySelect.selectedOptions[0]?.disabled).toBe(true);
    expect(categorySelect.textContent).toContain("主机工艺管道");
    expect(categorySelect.textContent).toContain("missing-category");
    expect(mediumSelect.value).toBe("missing-medium");
    expect(mediumSelect.selectedOptions[0]?.disabled).toBe(true);
    expect(mediumSelect.textContent).toContain("主机蒸汽");
    expect(mediumSelect.textContent).toContain("missing-medium");

    const nameInput = container.querySelector('[data-testid="connection-port-name"]');
    if (!(nameInput instanceof HTMLInputElement)) throw new Error("Missing name input");
    const revision = store.documentRevision;
    nameInput.focus();
    nameInput.value = "  Chilled supply  ";
    nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    nameInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    nameInput.blur();
    await nextTick();
    expect(patchPort).toHaveBeenCalledTimes(1);
    expect(patchPort.mock.results[0]?.value).toMatchObject({ status: "changed" });
    expect(store.documentRevision).toBe(revision + 1);
    expect(store.nodes[0]?.connectionPorts?.[0]?.name).toBe("Chilled supply");
    expect(store.nodes[0]?.connectionPorts?.[0]).toMatchObject({
      category: "missing-category",
      medium: "missing-medium",
    });

    const positionXInput = container.querySelector('[data-testid="connection-port-position-x"]');
    const positionYInput = container.querySelector('[data-testid="connection-port-position-y"]');
    const angleInput = container.querySelector('[data-testid="connection-port-direction-angle"]');
    if (!(positionXInput instanceof HTMLInputElement)) throw new Error("Missing port X input");
    if (!(positionYInput instanceof HTMLInputElement)) throw new Error("Missing port Y input");
    if (!(angleInput instanceof HTMLInputElement)) throw new Error("Missing port angle input");
    expect([positionXInput.value, positionYInput.value, angleInput.value]).toEqual([
      "100",
      "50",
      "0",
    ]);

    const geometryRevision = store.documentRevision;
    positionXInput.focus();
    positionXInput.value = "25";
    positionXInput.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.connectionPorts?.[0]?.position.x).toBe(1);
    expect(
      getEditorStoreRuntime(store)?.getStageProjection().nodes[0]?.connectionPorts?.[0]?.position.x,
    ).toBe(0.25);
    positionXInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    positionXInput.blur();
    await nextTick();
    expect(store.documentRevision).toBe(geometryRevision + 1);
    expect(store.nodes[0]?.connectionPorts?.[0]).toMatchObject({
      position: { x: 0.25, y: 0.5 },
      outward: { x: 1, y: 0 },
    });

    const invalidRevision = store.documentRevision;
    positionYInput.focus();
    positionYInput.value = "101";
    positionYInput.dispatchEvent(new Event("input", { bubbles: true }));
    positionYInput.blur();
    await nextTick();
    expect(store.documentRevision).toBe(invalidRevision);
    expect(positionYInput.value).toBe("50");

    angleInput.focus();
    angleInput.value = "90";
    angleInput.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.connectionPorts?.[0]?.outward).toEqual({ x: 1, y: 0 });
    expect(
      getEditorStoreRuntime(store)?.getStageProjection().nodes[0]?.connectionPorts?.[0]?.outward,
    ).toEqual({ x: 0, y: 1 });
    angleInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    angleInput.blur();
    await nextTick();
    expect(store.documentRevision).toBe(invalidRevision);
    expect(angleInput.value).toBe("0");

    angleInput.focus();
    angleInput.value = "90";
    angleInput.dispatchEvent(new Event("input", { bubbles: true }));
    angleInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    angleInput.blur();
    await nextTick();
    expect(store.documentRevision).toBe(invalidRevision + 1);
    expect(store.nodes[0]?.connectionPorts?.[0]).toMatchObject({
      position: { x: 0.25, y: 0.5 },
      outward: { x: 0, y: 1 },
    });

    const descriptionInput = container.querySelector('[data-testid="connection-port-description"]');
    if (!(descriptionInput instanceof HTMLInputElement)) {
      throw new Error("Missing description input");
    }
    const descriptionRevision = store.documentRevision;
    descriptionInput.focus();
    descriptionInput.value = "  Primary loop  ";
    descriptionInput.dispatchEvent(new Event("input", { bubbles: true }));
    descriptionInput.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
    await nextTick();
    expect(store.documentRevision).toBe(descriptionRevision + 1);
    expect(store.nodes[0]?.connectionPorts?.[0]?.description).toBe("Primary loop");

    const stableRevision = store.documentRevision;
    nameInput.focus();
    nameInput.value = "   ";
    nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    nameInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    nameInput.blur();
    await nextTick();
    expect(store.documentRevision).toBe(stableRevision);
    expect(nameInput.value).toBe("Chilled supply");

    const roleSelect = container.querySelector('[data-testid="connection-port-existing-role"]');
    if (!(roleSelect instanceof HTMLSelectElement)) {
      throw new Error("Missing existing role select");
    }
    roleSelect.value = "inlet";
    roleSelect.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.connectionPorts?.[0]?.role).toBe("inlet");

    mediumSelect.value = "steam";
    mediumSelect.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.connectionPorts?.[0]?.medium).toBe("steam");
    expect(JSON.stringify(store.exportDocument())).not.toContain("主机蒸汽");

    categorySelect.value = "process-piping";
    categorySelect.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.connectionPorts?.[0]?.category).toBe("process-piping");

    mediumSelect.value = "";
    mediumSelect.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.nodes[0]?.connectionPorts?.[0]).not.toHaveProperty("medium");

    roleSelect.value = "outlet";
    roleSelect.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(
      store.createTopologyConnection({
        source: { nodeId: "equipment", portId: "supply" },
        target: { nodeId: "target", portId: "return" },
      }),
    ).toMatchObject({ status: "changed" });
    await nextTick();
    expect(roleSelect.disabled).toBe(true);
    expect(categorySelect.disabled).toBe(true);
    expect(mediumSelect.disabled).toBe(true);
    expect(positionXInput.disabled).toBe(false);
    expect(positionYInput.disabled).toBe(false);
    expect(angleInput.disabled).toBe(false);
    expect(container.textContent).toContain(messages.nodeBusiness.occupiedPortSemanticsLocked);
    const occupiedPortItem = container.querySelector('[data-port-id="supply"]');
    expect(occupiedPortItem?.getAttribute("data-occupied")).toBe("true");
    expect(occupiedPortItem?.textContent).toContain("已占用");
    const deletePortButton = container.querySelector('[data-testid="connection-port-delete"]');
    if (!(deletePortButton instanceof HTMLButtonElement)) {
      throw new Error("Missing delete port button");
    }
    expect(deletePortButton.disabled).toBe(true);
    expect(nameInput.disabled).toBe(false);
    expect(descriptionInput.disabled).toBe(false);

    const semanticRevision = store.documentRevision;
    nameInput.focus();
    nameInput.value = "cancelled";
    nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    nameInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    nameInput.blur();
    await nextTick();
    expect(store.documentRevision).toBe(semanticRevision);
    expect(nameInput.value).toBe("Chilled supply");

    click(container.querySelector('[data-port-id="return"]'));
    await nextTick();
    expect(deletePortButton.disabled).toBe(false);
    const deleteRevision = store.documentRevision;
    click(deletePortButton);
    await nextTick();
    expect(store.documentRevision).toBe(deleteRevision + 1);
    expect(store.nodes[0]?.connectionPorts?.map(({ id }) => id)).toEqual(["supply"]);
    expect(target.value).toEqual({ nodeId: "equipment", selectedPortId: "supply" });

    click(
      [...container.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("完成"),
      ) ?? null,
    );
    await nextTick();
    expect(target.value).toBeNull();
    expect(container.querySelector('[data-testid="connection-port-name"]')).toBeNull();
    app.unmount();
  });
});
