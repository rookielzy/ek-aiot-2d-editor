import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import {
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { MaterialPanel } from "../components/MaterialPanel";
import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { DEFAULT_REACT_EDITOR_MESSAGES, type ReactEditorMessages } from "../i18n/messages";
import { createBuiltinMaterials } from "../materials";
import { MATERIAL_DND_MIME_TYPE, getMaterialDragPayload } from "../utils/materialDnd";

function createHostMaterial(): MaterialItem {
  return {
    type: "host_sensor",
    name: "宿主传感器",
    category: "sensor",
    thumbnail: "",
    defaultVisual: { width: 80, height: 80, renderType: "rect" },
  };
}

function createMockDataTransfer(): DataTransfer {
  const store = new Map<string, string>();
  return {
    effectAllowed: "none",
    setData: (format: string, data: string) => {
      store.set(format, String(data));
    },
    getData: (format: string) => store.get(format) ?? "",
  } as unknown as DataTransfer;
}

function createNode(id: string, name: string, zIndex: number): NodeInstance {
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
      zIndex,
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

function createDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes,
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}

async function renderPanel(params: {
  editable: boolean;
  materials: MaterialItem[];
  nodes?: NodeInstance[];
}) {
  const controller = createEditorController({
    initialDocument: createDocument(params.nodes ?? []),
    initialSession: { materials: params.materials },
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <EditorControllerProvider controller={controller}>
        <MaterialPanel editable={params.editable} messages={DEFAULT_REACT_EDITOR_MESSAGES} />
      </EditorControllerProvider>,
    );
  });

  return { container, controller, root };
}

async function dispatchDragStart(element: Element, dataTransfer: DataTransfer): Promise<void> {
  const event = new Event("dragstart", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { configurable: true, value: dataTransfer });
  await act(async () => {
    element.dispatchEvent(event);
  });
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("MaterialPanel", () => {
  it("页签支持关联语义和方向键导航", async () => {
    const { container, root } = await renderPanel({
      editable: true,
      materials: createBuiltinMaterials(),
    });
    const tabs = container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    const [materialsTab, layersTab] = [...tabs];
    if (!materialsTab || !layersTab) throw new Error("Missing material panel tabs");

    expect(materialsTab.tabIndex).toBe(0);
    expect(layersTab.tabIndex).toBe(-1);
    expect(materialsTab.getAttribute("aria-controls")).toBeTruthy();
    expect(
      container
        .querySelector(`#${materialsTab.getAttribute("aria-controls")}`)
        ?.getAttribute("aria-labelledby"),
    ).toBe(materialsTab.id);

    await act(async () => {
      materialsTab.focus();
      materialsTab.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(layersTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(layersTab);
    await act(async () => materialsTab.click());
    expect(container.querySelector("[name=svgImport]")).not.toBeNull();

    await act(async () => root.unmount());
  });

  it("图层页按层级展示节点实际名称，并在改名后立即更新", async () => {
    const { container, controller, root } = await renderPanel({
      editable: true,
      materials: createBuiltinMaterials(),
      nodes: [createNode("back", "背景设备", 1), createNode("front", "前景设备", 9)],
    });

    const layersTab = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "图层",
    );
    if (!(layersTab instanceof HTMLButtonElement)) throw new Error("Missing layers tab");
    await act(async () => layersTab.click());

    expect(
      [...container.querySelectorAll<HTMLElement>('[data-testid="layer-item"]')].map(
        (item) => item.dataset.nodeId,
      ),
    ).toEqual(["front", "back"]);
    expect(container.querySelector('[role="listbox"]')?.getAttribute("aria-multiselectable")).toBe(
      "true",
    );
    expect(container.querySelector('[data-node-id="front"]')?.getAttribute("role")).toBe("option");
    expect(container.querySelector('[data-node-id="front"]')?.textContent).toContain("前景设备");

    const front = container.querySelector<HTMLButtonElement>('[data-node-id="front"]');
    const back = container.querySelector<HTMLButtonElement>('[data-node-id="back"]');
    await act(async () => front?.click());
    expect(controller.getSnapshot().selectedNodeIds).toEqual(["front"]);
    await act(async () => {
      back?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    });
    expect(controller.getSnapshot().selectedNodeIds).toEqual(["front", "back"]);

    await act(async () => {
      controller.actions.setNodesName({ targetIds: ["front"], name: "冷冻水泵 A" });
    });
    expect(container.querySelector('[data-node-id="front"]')?.textContent).toContain("冷冻水泵 A");

    await act(async () => root.unmount());
  });

  it("图层页为空名称提供回退，并在 readonly 模式仅允许浏览", async () => {
    const unnamed = createNode("unnamed", "   ", 1);
    unnamed.visual.visible = false;
    const { container, controller, root } = await renderPanel({
      editable: false,
      materials: createBuiltinMaterials(),
      nodes: [unnamed],
    });
    const layersTab = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "图层",
    );
    if (!(layersTab instanceof HTMLButtonElement)) throw new Error("Missing layers tab");
    await act(async () => layersTab.click());

    const item = container.querySelector<HTMLButtonElement>('[data-node-id="unnamed"]');
    expect(item?.textContent).toContain("未命名对象");
    expect(item?.querySelector('[aria-label="已隐藏"]')).not.toBeNull();
    expect(item?.disabled).toBe(true);
    await act(async () => item?.click());
    expect(controller.getSnapshot().selectedNodeIds).toEqual([]);

    await act(async () => root.unmount());
  });

  it("为旧版自定义文案补齐默认设备名称", () => {
    const legacyMaterialMessages: ReactEditorMessages["materials"] = {
      title: "Materials",
      rect: "Rectangle",
      circle: "Circle",
      polygon: "Polygon",
      textSingle: "Text",
      textMulti: "Multiline Text",
    };

    const materials = createBuiltinMaterials(legacyMaterialMessages);
    expect(materials.find((material) => material.type === "chiller")?.name).toBe("主机");
    expect(materials.find((material) => material.type === "chiller")?.connectionPorts).toHaveLength(
      4,
    );
    expect(materials.find((material) => material.type === "pump")?.connectionPorts?.[0]?.name).toBe(
      "吸入口",
    );
  });

  it("渲染 controller materials，并在 edit mode 写入 material dnd payload", async () => {
    const builtinMaterials = createBuiltinMaterials();
    expect(builtinMaterials.map((material) => material.type)).toEqual(
      expect.arrayContaining([
        "chiller",
        "pump",
        "cooling_tower",
        "plate_heat_exchanger",
        "air_compressor",
        "air_dryer",
        "air_receiver_tank",
        "valve",
        "power_cabinet",
        "group_control_cabinet",
        "flow_meter",
        "pressure_sensor",
      ]),
    );
    expect(
      builtinMaterials.find((material) => material.type === "chiller")?.defaultVisual.src,
    ).toMatch(/\.svg$/);

    const { container, root } = await renderPanel({
      editable: true,
      materials: [...builtinMaterials, createHostMaterial()],
    });

    expect(container.textContent).toContain("矩形");
    expect(container.textContent).toContain("宿主传感器");

    const card = container.querySelector('[aria-label="宿主传感器"]');
    if (!(card instanceof HTMLElement)) throw new Error("Missing material card");
    expect(card.draggable).toBe(true);

    const dataTransfer = createMockDataTransfer();
    await dispatchDragStart(card, dataTransfer);

    expect(dataTransfer.getData(MATERIAL_DND_MIME_TYPE)).toBe("host_sensor");
    expect(dataTransfer.getData("text/plain")).toBe("host_sensor");
    expect(dataTransfer.effectAllowed).toBe("copy");
    expect(getMaterialDragPayload(dataTransfer)).toEqual({ materialType: "host_sensor" });

    await act(async () => root.unmount());
  });

  it("readonly 状态禁用 draggable，synthetic dragstart 也不会写 payload", async () => {
    const { container, root } = await renderPanel({
      editable: false,
      materials: [createHostMaterial()],
    });
    const card = container.querySelector('[aria-label="宿主传感器"]');
    if (!(card instanceof HTMLElement)) throw new Error("Missing material card");

    expect(card.draggable).toBe(false);

    const dataTransfer = createMockDataTransfer();
    await dispatchDragStart(card, dataTransfer);
    expect(dataTransfer.getData(MATERIAL_DND_MIME_TYPE)).toBe("");
    expect(dataTransfer.getData("text/plain")).toBe("");

    await act(async () => root.unmount());
  });

  it("空 materials 稳定渲染空列表", async () => {
    const { container, root } = await renderPanel({ editable: true, materials: [] });
    expect(container.textContent).toContain("物料");
    expect(container.querySelectorAll(".ek-editor-react__material-card").length).toBe(0);
    await act(async () => root.unmount());
  });
});

import {
  verifySvgImport,
  verifySvgAuthoring,
} from "../../../editor-core/src/__tests__/svgImportFixture";
it("confirms SVG materials in edit mode only and undoes placement", async () => {
  const viewer = await renderPanel({ editable: false, materials: [] });
  expect(viewer.container.querySelector("[name=svgFile]")).toBeNull();
  await act(async () => viewer.root.unmount());
  const { container, controller, root } = await renderPanel({ editable: true, materials: [] });
  await verifySvgImport(
    container,
    () => controller.getSnapshot().materials,
    async (action) => {
      await act(action);
    },
  );
  expect(controller.getSnapshot().document.nodes[0]?.type).toBe(
    controller.getSnapshot().materials[0]?.type,
  );
  await act(async () => {
    controller.actions.undo();
  });
  expect(controller.getSnapshot().document.nodes).toHaveLength(0);
  await act(async () => root.unmount());
});

it("authors a flat pump and repairs the referenced rotor on the selected instance", async () => {
  const { container, controller, root } = await renderPanel({ editable: true, materials: [] });
  await verifySvgAuthoring(
    container,
    async (action) => {
      await act(action);
    },
    () => controller.getSnapshot().document.nodes[0]!,
  );
  await act(async () => root.unmount());
});
