import { MaterialCategory, type MaterialItem, type MaterialPortDefinition } from "../types/schema";

export type BuiltinMaterialLabels = {
  rect: string;
  circle: string;
  polygon: string;
  textSingle: string;
  textMulti: string;
  chiller: string;
  pump: string;
  coolingTower: string;
  plateHeatExchanger: string;
  airCompressor: string;
  valve: string;
  powerCabinet: string;
  groupControlCabinet: string;
  flowMeter: string;
  thermoHygrometer: string;
  electricityMeter: string;
};

export const DEFAULT_MATERIAL_ICON_URLS = Object.freeze({
  chiller: new URL("./assets/hvac/chiller.svg", import.meta.url).href,
  pump: new URL("./assets/hvac/pump.svg", import.meta.url).href,
  coolingTower: new URL("./assets/hvac/cooling-tower.svg", import.meta.url).href,
  plateHeatExchanger: new URL("./assets/hvac/plate-heat-exchanger.svg", import.meta.url).href,
  airCompressor: new URL("./assets/hvac/air-compressor.svg", import.meta.url).href,
  valve: new URL("./assets/hvac/valve.svg", import.meta.url).href,
  powerCabinet: new URL("./assets/hvac/power-cabinet.svg", import.meta.url).href,
  groupControlCabinet: new URL("./assets/hvac/group-control-cabinet.svg", import.meta.url).href,
  flowMeter: new URL("./assets/hvac/flow-meter.svg", import.meta.url).href,
  thermoHygrometer: new URL("./assets/meters/thermo-hygrometer.svg", import.meta.url).href,
  electricityMeter: new URL("./assets/meters/electricity-meter.svg", import.meta.url).href,
});

export type BuiltinMaterialIconName = keyof typeof DEFAULT_MATERIAL_ICON_URLS;

function createSvgMaterial(options: {
  type: string;
  name: string;
  category: MaterialItem["category"];
  src: string;
  width?: number;
  height?: number;
  ports?: readonly MaterialPortDefinition[];
}): MaterialItem {
  const material: MaterialItem = {
    type: options.type,
    name: options.name,
    category: options.category,
    thumbnail: options.src,
    defaultVisual: {
      width: options.width ?? 160,
      height: options.height ?? 160,
      renderType: "svg",
      src: options.src,
    },
  };
  if (options.ports) {
    material.ports = options.ports.map((port) => ({ ...port, anchor: { ...port.anchor } }));
  }
  return material;
}

export function createBuiltinMaterials(labels: BuiltinMaterialLabels): MaterialItem[] {
  return [
    {
      type: "rect",
      name: labels.rect,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 160, height: 96, renderType: "rect" },
    },
    {
      type: "circle",
      name: labels.circle,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 120, height: 120, renderType: "circle" },
    },
    {
      type: "polygon",
      name: labels.polygon,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 140, height: 140, renderType: "polygon" },
    },
    {
      type: "text_single",
      name: labels.textSingle,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 200, height: 48, renderType: "text" },
    },
    {
      type: "text_multi",
      name: labels.textMulti,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 260, height: 120, renderType: "text" },
    },
    createSvgMaterial({
      type: "chiller",
      name: labels.chiller,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.chiller,
      ports: [
        {
          id: "chilled-water-in",
          direction: "input",
          medium: "water",
          role: "chilled-water-return",
          anchor: { x: 0, y: 0.3 },
        },
        {
          id: "chilled-water-out",
          direction: "output",
          medium: "water",
          role: "chilled-water-supply",
          anchor: { x: 1, y: 0.3 },
        },
        {
          id: "cooling-water-in",
          direction: "input",
          medium: "water",
          role: "cooling-water-return",
          anchor: { x: 0, y: 0.7 },
        },
        {
          id: "cooling-water-out",
          direction: "output",
          medium: "water",
          role: "cooling-water-supply",
          anchor: { x: 1, y: 0.7 },
        },
      ],
    }),
    createSvgMaterial({
      type: "pump",
      name: labels.pump,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.pump,
      ports: [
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
      ],
    }),
    createSvgMaterial({
      type: "cooling_tower",
      name: labels.coolingTower,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.coolingTower,
      ports: [
        {
          id: "inlet",
          direction: "input",
          medium: "water",
          role: "cooling-water-return",
          anchor: { x: 0, y: 0.5 },
        },
        {
          id: "outlet",
          direction: "output",
          medium: "water",
          role: "cooling-water-supply",
          anchor: { x: 1, y: 0.5 },
        },
      ],
    }),
    createSvgMaterial({
      type: "plate_heat_exchanger",
      name: labels.plateHeatExchanger,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.plateHeatExchanger,
      ports: [
        {
          id: "primary-in",
          direction: "input",
          medium: "water",
          role: "primary-return",
          anchor: { x: 0, y: 0.3 },
        },
        {
          id: "primary-out",
          direction: "output",
          medium: "water",
          role: "primary-supply",
          anchor: { x: 1, y: 0.3 },
        },
        {
          id: "secondary-in",
          direction: "input",
          medium: "water",
          role: "secondary-return",
          anchor: { x: 0, y: 0.7 },
        },
        {
          id: "secondary-out",
          direction: "output",
          medium: "water",
          role: "secondary-supply",
          anchor: { x: 1, y: 0.7 },
        },
      ],
    }),
    createSvgMaterial({
      type: "air_compressor",
      name: labels.airCompressor,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.airCompressor,
      ports: [
        {
          id: "air-inlet",
          direction: "input",
          medium: "air",
          role: "ambient-air",
          anchor: { x: 0, y: 0.5 },
        },
        {
          id: "air-outlet",
          direction: "output",
          medium: "compressed-air",
          role: "compressed-air-supply",
          anchor: { x: 1, y: 0.5 },
        },
      ],
    }),
    createSvgMaterial({
      type: "valve",
      name: labels.valve,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.valve,
      ports: [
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
      ],
    }),
    createSvgMaterial({
      type: "power_cabinet",
      name: labels.powerCabinet,
      category: MaterialCategory.ELECTRICAL,
      src: DEFAULT_MATERIAL_ICON_URLS.powerCabinet,
    }),
    createSvgMaterial({
      type: "group_control_cabinet",
      name: labels.groupControlCabinet,
      category: MaterialCategory.ELECTRICAL,
      src: DEFAULT_MATERIAL_ICON_URLS.groupControlCabinet,
    }),
    createSvgMaterial({
      type: "flow_meter",
      name: labels.flowMeter,
      category: MaterialCategory.SENSOR,
      src: DEFAULT_MATERIAL_ICON_URLS.flowMeter,
      ports: [
        {
          id: "inlet",
          direction: "input",
          medium: "water",
          role: "measurement-inlet",
          anchor: { x: 0, y: 0.5 },
        },
        {
          id: "outlet",
          direction: "output",
          medium: "water",
          role: "measurement-outlet",
          anchor: { x: 1, y: 0.5 },
        },
      ],
    }),
    createSvgMaterial({
      type: "thermo_hygrometer",
      name: labels.thermoHygrometer,
      category: MaterialCategory.SENSOR,
      src: DEFAULT_MATERIAL_ICON_URLS.thermoHygrometer,
      width: 87,
      height: 150,
    }),
    createSvgMaterial({
      type: "electricity_meter",
      name: labels.electricityMeter,
      category: MaterialCategory.SENSOR,
      src: DEFAULT_MATERIAL_ICON_URLS.electricityMeter,
      width: 117,
      height: 150,
    }),
  ];
}
