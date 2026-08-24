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
  chillerChilledWaterInlet: "冷冻水入口",
  chillerChilledWaterOutlet: "冷冻水出口",
  chillerCoolingWaterInlet: "冷却水入口",
  chillerCoolingWaterOutlet: "冷却水出口",
  pump: "水泵",
  pumpSuction: "吸入口",
  pumpDischarge: "排出口",
  coolingTower: "冷却塔",
  plateHeatExchanger: "板换",
  airCompressor: "空压机",
  airDryer: "冷干机",
  airReceiverTank: "储气罐",
  valve: "阀门",
  powerCabinet: "供电箱",
  groupControlCabinet: "群控柜",
  flowMeter: "流量计",
  pressureSensor: "压力传感器",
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
      "air_dryer",
      "air_receiver_tank",
      "valve",
      "power_cabinet",
      "group_control_cabinet",
      "flow_meter",
      "pressure_sensor",
      "thermo_hygrometer",
      "electricity_meter",
    ]);

    const deviceMaterials = materials.filter((material) => material.defaultVisual.src);
    expect(deviceMaterials).toHaveLength(14);
    expect(Object.keys(DEFAULT_MATERIAL_ICON_URLS)).toEqual([
      "chiller",
      "pump",
      "coolingTower",
      "plateHeatExchanger",
      "airCompressor",
      "airDryer",
      "airReceiverTank",
      "valve",
      "powerCabinet",
      "groupControlCabinet",
      "flowMeter",
      "pressureSensor",
      "thermoHygrometer",
      "electricityMeter",
    ]);

    for (const material of deviceMaterials) {
      expect(material.thumbnail).toBe(material.defaultVisual.src);
      expect(material.defaultVisual.renderType).toBe("svg");
      expect(material.defaultVisual.src).toMatch(/\.svg$/);
    }

    expect(
      materials.filter((material) => material.connectionPorts?.length).map(({ type }) => type),
    ).toEqual(["chiller", "pump"]);
    expect(materials.find(({ type }) => type === "chiller")?.connectionPorts).toEqual([
      {
        id: "chilled-water-inlet",
        name: "冷冻水入口",
        role: "inlet",
        category: "process-piping",
        medium: "water",
        position: { x: 0, y: 0.45 },
        outward: { x: -1, y: 0 },
      },
      {
        id: "chilled-water-outlet",
        name: "冷冻水出口",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.45 },
        outward: { x: 1, y: 0 },
      },
      {
        id: "cooling-water-inlet",
        name: "冷却水入口",
        role: "inlet",
        category: "process-piping",
        medium: "water",
        position: { x: 0, y: 0.72 },
        outward: { x: -1, y: 0 },
      },
      {
        id: "cooling-water-outlet",
        name: "冷却水出口",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.72 },
        outward: { x: 1, y: 0 },
      },
    ]);
    expect(materials.find(({ type }) => type === "pump")?.connectionPorts).toEqual([
      {
        id: "suction",
        name: "吸入口",
        role: "inlet",
        category: "process-piping",
        medium: "water",
        position: { x: 0, y: 0.63 },
        outward: { x: -1, y: 0 },
      },
      {
        id: "discharge",
        name: "排出口",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 0.26, y: 0 },
        outward: { x: 0, y: -1 },
      },
    ]);
  });
});
