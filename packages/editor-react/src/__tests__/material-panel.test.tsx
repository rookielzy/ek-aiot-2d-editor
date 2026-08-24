import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { MaterialItem } from "@ek-aiot/2d-editor-core";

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

async function renderPanel(params: { editable: boolean; materials: MaterialItem[] }) {
  const controller = createEditorController({ initialSession: { materials: params.materials } });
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

  return { container, root };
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
