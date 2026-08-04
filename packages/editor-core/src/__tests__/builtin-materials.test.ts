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
  });
});
