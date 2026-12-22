import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { createUuid } from "@ek-aiot/uuid";
import { createApp, defineComponent, h, nextTick } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type CreateStageOptions,
  type EditorDocument,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import CanvasHost from "../canvas/CanvasHost.vue";
import EditorShell from "../app/EditorShell.vue";
import { resolveEditorMessages } from "../i18n/messages";
import { provideEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "../app/resolveEditorUiTheme";
import { createEditorStore } from "../stores/editor.store";
import { provideEditorOwner, provideEditorStore } from "../stores/editorStoreContext";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("../canvas/createStage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/createStage")>()),
  createStage: createStageMock,
}));

function createDocument(): EditorDocument {
  const visual = {
    x: 10,
    y: 20,
    width: 40,
    height: 40,
    rotation: 0,
    zIndex: 0,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
    visible: true,
    fill: "#ffffff",
    stroke: "#0f172a",
    strokeWidth: 2,
  };
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    dataSources: { connections: {}, bindings: {} },
    nodes: [
      {
        id: "device",
        type: "rect",
        name: "Device",
        visual,
        connectionPorts: [
          {
            id: "outlet",
            name: "Outlet",
            role: "outlet",
            category: "process-piping",
            position: { x: 1, y: 0.5 },
            outward: { x: 1, y: 0 },
          },
        ],
        businessData: { dataBindings: [] },
      },
      {
        id: "target",
        type: "rect",
        name: "Target",
        visual: { ...visual, x: 160 },
        connectionPorts: [
          {
            id: "inlet",
            name: "Inlet",
            role: "inlet",
            category: "process-piping",
            position: { x: 0, y: 0.5 },
            outward: { x: -1, y: 0 },
          },
        ],
        businessData: { dataBindings: [] },
      },
      {
        id: "route",
        type: "connection_route",
        name: "Route",
        visual: { ...visual, x: 50, width: 110, height: 8, strokeWidth: 4 },
        geometryData: {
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
        },
        businessData: { dataBindings: [] },
      },
    ],
    topologicalConnections: [
      {
        id: "connection",
        source: { nodeId: "device", portId: "outlet" },
        target: { nodeId: "target", portId: "inlet" },
        routeNodeId: "route",
      },
    ],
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
    clientToWorldPoint: vi.fn(() => null),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    cancelActivePreview: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    destroy: vi.fn(),
  };
}

describe("CanvasHost transform recovery", () => {
  it("restores committed device and connection route nodes after a failed visual commit", () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = createEditorStore(`canvas-transform-recovery-${createUuid()}`)();
    expect(store.resetDocument(createDocument(), "test")).toMatchObject({ status: "applied" });
    vi.spyOn(store, "moveNodes").mockReturnValue({
      status: "failed",
      reason: "execution-error",
      message: "blocked",
      domainError: { code: "route_not_found", message: "blocked", details: {} },
    });
    const stage = createStageHandle();
    createStageMock.mockReturnValue(stage);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );

    const root = defineComponent({
      setup() {
        provideEditorStore(store);
        provideEditorOwner({});
        const themeTokens = resolveEditorUiThemeTokens("light");
        provideEditorUiRuntime({
          themeMode: "light",
          resolvedTheme: "light",
          locale: "zh-CN",
          messages: resolveEditorMessages("zh-CN", {}),
          themeTokens,
          cssVars: toEditorCssVars(themeTokens),
          connectionPortEditTarget: null,
          setConnectionPortEditTarget: vi.fn(),
        });
        return () => h(CanvasHost, { mode: EditorMode.EDIT, bindingValues: {} });
      },
    });
    const container = document.createElement("div");
    const app = createApp(root);
    app.use(pinia);
    app.mount(container);

    const options = createStageMock.mock.calls[0]?.[1] as CreateStageOptions | undefined;
    if (!options) throw new Error("Missing Stage options");
    options.onNodesVisualPatch?.([{ id: "device", patch: { x: 80, y: 20 } }]);

    expect(store.moveNodes).toHaveBeenCalledOnce();
    expect(stage.setNodes).toHaveBeenCalledTimes(2);
    const recoveredNodes = vi.mocked(stage.setNodes).mock.calls[1]?.[0];
    expect(recoveredNodes?.find((node) => node.id === "device")?.visual.x).toBe(10);
    expect(recoveredNodes?.find((node) => node.id === "route")?.geometryData?.points).toEqual([
      { x: 0, y: 4 },
      { x: 110, y: 4 },
    ]);

    app.unmount();
    vi.unstubAllGlobals();
  });

  it("bridges a canonical stage port-geometry intent through one core command", () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const storeId = `canvas-port-geometry-${createUuid()}`;
    const store = createEditorStore(storeId)();
    expect(store.resetDocument(createDocument(), "test")).toMatchObject({ status: "applied" });
    store.setSelectedNodeIds(["device"]);
    const patchPort = vi.spyOn(store, "patchInstanceConnectionPort");
    const stage = createStageHandle();
    createStageMock.mockReturnValue(stage);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const container = document.createElement("div");
    const app = createApp(EditorShell, { storeId });
    app.use(pinia);
    app.mount(container);
    const options = createStageMock.mock.calls[createStageMock.mock.calls.length - 1]?.[1] as
      | CreateStageOptions
      | undefined;
    if (!options) throw new Error("Missing Stage options");
    const revision = store.documentRevision;

    options.onConnectionPortEditIntent?.({
      kind: "update-geometry",
      nodeId: "device",
      portId: "outlet",
      patch: { position: { x: 0.25, y: 0.75 } },
    });

    expect(store.documentRevision).toBe(revision + 1);
    expect(patchPort).toHaveBeenCalledOnce();
    expect(store.nodes[0]?.connectionPorts?.[0]).toMatchObject({
      position: { x: 0.25, y: 0.75 },
      outward: { x: 1, y: 0 },
    });
    expect(store.exportDocument().topologicalConnections).toEqual([
      expect.objectContaining({ id: "connection", routeNodeId: "route" }),
    ]);
    expect(store.nodes.find((node) => node.id === "route")?.geometryData).toMatchObject({
      kind: "connection_route",
      connectionId: "connection",
    });
    expect(store.exportDocument().nodes[0]?.connectionPorts?.[0]).not.toHaveProperty("angle");
    const revisionAfterCommit = store.documentRevision;
    app.unmount();
    options.onConnectionPortEditIntent?.({
      kind: "update-geometry",
      nodeId: "device",
      portId: "outlet",
      patch: { position: { x: 0.5, y: 0.5 } },
    });
    expect(patchPort).toHaveBeenCalledOnce();
    expect(store.documentRevision).toBe(revisionAfterCommit);
    vi.unstubAllGlobals();
  });

  it("ignores synthetic port intents while readonly", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const storeId = `canvas-port-readonly-${createUuid()}`;
    const store = createEditorStore(storeId)();
    expect(store.resetDocument(createDocument(), "test")).toMatchObject({ status: "applied" });
    const stage = createStageHandle();
    createStageMock.mockReturnValue(stage);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const app = createApp(EditorShell, { storeId, mode: EditorMode.DISPLAY });
    app.use(pinia);
    app.mount(document.createElement("div"));
    const options = createStageMock.mock.calls[createStageMock.mock.calls.length - 1]?.[1] as
      | CreateStageOptions
      | undefined;
    if (!options) throw new Error("Missing Stage options");
    vi.mocked(stage.setConnectionPortEditTarget).mockClear();

    options.onConnectionPortEditIntent?.({
      kind: "select",
      nodeId: "device",
      portId: "outlet",
    });
    await nextTick();

    expect(stage.setConnectionPortEditTarget).not.toHaveBeenCalled();
    app.unmount();
    vi.unstubAllGlobals();
  });

  it("restores canonical port and route nodes after a rejected port-geometry command", () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const storeId = `canvas-port-geometry-recovery-${createUuid()}`;
    const store = createEditorStore(storeId)();
    expect(store.resetDocument(createDocument(), "test")).toMatchObject({ status: "applied" });
    store.setSelectedNodeIds(["device"]);
    const patchPort = vi.spyOn(store, "patchInstanceConnectionPort").mockReturnValue({
      status: "failed",
      reason: "execution-error",
      message: "blocked",
      domainError: { code: "route_not_found", message: "blocked", details: {} },
    });
    const stage = createStageHandle();
    createStageMock.mockReturnValue(stage);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const container = document.createElement("div");
    const app = createApp(EditorShell, { storeId });
    app.use(pinia);
    app.mount(container);
    const options = createStageMock.mock.calls[createStageMock.mock.calls.length - 1]?.[1] as
      | CreateStageOptions
      | undefined;
    if (!options) throw new Error("Missing Stage options");
    const revision = store.documentRevision;
    vi.mocked(stage.setNodes).mockClear();

    options.onConnectionPortEditIntent?.({
      kind: "update-geometry",
      nodeId: "device",
      portId: "outlet",
      patch: { position: { x: 0.25, y: 0.75 } },
    });

    expect(patchPort).toHaveBeenCalledOnce();
    expect(store.documentRevision).toBe(revision);
    expect(stage.setNodes).toHaveBeenCalledOnce();
    const recoveredNodes = vi.mocked(stage.setNodes).mock.calls[0]?.[0];
    expect(
      recoveredNodes?.find((node) => node.id === "device")?.connectionPorts?.[0]?.position,
    ).toEqual({ x: 1, y: 0.5 });
    expect(recoveredNodes?.find((node) => node.id === "route")?.geometryData?.points).toEqual([
      { x: 0, y: 4 },
      { x: 110, y: 4 },
    ]);

    patchPort.mockImplementationOnce(() => {
      throw new Error("store rejected");
    });
    vi.mocked(stage.setNodes).mockClear();
    expect(() =>
      options.onConnectionPortEditIntent?.({
        kind: "update-geometry",
        nodeId: "device",
        portId: "outlet",
        patch: { position: { x: 0.5, y: 0.5 } },
      }),
    ).not.toThrow();
    expect(stage.setNodes).toHaveBeenCalledOnce();
    app.unmount();
    vi.unstubAllGlobals();
  });

  it("clears the shell port-edit target when the document lifecycle is replaced", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const storeId = `canvas-port-document-replace-${createUuid()}`;
    const store = createEditorStore(storeId)();
    expect(store.resetDocument(createDocument(), "test")).toMatchObject({ status: "applied" });
    const stage = createStageHandle();
    createStageMock.mockReturnValue(stage);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const app = createApp(EditorShell, { storeId });
    app.use(pinia);
    app.mount(document.createElement("div"));
    const options = createStageMock.mock.calls[createStageMock.mock.calls.length - 1]?.[1] as
      | CreateStageOptions
      | undefined;
    if (!options) throw new Error("Missing Stage options");

    options.onConnectionPortEditIntent?.({
      kind: "select",
      nodeId: "device",
      portId: "outlet",
    });
    await nextTick();
    expect(stage.setConnectionPortEditTarget).toHaveBeenLastCalledWith({
      nodeId: "device",
      selectedPortId: "outlet",
    });
    vi.mocked(stage.setConnectionPortEditTarget).mockClear();

    const replacement = createDocument();
    replacement.nodes[0]!.name = "Replacement device";
    store.resetDocument(replacement, "host document changed");
    await nextTick();

    expect(stage.setConnectionPortEditTarget).toHaveBeenLastCalledWith(null);
    app.unmount();
    vi.unstubAllGlobals();
  });
});
