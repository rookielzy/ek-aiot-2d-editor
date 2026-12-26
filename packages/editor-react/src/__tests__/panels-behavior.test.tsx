import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import {
  CanvasSizeMode,
  EditorLayout,
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  createStage,
  type ConnectionPortCatalog,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

const CUSTOM_CONNECTION_PORT_CATALOG: ConnectionPortCatalog = {
  categories: [
    { id: "process-piping", label: "主机工艺管道" },
    { id: "known-history", label: "主机历史回路" },
  ],
  media: [{ id: "steam", label: "主机蒸汽" }],
};

import { ReactEditorShell } from "../ReactEditorShell";
import { CanvasSettingsPanel } from "../components/panels/CanvasSettingsPanel";
import { NodePropertiesPanel } from "../components/panels/NodePropertiesPanel";
import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { DEFAULT_REACT_EDITOR_MESSAGES } from "../i18n/messages";
import { createBuiltinMaterials } from "../materials";
import { MaterialMergeStrategy } from "../materials/resolve";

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
    businessData: {
      dataBindings: [],
    },
  };
}

function createPipeNode(id: string): NodeInstance {
  return {
    ...createRectNode(id),
    type: "pipe_path",
    name: "Pipe",
    visual: { ...createRectNode(id).visual, strokeWidth: 4, stroke: "#0f766e" },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 120, y: 0 },
      ],
      cornerRadius: 1,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      flowEnabled: false,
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

function createHostMaterial(): MaterialItem {
  return {
    type: "host_rect",
    name: "Host Rect",
    category: "basic_shape",
    thumbnail: "",
    defaultVisual: { width: 100, height: 80, renderType: "rect" },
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

function setNativeValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(input.constructor.prototype, "value");
  descriptor?.set?.call(input, value);
}

async function changeInput(
  input: HTMLInputElement | HTMLSelectElement,
  value: string,
): Promise<void> {
  await act(async () => {
    setNativeValue(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function click(element: Element | null): Promise<void> {
  if (!(element instanceof HTMLElement)) throw new Error("Missing element");
  await act(async () => {
    element.click();
  });
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());
});

describe("React sidebar panels behavior", () => {
  it("ReactEditorShell 默认布局遵循 edit full / display canvas-only，显式 full display 只读", async () => {
    const edit = await render(<ReactEditorShell />);
    expect(edit.container.textContent).toContain("物料");
    expect(edit.container.textContent).toContain("画布设置");
    expect(edit.container.querySelector(".ek-editor-react-canvas-host")).not.toBeNull();
    await act(async () => edit.root.unmount());

    const display = await render(<ReactEditorShell initialMode={EditorMode.DISPLAY} />);
    expect(display.container.textContent).not.toContain("物料");
    expect(display.container.textContent).not.toContain("画布设置");
    await act(async () => display.root.unmount());

    const forced = await render(
      <ReactEditorShell initialMode={EditorMode.DISPLAY} layout={EditorLayout.FULL} />,
    );
    expect(forced.container.textContent).toContain("物料");
    const firstInput = forced.container.querySelector('[role="tabpanel"] select');
    if (!(firstInput instanceof HTMLInputElement || firstInput instanceof HTMLSelectElement)) {
      throw new Error("Missing control");
    }
    expect(firstInput.disabled).toBe(true);
    await act(async () => forced.root.unmount());
  });

  it("material resolver append/replace 会 clone runtime material 并写入 controller state", async () => {
    const hostMaterial = createHostMaterial();
    const controller = createEditorController();
    const view = await render(
      <ReactEditorShell
        controller={controller}
        materials={[hostMaterial]}
        materialMergeStrategy={MaterialMergeStrategy.REPLACE}
      />,
    );

    expect(controller.getSnapshot().materials.map((item) => item.type)).toEqual(["host_rect"]);
    hostMaterial.name = "Mutated";
    expect(controller.getSnapshot().materials[0]?.name).toBe("Host Rect");
    await act(async () => view.root.unmount());
  });

  it("CanvasSettingsPanel 通过 controller actions 修改 canvas/snapping，readonly handler no-op", async () => {
    const controller = createEditorController();
    const { container, root } = await render(
      <EditorControllerProvider controller={controller}>
        <CanvasSettingsPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );

    const sizeMode = container.querySelector("select");
    if (!(sizeMode instanceof HTMLSelectElement)) throw new Error("Missing size mode select");
    await changeInput(sizeMode, CanvasSizeMode.FIXED);
    expect(controller.getSnapshot().document.canvas.sizeMode).toBe(CanvasSizeMode.FIXED);

    const widthInput = [...container.querySelectorAll("input")].find(
      (input) => input.previousSibling?.textContent === "宽",
    );
    if (!(widthInput instanceof HTMLInputElement)) throw new Error("Missing width input");
    await act(async () => widthInput.focus());
    await changeInput(widthInput, "1024");
    expect(controller.getSnapshot().document.canvas.fixedSize.width).not.toBe(1024);
    await act(async () => widthInput.blur());
    expect(controller.getSnapshot().document.canvas.fixedSize.width).toBe(1024);

    const readonlySpy = vi.spyOn(controller.actions, "setGridEnabled");
    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasSettingsPanel editable={false} messages={DEFAULT_REACT_EDITOR_MESSAGES} />
        </EditorControllerProvider>,
      );
    });
    const gridCheckbox = [...container.querySelectorAll('input[type="checkbox"]')][0];
    if (!(gridCheckbox instanceof HTMLInputElement)) throw new Error("Missing grid checkbox");
    gridCheckbox.checked = !gridCheckbox.checked;
    gridCheckbox.dispatchEvent(new Event("change", { bubbles: true }));
    expect(readonlySpy).not.toHaveBeenCalled();

    await act(async () => root.unmount());
  });

  it("NodePropertiesPanel 路由单选节点，外观和几何 draft 通过 controller 提交并支持 Escape 回滚", async () => {
    const node = createRectNode("n1");
    const controller = createEditorController({
      initialDocument: createDoc([node]),
      initialSession: { materials: createBuiltinMaterials(), selectedNodeIds: ["n1"] },
    });

    const { container, root } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );

    expect(container.textContent).toContain("外观");
    expect(container.textContent).toContain("几何");

    const fillInput = container.querySelector('input[type="color"]');
    if (!(fillInput instanceof HTMLInputElement)) throw new Error("Missing fill input");
    await changeInput(fillInput, "#ff0000");
    expect(controller.getSnapshot().singleSelectedNode?.visual.fill).toBe("#ff0000");

    const xInput = [...container.querySelectorAll('input[type="number"]')].find(
      (input) => input.previousSibling?.textContent === "X",
    );
    if (!(xInput instanceof HTMLInputElement)) throw new Error("Missing X input");
    await act(async () => {
      xInput.focus();
      xInput.value = "bad";
      xInput.dispatchEvent(new Event("input", { bubbles: true }));
      xInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      xInput.blur();
    });
    expect(controller.getSnapshot().singleSelectedNode?.visual.x).toBe(0);

    await act(async () => {
      xInput.focus();
    });
    await changeInput(xInput, "42");
    await act(async () => {
      xInput.blur();
    });
    expect(controller.getSnapshot().singleSelectedNode?.visual.x).toBe(42);

    await act(async () => root.unmount());
  });

  it("连接端口面板进入同一身份并让标签终点只提交一次", async () => {
    const node = createRectNode("equipment");
    node.connectionPorts = [
      {
        id: "supply",
        name: "Supply",
        role: "outlet",
        category: "missing-category",
        medium: "missing-medium",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
      {
        id: "legacy",
        name: "Supply",
        role: "inlet",
        category: "process-piping",
        position: { x: 0, y: 0.5 },
        outward: { x: -1, y: 0 },
      },
    ];
    const target = createRectNode("target");
    target.connectionPorts = [{ ...node.connectionPorts[1]!, id: "return" }];
    target.visual.x = 320;
    const controller = createEditorController({
      initialDocument: createDoc([node, target]),
      initialSession: { materials: createBuiltinMaterials(), selectedNodeIds: ["equipment"] },
    });
    const patchPort = vi.spyOn(controller.actions, "patchInstanceConnectionPort");

    function Harness() {
      const [target, setTarget] = useState<
        import("@ek-aiot/2d-editor-core").ConnectionPortEditTarget | null
      >(null);
      return (
        <NodePropertiesPanel
          editable
          messages={DEFAULT_REACT_EDITOR_MESSAGES}
          connectionPortCatalog={CUSTOM_CONNECTION_PORT_CATALOG}
          connectionPortEditTarget={target}
          onConnectionPortEditTargetChange={setTarget}
        />
      );
    }

    const { container, root } = await render(
      <EditorControllerProvider controller={controller}>
        <Harness />
      </EditorControllerProvider>,
    );
    expect(container.textContent).toContain("共 2 个");
    await click(
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "编辑端口",
      ) ?? null,
    );
    expect(container.querySelectorAll('[data-conflict="true"]')).toHaveLength(2);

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
    expect(mediumSelect.value).toBe("missing-medium");
    expect(mediumSelect.selectedOptions[0]?.disabled).toBe(true);
    expect(mediumSelect.textContent).toContain("主机蒸汽");

    const nameInput = container.querySelector('[data-testid="connection-port-name"]');
    if (!(nameInput instanceof HTMLInputElement)) throw new Error("Missing port name input");
    const revision = controller.getSnapshot().documentRevision;
    await act(async () => nameInput.focus());
    await changeInput(nameInput, "  Chilled supply  ");
    await act(async () => {
      nameInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      nameInput.blur();
    });
    expect(controller.getSnapshot().documentRevision).toBe(revision + 1);
    expect(patchPort).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]?.name).toBe(
      "Chilled supply",
    );
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]).toMatchObject({
      category: "missing-category",
      medium: "missing-medium",
    });

    const descriptionInput = container.querySelector('[data-testid="connection-port-description"]');
    if (!(descriptionInput instanceof HTMLInputElement)) {
      throw new Error("Missing port description input");
    }
    const descriptionRevision = controller.getSnapshot().documentRevision;
    await act(async () => descriptionInput.focus());
    await changeInput(descriptionInput, "  Primary loop  ");
    await act(async () => descriptionInput.blur());
    expect(controller.getSnapshot().documentRevision).toBe(descriptionRevision + 1);
    expect(patchPort).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]?.description).toBe(
      "Primary loop",
    );

    const stableRevision = controller.getSnapshot().documentRevision;
    await act(async () => nameInput.focus());
    await changeInput(nameInput, "   ");
    await act(async () => {
      nameInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      nameInput.blur();
    });
    expect(controller.getSnapshot().documentRevision).toBe(stableRevision);
    expect(patchPort).toHaveBeenCalledTimes(3);
    expect(nameInput.value).toBe("Chilled supply");

    const roleSelect = container.querySelector('[data-testid="connection-port-existing-role"]');
    if (!(roleSelect instanceof HTMLSelectElement)) {
      throw new Error("Missing existing role select");
    }
    await act(async () => {
      roleSelect.value = "inlet";
      roleSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]?.role).toBe("inlet");

    await act(async () => {
      mediumSelect.value = "steam";
      mediumSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]?.medium).toBe("steam");
    expect(JSON.stringify(controller.exportDocument())).not.toContain("主机蒸汽");

    await act(async () => {
      categorySelect.value = "process-piping";
      categorySelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]?.category).toBe(
      "process-piping",
    );

    await act(async () => {
      mediumSelect.value = "";
      mediumSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]).not.toHaveProperty(
      "medium",
    );

    await act(async () => {
      roleSelect.value = "outlet";
      roleSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      expect(
        controller.actions.createTopologyConnection({
          source: { nodeId: "equipment", portId: "supply" },
          target: { nodeId: "target", portId: "return" },
        }),
      ).toMatchObject({ status: "changed" });
      controller.actions.setSelectedNodeIds(["equipment"]);
    });
    expect(
      container.querySelector<HTMLSelectElement>('[data-testid="connection-port-existing-role"]')
        ?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLSelectElement>(
        '[data-testid="connection-port-existing-category"]',
      )?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLSelectElement>('[data-testid="connection-port-existing-medium"]')
        ?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="connection-port-position-x"]')
        ?.disabled,
    ).toBe(false);
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="connection-port-position-y"]')
        ?.disabled,
    ).toBe(false);
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="connection-port-direction-angle"]')
        ?.disabled,
    ).toBe(false);
    expect(container.textContent).toContain(
      DEFAULT_REACT_EDITOR_MESSAGES.nodeBusiness.occupiedPortSemanticsLocked,
    );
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

    await click(container.querySelector('[data-port-id="legacy"]'));
    expect(deletePortButton.disabled).toBe(false);
    const deleteRevision = controller.getSnapshot().documentRevision;
    await click(deletePortButton);
    expect(controller.getSnapshot().documentRevision).toBe(deleteRevision + 1);
    expect(
      controller.getSnapshot().singleSelectedNode?.connectionPorts?.map(({ id }) => id),
    ).toEqual(["supply"]);

    await click(
      [...container.querySelectorAll("button")].find((button) => button.textContent === "完成") ??
        null,
    );
    expect(container.querySelector('[data-testid="connection-port-name"]')).toBeNull();
    await act(async () => root.unmount());
  });

  it("连接端口几何输入只预览并在首个终点提交一次", async () => {
    const node = createRectNode("equipment");
    node.connectionPorts = [
      {
        id: "supply",
        name: "Supply",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ];
    const controller = createEditorController({
      initialDocument: createDoc([node]),
      initialSession: { materials: createBuiltinMaterials(), selectedNodeIds: ["equipment"] },
    });
    const patchPort = vi.spyOn(controller.actions, "patchInstanceConnectionPort");

    function Harness() {
      const [target, setTarget] = useState<
        import("@ek-aiot/2d-editor-core").ConnectionPortEditTarget | null
      >(null);
      return (
        <NodePropertiesPanel
          editable
          messages={DEFAULT_REACT_EDITOR_MESSAGES}
          connectionPortEditTarget={target}
          onConnectionPortEditTargetChange={setTarget}
        />
      );
    }

    const { container, root } = await render(
      <EditorControllerProvider controller={controller}>
        <Harness />
      </EditorControllerProvider>,
    );
    await click(
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "编辑端口",
      ) ?? null,
    );
    const xInput = container.querySelector('[data-testid="connection-port-position-x"]');
    const yInput = container.querySelector('[data-testid="connection-port-position-y"]');
    const angleInput = container.querySelector('[data-testid="connection-port-direction-angle"]');
    if (!(xInput instanceof HTMLInputElement)) throw new Error("Missing port X input");
    if (!(yInput instanceof HTMLInputElement)) throw new Error("Missing port Y input");
    if (!(angleInput instanceof HTMLInputElement)) throw new Error("Missing port angle input");
    expect([xInput.value, yInput.value, angleInput.value]).toEqual(["100", "50", "0"]);

    const revision = controller.getSnapshot().documentRevision;
    await act(async () => xInput.focus());
    await changeInput(xInput, "25");
    expect(controller.getSnapshot().document.nodes[0]?.connectionPorts?.[0]?.position.x).toBe(1);
    expect(
      controller.getSnapshot().stageProjection.nodes[0]?.connectionPorts?.[0]?.position.x,
    ).toBe(0.25);
    await act(async () => {
      xInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      xInput.blur();
    });
    expect(controller.getSnapshot().documentRevision).toBe(revision + 1);
    expect(controller.getSnapshot().document.nodes[0]?.connectionPorts?.[0]).toMatchObject({
      position: { x: 0.25, y: 0.5 },
      outward: { x: 1, y: 0 },
    });
    expect(patchPort).toHaveBeenCalledTimes(1);

    const stableRevision = controller.getSnapshot().documentRevision;
    await act(async () => yInput.focus());
    await changeInput(yInput, "101");
    await act(async () => yInput.blur());
    expect(controller.getSnapshot().documentRevision).toBe(stableRevision);
    expect(yInput.value).toBe("50");

    await act(async () => angleInput.focus());
    await changeInput(angleInput, "90");
    expect(controller.getSnapshot().document.nodes[0]?.connectionPorts?.[0]?.outward).toEqual({
      x: 1,
      y: 0,
    });
    expect(
      controller.getSnapshot().stageProjection.nodes[0]?.connectionPorts?.[0]?.outward,
    ).toEqual({ x: 0, y: 1 });
    await act(async () => {
      angleInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      angleInput.blur();
    });
    expect(controller.getSnapshot().documentRevision).toBe(stableRevision);
    expect(angleInput.value).toBe("0");

    await act(async () => angleInput.focus());
    await changeInput(angleInput, "90");
    await act(async () => {
      angleInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      angleInput.blur();
    });
    expect(controller.getSnapshot().documentRevision).toBe(stableRevision + 1);
    expect(controller.getSnapshot().document.nodes[0]?.connectionPorts?.[0]?.outward).toEqual({
      x: 0,
      y: 1,
    });
    expect(patchPort).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
  });

  it("把 canonical stage 端口几何 intent 桥接到一次 core command", async () => {
    const node = createRectNode("equipment");
    node.connectionPorts = [
      {
        id: "supply",
        name: "Supply",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ];
    const controller = createEditorController({
      initialDocument: createDoc([node]),
      initialSession: { materials: createBuiltinMaterials(), selectedNodeIds: ["equipment"] },
    });
    const view = await render(<ReactEditorShell controller={controller} />);
    const options = vi.mocked(createStage).mock.calls.at(-1)?.[1];
    if (!options) throw new Error("Missing stage options");
    const revision = controller.getSnapshot().documentRevision;

    await act(async () => {
      options.onConnectionPortEditIntent?.({
        kind: "update-geometry",
        nodeId: "equipment",
        portId: "supply",
        patch: { outward: { x: 0, y: 2 } },
      });
    });

    expect(controller.getSnapshot().documentRevision).toBe(revision + 1);
    expect(controller.getSnapshot().document.nodes[0]?.connectionPorts?.[0]).toMatchObject({
      position: { x: 1, y: 0.5 },
      outward: { x: 0, y: 1 },
    });
    expect(controller.exportDocument().nodes[0]?.connectionPorts?.[0]).not.toHaveProperty("angle");
    await act(async () => view.root.unmount());
  });

  it("文档替换时清除保留同 node id 的端口编辑会话", async () => {
    const node = createRectNode("equipment");
    node.connectionPorts = [
      {
        id: "supply",
        name: "Supply",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ];
    const controller = createEditorController({ initialDocument: createDoc([node]) });
    const view = await render(<ReactEditorShell controller={controller} />);
    const options = vi.mocked(createStage).mock.calls.at(-1)?.[1];
    const stage = vi.mocked(createStage).mock.results.at(-1)?.value;
    if (!options || !stage) throw new Error("Missing stage bridge");

    await act(async () => {
      options.onConnectionPortEditIntent?.({
        kind: "select",
        nodeId: "equipment",
        portId: "supply",
      });
    });
    expect(stage.setConnectionPortEditTarget).toHaveBeenLastCalledWith({
      nodeId: "equipment",
      selectedPortId: "supply",
    });
    vi.mocked(stage.setConnectionPortEditTarget).mockClear();
    const replacement = structuredClone(node);
    replacement.name = "Replacement equipment";

    await act(async () => {
      controller.resetDocument(createDoc([replacement]), {
        lifecycleType: "replace",
        reason: "host document changed",
      });
    });

    expect(stage.setConnectionPortEditTarget).toHaveBeenLastCalledWith(null);
    await act(async () => view.root.unmount());
  });

  it("从空对象的一次性放置草稿创建第一个连接端口", async () => {
    const node = createRectNode("equipment");
    const controller = createEditorController({
      initialDocument: createDoc([node]),
      initialSession: { materials: createBuiltinMaterials(), selectedNodeIds: ["equipment"] },
    });

    function Harness() {
      const [target, setTarget] = useState<
        import("@ek-aiot/2d-editor-core").ConnectionPortEditTarget | null
      >(null);
      return (
        <>
          <NodePropertiesPanel
            editable
            messages={DEFAULT_REACT_EDITOR_MESSAGES}
            connectionPortEditTarget={target}
            onConnectionPortEditTargetChange={setTarget}
          />
          <button
            data-testid="supply-placement"
            onClick={() =>
              setTarget({
                nodeId: "equipment",
                placement: { position: { x: 0.75, y: 0.5 }, outward: { x: 1, y: 0 } },
              })
            }
          />
        </>
      );
    }

    const { container, root } = await render(
      <EditorControllerProvider controller={controller}>
        <Harness />
      </EditorControllerProvider>,
    );
    expect(container.textContent).toContain("共 0 个");
    await click(
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "编辑端口",
      ) ?? null,
    );
    await click(container.querySelector('[data-testid="supply-placement"]'));

    const confirm = container.querySelector('[data-testid="connection-port-confirm"]');
    expect(confirm).toBeInstanceOf(HTMLButtonElement);
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    const role = container.querySelector('[data-testid="connection-port-role"]');
    if (!(role instanceof HTMLSelectElement)) throw new Error("Missing role select");
    await act(async () => {
      role.value = "inlet";
      role.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const medium = container.querySelector('[data-testid="connection-port-medium"]');
    if (!(medium instanceof HTMLSelectElement)) throw new Error("Missing medium select");
    expect([...medium.options].map(({ value }) => value)).toEqual(["", "water"]);
    await click(confirm);

    expect(controller.getSnapshot().documentRevision).toBe(1);
    expect(controller.getSnapshot().singleSelectedNode?.connectionPorts?.[0]).toMatchObject({
      name: "端口 1",
      role: "inlet",
      category: "process-piping",
      position: { x: 0.75, y: 0.5 },
      outward: { x: 1, y: 0 },
    });
    await act(async () => root.unmount());
  });

  it("多选面板按有效选中数量启用动作，并执行 layer/visibility controller actions", async () => {
    const controller = createEditorController({
      initialDocument: createDoc([
        createRectNode("n1"),
        createRectNode("n2"),
        createRectNode("n3"),
      ]),
      initialSession: {
        materials: createBuiltinMaterials(),
        selectedNodeIds: ["n1", "n2", "n3"],
      },
    });
    const alignSpy = vi.spyOn(controller.actions, "alignSelectedNodes");
    const distributeSpy = vi.spyOn(controller.actions, "distributeSelectedNodes");
    const visibleSpy = vi.spyOn(controller.actions, "setSelectedNodesVisible");

    const { container, root } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );

    await click(
      [...container.querySelectorAll("button")].find((button) => button.textContent === "左") ??
        null,
    );
    await click(
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "水平间距",
      ) ?? null,
    );
    await click(
      [...container.querySelectorAll("button")].find((button) => button.textContent === "隐藏") ??
        null,
    );

    expect(alignSpy).toHaveBeenCalledWith({ kind: "left" });
    expect(distributeSpy).toHaveBeenCalledWith({ kind: "hspace" });
    expect(visibleSpy).toHaveBeenCalledWith(false);

    await act(async () => root.unmount());
  });

  it("管道、设备绑定和数据绑定面板走 controller/core action path", async () => {
    const rect = createRectNode("n1");
    const pipe = createPipeNode("p1");
    const doc = createDoc([rect, pipe]);
    doc.dataSources.connections["conn-1"] = {
      id: "conn-1",
      name: "Conn 1",
      baseUrl: "https://api.example.com",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
    };
    doc.dataSources.bindings["n1"] = {
      nodeId: "n1",
      connectionId: "conn-1",
      deviceId: "D1",
    };
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { materials: createBuiltinMaterials(), selectedNodeIds: ["p1"] },
    });

    const { container, root } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );

    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("样式");
    await click(container.querySelector('button[role="tab"]'));
    const goMotion = container.querySelector<HTMLButtonElement>('[data-testid="pipe-goto-motion"]');
    if (!goMotion) throw new Error("Missing pipe summary jump button");
    await click(goMotion);
    const addMotion = container.querySelector<HTMLButtonElement>(
      '[data-testid="motion-add-trigger"]',
    );
    if (!addMotion) throw new Error("Missing motion add trigger");
    await click(addMotion);
    const flowChoice = container.querySelector<HTMLElement>('[data-testid="motion-choice-flow"]');
    if (!flowChoice) throw new Error("Missing flow motion choice");
    await click(flowChoice);
    const detailToggle = container.querySelector<HTMLButtonElement>(
      '[data-testid="motion-detail-toggle"]',
    );
    if (detailToggle && detailToggle.getAttribute("aria-checked") !== "true") {
      await click(detailToggle);
    }
    const geometry = controller.getSnapshot().singleSelectedNode?.geometryData;
    expect(geometry?.kind === "pipe_path" ? geometry.flowEnabled : undefined).toBe(true);

    await act(async () => {
      controller.actions.setSelectedNodeIds(["n1"]);
    });

    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("数据");
    expect(container.textContent).toContain("测点加载失败");
    expect(controller.getSnapshot().singleSelectedNode?.businessData.dataBindings).toEqual([]);

    await act(async () => root.unmount());
  });
});
