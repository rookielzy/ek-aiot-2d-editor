import {
  CanvasSizeMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  type EditorDocument,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CanvasSettingsPanel } from "../components/panels/CanvasSettingsPanel";
import { NodePropertiesPanel } from "../components/panels/NodePropertiesPanel";
import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { DEFAULT_REACT_EDITOR_MESSAGES } from "../i18n/messages";
import { createBuiltinMaterials } from "../materials";

const roots: Root[] = [];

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
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createPipeNode(id: string): NodeInstance {
  const node = createRectNode(id);
  return {
    ...node,
    type: "pipe_path",
    name: "Pipe",
    visual: { ...node.visual, stroke: "#0f766e", strokeWidth: 4 },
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
      flowEnabled: true,
      flowBindingKey: "old",
      flowSpeed: 100,
    },
  };
}

function createCircleNode(id: string): NodeInstance {
  const node = createRectNode(id);
  return {
    ...node,
    type: "circle",
    name: "Circle",
    visual: { ...node.visual, width: 80, height: 80 },
  };
}

function createBoundRectNode(id: string): NodeInstance {
  const node = createRectNode(id);
  return {
    ...node,
    businessData: {
      deviceInfo: {
        isBound: true,
        deviceId: "device-old",
        deviceName: "Device Old",
      },
      dataBindings: [
        {
          id: "binding-1",
          propertyId: "temperature",
          propertyName: "Temperature",
          relativeVisual: {
            x: 4,
            y: 6,
            fontSize: 13,
            fill: "#0f172a",
            fontFamily: "Arial",
            align: "left",
            visible: true,
          },
          format: { unit: "C", precision: 1 },
        },
      ],
    },
    runtimeStyle: {
      visualRules: [
        {
          id: "rule-fill",
          propertyId: "temperature",
          target: "fill",
          mode: "enum",
          cases: [{ when: "hot", value: "#22c55e" }],
        },
      ],
    },
  };
}

function createDocument(nodes: NodeInstance[] = []): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes,
    dataSources: createEmptyDataSources(),
  };
}

function createTopologyDocument(): EditorDocument {
  const source = createRectNode("source");
  source.connectionPorts = [
    {
      id: "outlet",
      name: "Outlet",
      role: "outlet",
      category: "process-piping",
      position: { x: 1, y: 0.5 },
      outward: { x: 1, y: 0 },
    },
  ];
  const target = createRectNode("target");
  target.visual.x = 160;
  target.connectionPorts = [
    {
      id: "inlet",
      name: "Inlet",
      role: "inlet",
      category: "process-piping",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
  ];
  const route = createRectNode("route");
  route.type = "connection_route";
  route.name = "连接路径一";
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
  return {
    ...createDocument([source, target, route]),
    topologicalConnections: [
      {
        id: "connection",
        source: { nodeId: "source", portId: "outlet" },
        target: { nodeId: "target", portId: "inlet" },
        routeNodeId: "route",
      },
    ],
  };
}

async function render(ui: React.ReactNode): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => root.render(ui));
  return { container, root };
}

function setNativeValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(input.constructor.prototype, "value")?.set;
  setter?.call(input, value);
}

function findInput(container: Element, label: string): HTMLInputElement {
  const input = [...container.querySelectorAll("input")].find(
    (candidate) => candidate.previousSibling?.textContent === label,
  );
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing input: ${label}`);
  return input;
}

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) await act(async () => root.unmount());
  }
  document.body.innerHTML = "";
});

describe("panel control draft lifecycle", () => {
  it("node name waits for blur, commits on Enter, and cancels on Escape", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const name = findInput(container, "名称");

    await act(async () => {
      name.focus();
      setNativeValue(name, "冷冻水泵 A");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(controller.exportDocument().nodes[0]?.name).toBe("Rect");

    await act(async () => name.blur());
    expect(controller.exportDocument().nodes[0]?.name).toBe("冷冻水泵 A");

    await act(async () => {
      name.focus();
      setNativeValue(name, "按回车提交");
      name.dispatchEvent(new Event("input", { bubbles: true }));
      name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      name.blur();
    });
    expect(controller.exportDocument().nodes[0]?.name).toBe("按回车提交");

    await act(async () => {
      name.focus();
      setNativeValue(name, "应当取消");
      name.dispatchEvent(new Event("input", { bubbles: true }));
      name.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      name.blur();
    });
    expect(controller.exportDocument().nodes[0]?.name).toBe("按回车提交");
    expect(name.value).toBe("按回车提交");
  });

  it("shows readonly name editing for a selected connection route", async () => {
    const controller = createEditorController({
      initialDocument: createTopologyDocument(),
      initialSession: { selectedNodeIds: ["route"], materials: createBuiltinMaterials() },
    });
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable={false} messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const name = findInput(container, "名称");
    expect(name.value).toBe("连接路径一");
    expect(name.disabled).toBe(true);
  });

  it("canvas number waits for blur while native color input only projects until change", async () => {
    const controller = createEditorController();
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <CanvasSettingsPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const fixedSize = vi.spyOn(controller.actions, "setCanvasFixedSize");
    const background = vi.spyOn(controller.actions, "setCanvasBackgroundColor");
    const sizeMode = container.querySelector("select");
    if (!(sizeMode instanceof HTMLSelectElement)) throw new Error("Missing size mode");

    await act(async () => {
      setNativeValue(sizeMode, CanvasSizeMode.FIXED);
      sizeMode.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const width = findInput(container, "宽");
    await act(async () => {
      width.focus();
      setNativeValue(width, "1024");
      width.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(controller.exportDocument().canvas.fixedSize.width).not.toBe(1024);
    expect(fixedSize).not.toHaveBeenCalled();
    await act(async () => width.blur());
    expect(controller.exportDocument().canvas.fixedSize.width).toBe(1024);
    expect(fixedSize).toHaveBeenCalledTimes(1);

    const color = container.querySelector('input[type="color"]');
    if (!(color instanceof HTMLInputElement)) throw new Error("Missing background color");
    await act(async () => {
      setNativeValue(color, "#abcdef");
      color.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#ffffff");
    expect(controller.getSnapshot().stageProjection.canvas.backgroundColor).toBe("#abcdef");
    await act(async () => {
      color.dispatchEvent(new Event("change", { bubbles: true }));
      color.dispatchEvent(new FocusEvent("blur"));
    });
    expect(background).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#abcdef");
  });

  it("geometry Enter is the first terminal, Escape and the following blur stay inert", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const move = vi.spyOn(controller.actions, "moveNodes");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const x = findInput(container, "X");

    await act(async () => {
      x.focus();
      setNativeValue(x, "42");
      x.dispatchEvent(new Event("input", { bubbles: true }));
      x.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      x.blur();
    });
    expect(move).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().nodes[0]?.visual.x).toBe(42);

    await act(async () => {
      x.focus();
      setNativeValue(x, "99");
      x.dispatchEvent(new Event("input", { bubbles: true }));
      x.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      x.blur();
    });
    expect(move).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().nodes[0]?.visual.x).toBe(42);
    expect(x.value).toBe("42");
  });

  it("keep-ratio width commits one atomic transform and invalid input restores canonical", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createCircleNode("circle")]),
      initialSession: { selectedNodeIds: ["circle"], materials: createBuiltinMaterials() },
    });
    const transform = vi.spyOn(controller.actions, "transformNodes");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const width = findInput(container, "W");

    await act(async () => {
      width.focus();
      setNativeValue(width, "160");
      width.dispatchEvent(new Event("input", { bubbles: true }));
      width.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      width.blur();
    });
    expect(transform).toHaveBeenCalledTimes(1);
    expect(transform).toHaveBeenLastCalledWith([
      { id: "circle", patch: { width: 160, height: 160 } },
    ]);

    await act(async () => {
      width.focus();
      setNativeValue(width, "");
      width.dispatchEvent(new Event("input", { bubbles: true }));
      width.blur();
    });
    expect(transform).toHaveBeenCalledTimes(1);
    expect(width.value).toBe("160");
  });

  it("selection change cancels a dirty geometry draft and ignores its late blur", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createRectNode("first"), createRectNode("second")]),
      initialSession: { selectedNodeIds: ["first"], materials: createBuiltinMaterials() },
    });
    const move = vi.spyOn(controller.actions, "moveNodes");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const firstX = findInput(container, "X");
    await act(async () => {
      firstX.focus();
      setNativeValue(firstX, "77");
      firstX.dispatchEvent(new Event("input", { bubbles: true }));
      controller.actions.setSelectedNodeIds(["second"]);
      firstX.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
    });

    expect(move).not.toHaveBeenCalled();
    expect(controller.exportDocument().nodes[0]?.visual.x).toBe(0);
    expect(findInput(container, "X").value).toBe("0");
  });

  it("appearance color projects before one commit and single-node visibility uses one command", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const appearance = vi.spyOn(controller.actions, "patchNodesAppearance");
    const visibility = vi.spyOn(controller.actions, "setNodeVisible");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const fill = container.querySelector('input[type="color"]');
    if (!(fill instanceof HTMLInputElement)) throw new Error("Missing fill color");
    await act(async () => {
      setNativeValue(fill, "#ff0000");
      fill.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(controller.exportDocument().nodes[0]?.visual.fill).toBe("#ffffff");
    expect(controller.getSnapshot().stageProjection.nodes[0]?.visual.fill).toBe("#ff0000");
    await act(async () => {
      fill.dispatchEvent(new Event("change", { bubbles: true }));
      fill.dispatchEvent(new FocusEvent("blur"));
    });
    expect(appearance).toHaveBeenCalledTimes(1);

    const visible = [...container.querySelectorAll('input[type="checkbox"]')].find((candidate) =>
      candidate.parentElement?.textContent?.includes("显示"),
    );
    if (!(visible instanceof HTMLInputElement)) throw new Error("Missing visibility checkbox");
    await act(async () => visible.click());
    expect(visibility).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().nodes[0]?.visual.visible).toBe(false);
  });

  it("pipe text draft submits once and does not bundle a neighboring dirty field", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createPipeNode("pipe")]),
      initialSession: { selectedNodeIds: ["pipe"], materials: createBuiltinMaterials() },
    });
    const patchPipe = vi.spyOn(controller.actions, "patchPipeGeometryStyle");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const binding = findInput(container, "绑定键");
    const forward = findInput(container, "正向值");

    await act(async () => {
      setNativeValue(forward, "true, 1");
      forward.dispatchEvent(new Event("input", { bubbles: true }));
      binding.focus();
      setNativeValue(binding, "flow.next");
      binding.dispatchEvent(new Event("input", { bubbles: true }));
      binding.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      binding.blur();
    });

    expect(patchPipe).toHaveBeenCalledTimes(1);
    expect(patchPipe).toHaveBeenLastCalledWith({
      id: "pipe",
      patch: { flowBindingKey: "flow.next" },
    });
    const geometry = controller.exportDocument().nodes[0]?.geometryData;
    expect(geometry?.kind === "pipe_path" ? geometry.flowActiveValues : undefined).toBeUndefined();
  });

  it("device fields commit independently from latest canonical siblings", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createBoundRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const patchDevice = vi.spyOn(controller.actions, "patchNodeDeviceInfo");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const deviceId = findInput(container, "设备 ID");
    await act(async () => {
      deviceId.focus();
      setNativeValue(deviceId, "device-next");
      deviceId.dispatchEvent(new Event("input", { bubbles: true }));
      deviceId.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      deviceId.blur();
    });

    expect(patchDevice).toHaveBeenCalledTimes(1);
    expect(patchDevice).toHaveBeenLastCalledWith({
      id: "rect",
      deviceId: "device-next",
      deviceName: "Device Old",
    });
  });

  it("binding discrete fields commit immediately and color input projects before one terminal", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createBoundRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const patchBinding = vi.spyOn(controller.actions, "patchNodeDataBinding");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const align = [...container.querySelectorAll("select")].find(
      (candidate) => candidate.previousSibling?.textContent === "对齐",
    );
    if (!(align instanceof HTMLSelectElement)) throw new Error("Missing binding align");
    await act(async () => {
      setNativeValue(align, "right");
      align.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(patchBinding).toHaveBeenCalledTimes(1);
    expect(
      controller.exportDocument().nodes[0]?.businessData.dataBindings[0]?.relativeVisual.align,
    ).toBe("right");

    patchBinding.mockClear();
    const fill = findInput(container, "颜色");
    await act(async () => {
      setNativeValue(fill, "#abcdef");
      fill.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
      controller.exportDocument().nodes[0]?.businessData.dataBindings[0]?.relativeVisual.fill,
    ).toBe("#0f172a");
    expect(
      controller.getSnapshot().stageProjection.nodes[0]?.businessData.dataBindings[0]
        ?.relativeVisual.fill,
    ).toBe("#abcdef");
    await act(async () => {
      fill.dispatchEvent(new Event("change", { bubbles: true }));
      fill.dispatchEvent(new FocusEvent("blur"));
    });
    expect(patchBinding).toHaveBeenCalledTimes(1);
  });

  it("runtime rule case color projects and mode select is an immediate field-scoped command", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createBoundRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const patchRule = vi.spyOn(controller.actions, "patchNodeVisualRule");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const when = container.querySelector('input[placeholder^="when"]');
    if (!(when instanceof HTMLInputElement)) throw new Error("Missing enum rule case");
    const color = when.parentElement?.querySelector('input[type="color"]');
    if (!(color instanceof HTMLInputElement)) throw new Error("Missing rule case color");
    await act(async () => {
      setNativeValue(color, "#ff0000");
      color.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
      controller.exportDocument().nodes[0]?.runtimeStyle?.visualRules?.[0]?.cases[0]?.value,
    ).toBe("#22c55e");
    expect(
      controller.getSnapshot().stageProjection.nodes[0]?.runtimeStyle?.visualRules?.[0]?.cases[0]
        ?.value,
    ).toBe("#ff0000");
    await act(async () => color.dispatchEvent(new Event("change", { bubbles: true })));
    expect(patchRule).toHaveBeenCalledTimes(1);

    patchRule.mockClear();
    const mode = [...container.querySelectorAll("select")].find(
      (candidate) => candidate.previousSibling?.textContent === "模式",
    );
    if (!(mode instanceof HTMLSelectElement)) throw new Error("Missing rule mode");
    await act(async () => {
      setNativeValue(mode, "boolean");
      mode.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(patchRule).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().nodes[0]?.runtimeStyle?.visualRules?.[0]?.mode).toBe(
      "boolean",
    );
  });

  it("removing an active binding color target cancels projection and ignores late terminals", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createBoundRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const patchBinding = vi.spyOn(controller.actions, "patchNodeDataBinding");
    const removeBinding = vi.spyOn(controller.actions, "removeNodeDataBinding");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const fill = findInput(container, "颜色");
    await act(async () => {
      setNativeValue(fill, "#abcdef");
      fill.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const bindingCard = [...container.querySelectorAll(".ek-editor-react__panel-card")].find(
      (candidate) =>
        candidate.querySelector(".ek-editor-react__truncate-title")?.textContent === "Temperature",
    );
    const remove = [...(bindingCard?.querySelectorAll("button") ?? [])].find(
      (candidate) => candidate.textContent === "删除",
    );
    if (!(remove instanceof HTMLButtonElement)) throw new Error("Missing binding remove");
    await act(async () => remove.click());
    fill.dispatchEvent(new Event("change", { bubbles: true }));

    expect(removeBinding).toHaveBeenCalledTimes(1);
    expect(patchBinding).not.toHaveBeenCalled();
    expect(controller.exportDocument().nodes[0]?.businessData.dataBindings).toHaveLength(0);
    expect(
      controller.getSnapshot().stageProjection.nodes[0]?.businessData.dataBindings,
    ).toHaveLength(0);
  });

  it("removing an active rule color target cannot resurrect it through a late native change", async () => {
    const controller = createEditorController({
      initialDocument: createDocument([createBoundRectNode("rect")]),
      initialSession: { selectedNodeIds: ["rect"], materials: createBuiltinMaterials() },
    });
    const patchRule = vi.spyOn(controller.actions, "patchNodeVisualRule");
    const removeRule = vi.spyOn(controller.actions, "removeNodeVisualRule");
    const { container } = await render(
      <EditorControllerProvider controller={controller}>
        <NodePropertiesPanel editable messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
    const when = container.querySelector('input[placeholder^="when"]');
    if (!(when instanceof HTMLInputElement)) throw new Error("Missing enum rule case");
    const color = when.parentElement?.querySelector('input[type="color"]');
    if (!(color instanceof HTMLInputElement)) throw new Error("Missing rule color");
    await act(async () => {
      setNativeValue(color, "#abcdef");
      color.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const fillToggle = [...container.querySelectorAll('input[type="checkbox"]')].find(
      (candidate) => candidate.parentElement?.textContent?.trim() === "填充",
    );
    if (!(fillToggle instanceof HTMLInputElement)) throw new Error("Missing fill rule toggle");
    await act(async () => fillToggle.click());
    color.dispatchEvent(new Event("change", { bubbles: true }));

    expect(removeRule).toHaveBeenCalledTimes(1);
    expect(patchRule).not.toHaveBeenCalled();
    expect(controller.exportDocument().nodes[0]?.runtimeStyle?.visualRules ?? []).toHaveLength(0);
  });
});
