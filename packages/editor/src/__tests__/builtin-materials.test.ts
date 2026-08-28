import { describe, expect, it } from "vitest";

import { EN_US_MESSAGES } from "../i18n/messages";
import { createBuiltinMaterials } from "../materials";
import type { EditorMessages } from "../types/ui";

const PROVIDED_ICON_TYPES = [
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
];

describe("Vue builtin materials", () => {
  it("默认提供共享设备图标，并按当前 locale 解析名称", () => {
    const materials = createBuiltinMaterials();
    const typeSet = new Set(materials.map((material) => material.type));

    for (const type of PROVIDED_ICON_TYPES) {
      expect(typeSet).toContain(type);
      expect(materials.find((material) => material.type === type)?.defaultVisual.src).toMatch(
        /\.svg$/,
      );
    }

    const englishMaterials = createBuiltinMaterials(EN_US_MESSAGES.materials);
    expect(englishMaterials.find((material) => material.type === "chiller")?.name).toBe("Chiller");
    expect(
      englishMaterials.find((material) => material.type === "chiller")?.connectionPorts?.[0]?.name,
    ).toBe("Chilled-water inlet");
    expect(
      englishMaterials.find((material) => material.type === "chiller")?.connectionPorts?.[3]?.name,
    ).toBe("Cooling-water outlet");
    expect(
      englishMaterials.find((material) => material.type === "pump")?.connectionPorts?.[1]?.name,
    ).toBe("Discharge");
    expect(englishMaterials.find((material) => material.type === "flow_meter")?.name).toBe(
      "Flow Meter",
    );
    expect(englishMaterials.find((material) => material.type === "pressure_sensor")?.name).toBe(
      "Pressure Sensor",
    );
  });

  it("为旧版自定义文案补齐新增设备名称", () => {
    const legacyMaterialMessages: Partial<EditorMessages["materials"]> = {
      title: "Materials",
      rect: "Rectangle",
      circle: "Circle",
      polygon: "Polygon",
      textSingle: "Text",
      textMulti: "Multiline Text",
      chiller: "Chiller",
      pump: "Pump",
      coolingTower: "Cooling Tower",
      thermoHygrometer: "Thermo Hygrometer",
      electricityMeter: "Electricity Meter",
    };

    const materials = createBuiltinMaterials(legacyMaterialMessages);
    expect(materials.find((material) => material.type === "plate_heat_exchanger")?.name).toBe(
      "板换",
    );
  });
});
