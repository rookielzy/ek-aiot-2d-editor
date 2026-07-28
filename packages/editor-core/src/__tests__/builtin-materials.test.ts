import { describe, expect, it } from "vitest";

import {
  DEFAULT_MATERIAL_ICON_URLS,
  createBuiltinMaterials,
  type BuiltinMaterialLabels,
} from "../materials/builtin";

const MATERIAL_LABELS: BuiltinMaterialLabels = {
  rect: "矩形",
  circle: "圆形",
  polygon: "多边形",
  textSingle: "单行文本",
  textMulti: "多行文本",
  chiller: "主机",
  pump: "水泵",
  coolingTower: "冷却塔",
  plateHeatExchanger: "板换",
  airCompressor: "空压机",
  valve: "阀门",
  powerCabinet: "供电箱",
  groupControlCabinet: "群控柜",
  flowMeter: "流量计",
  thermoHygrometer: "温湿度计",
  electricityMeter: "电表",
};

describe("builtin materials", () => {
  it("将共享设备 SVG 作为完整默认物料库的一部分", () => {
    const materials = createBuiltinMaterials(MATERIAL_LABELS);

    expect(materials.map((material) => material.type)).toEqual([
      "rect",
      "circle",
      "polygon",
      "text_single",
      "text_multi",
      "chiller",
      "pump",
      "cooling_tower",
      "plate_heat_exchanger",
      "air_compressor",
      "valve",
      "power_cabinet",
      "group_control_cabinet",
      "flow_meter",
      "thermo_hygrometer",
      "electricity_meter",
    ]);

    const deviceMaterials = materials.filter((material) => material.defaultVisual.src);
    expect(deviceMaterials).toHaveLength(11);
    expect(Object.keys(DEFAULT_MATERIAL_ICON_URLS)).toEqual([
      "chiller",
      "pump",
      "coolingTower",
      "plateHeatExchanger",
      "airCompressor",
      "valve",
      "powerCabinet",
      "groupControlCabinet",
      "flowMeter",
      "thermoHygrometer",
      "electricityMeter",
    ]);

    for (const material of deviceMaterials) {
      expect(material.thumbnail).toBe(material.defaultVisual.src);
      expect(material.defaultVisual.renderType).toBe("svg");
      expect(material.defaultVisual.src).toMatch(/\.svg$/);
    }
  });

  it("为可连接 HVAC 物料提供稳定且合法的共享端口元数据", () => {
    const materials = createBuiltinMaterials(MATERIAL_LABELS);
    const connectableTypes = materials
      .filter((material) => material.ports)
      .map((item) => item.type);
    expect(connectableTypes).toEqual([
      "chiller",
      "pump",
      "cooling_tower",
      "plate_heat_exchanger",
      "air_compressor",
      "valve",
      "flow_meter",
    ]);
    expect(materials.find((material) => material.type === "pump")?.ports).toEqual([
      {
        id: "inlet",
        direction: "input",
        medium: "water",
        role: "inlet",
        anchor: { x: 0, y: 0.5 },
      },
      {
        id: "outlet",
        direction: "output",
        medium: "water",
        role: "outlet",
        anchor: { x: 1, y: 0.5 },
      },
    ]);

    for (const material of materials) {
      const ids = new Set<string>();
      for (const port of material.ports ?? []) {
        expect(ids.has(port.id)).toBe(false);
        ids.add(port.id);
        expect(port.medium.trim()).not.toBe("");
        expect(port.role.trim()).not.toBe("");
        expect(port.anchor.x).toBeGreaterThanOrEqual(0);
        expect(port.anchor.x).toBeLessThanOrEqual(1);
        expect(port.anchor.y).toBeGreaterThanOrEqual(0);
        expect(port.anchor.y).toBeLessThanOrEqual(1);
      }
    }
  });
});
