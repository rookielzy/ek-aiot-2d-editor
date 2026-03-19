import { ZH_CN_MESSAGES } from "../i18n/messages";
import { MaterialCategory, type MaterialItem } from "../types/schema";
import type { EditorMessages } from "../types/ui";

const chillerPng = new URL("./assets/hvac/chiller.png", import.meta.url).href;
const pumpPng = new URL("./assets/hvac/pump.png", import.meta.url).href;
const towerPng = new URL("./assets/hvac/tower.png", import.meta.url).href;
const thermoHygrometerSvg = new URL("./assets/meters/thermo-hygrometer.svg", import.meta.url).href;
const electricityMeterSvg = new URL("./assets/meters/electricity-meter.svg", import.meta.url).href;

export function createBuiltinMaterials(
  materialMessages: EditorMessages["materials"] = ZH_CN_MESSAGES.materials,
): MaterialItem[] {
  return [
    {
      type: "rect",
      name: materialMessages.rect,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 160, height: 96, renderType: "rect" },
    },
    {
      type: "circle",
      name: materialMessages.circle,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 120, height: 120, renderType: "circle" },
    },
    {
      type: "polygon",
      name: materialMessages.polygon,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 140, height: 140, renderType: "polygon" },
    },
    {
      type: "text_single",
      name: materialMessages.textSingle,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 200, height: 48, renderType: "text" },
    },
    {
      type: "text_multi",
      name: materialMessages.textMulti,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 260, height: 120, renderType: "text" },
    },
    {
      type: "chiller",
      name: materialMessages.chiller,
      category: MaterialCategory.HVAC,
      thumbnail: chillerPng,
      defaultVisual: { width: 150, height: 151, renderType: "image", src: chillerPng },
    },
    {
      type: "pump",
      name: materialMessages.pump,
      category: MaterialCategory.HVAC,
      thumbnail: pumpPng,
      defaultVisual: { width: 150, height: 150, renderType: "image", src: pumpPng },
    },
    {
      type: "cooling_tower",
      name: materialMessages.coolingTower,
      category: MaterialCategory.HVAC,
      thumbnail: towerPng,
      defaultVisual: { width: 150, height: 150, renderType: "image", src: towerPng },
    },
    {
      type: "thermo_hygrometer",
      name: materialMessages.thermoHygrometer,
      category: MaterialCategory.SENSOR,
      thumbnail: thermoHygrometerSvg,
      defaultVisual: { width: 87, height: 150, renderType: "svg", src: thermoHygrometerSvg },
    },
    {
      type: "electricity_meter",
      name: materialMessages.electricityMeter,
      category: MaterialCategory.SENSOR,
      thumbnail: electricityMeterSvg,
      defaultVisual: { width: 117, height: 150, renderType: "svg", src: electricityMeterSvg },
    },
  ];
}

export const materials: MaterialItem[] = createBuiltinMaterials();
