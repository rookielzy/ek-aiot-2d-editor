import {
  ConnectionPortRole,
  MaterialCategory,
  type ConnectionPort,
  type MaterialItem,
} from "../types/schema";

export type BuiltinMaterialLabels = {
  rect: string;
  circle: string;
  polygon: string;
  textSingle: string;
  textMulti: string;
  chiller: string;
  chillerChilledWaterInlet?: string;
  chillerChilledWaterOutlet?: string;
  chillerCoolingWaterInlet?: string;
  chillerCoolingWaterOutlet?: string;
  pump: string;
  pumpSuction?: string;
  pumpDischarge?: string;
  coolingTower: string;
  plateHeatExchanger: string;
  airCompressor: string;
  airDryer: string;
  airReceiverTank: string;
  valve: string;
  powerCabinet: string;
  groupControlCabinet: string;
  flowMeter: string;
  pressureSensor: string;
  thermoHygrometer: string;
  electricityMeter: string;
};

export const DEFAULT_MATERIAL_ICON_URLS = Object.freeze({
  chiller: new URL("./assets/hvac/chiller.svg", import.meta.url).href,
  pump: new URL("./assets/hvac/pump.svg", import.meta.url).href,
  coolingTower: new URL("./assets/hvac/cooling-tower.svg", import.meta.url).href,
  plateHeatExchanger: new URL("./assets/hvac/plate-heat-exchanger.svg", import.meta.url).href,
  airCompressor: new URL("./assets/hvac/air-compressor.svg", import.meta.url).href,
  airDryer: new URL("./assets/hvac/air-dryer.svg", import.meta.url).href,
  airReceiverTank: new URL("./assets/hvac/air-receiver-tank.svg", import.meta.url).href,
  valve: new URL("./assets/hvac/valve.svg", import.meta.url).href,
  powerCabinet: new URL("./assets/hvac/power-cabinet.svg", import.meta.url).href,
  groupControlCabinet: new URL("./assets/hvac/group-control-cabinet.svg", import.meta.url).href,
  flowMeter: new URL("./assets/hvac/flow-meter.svg", import.meta.url).href,
  pressureSensor: new URL("./assets/hvac/pressure-sensor.svg", import.meta.url).href,
  thermoHygrometer: new URL("./assets/meters/thermo-hygrometer.svg", import.meta.url).href,
  electricityMeter: new URL("./assets/meters/electricity-meter.svg", import.meta.url).href,
});

export type BuiltinMaterialIconName = keyof typeof DEFAULT_MATERIAL_ICON_URLS;

function createSvgMaterial(options: {
  type: string;
  name: string;
  category: MaterialItem["category"];
  src: string;
  panelOffSrc?: string;
  valveHandle?: MaterialItem["valveHandle"];
  impeller?: MaterialItem["impeller"];
  width?: number;
  height?: number;
  connectionPorts?: readonly ConnectionPort[];
}): MaterialItem {
  return {
    ...(options.valveHandle ? { valveHandle: options.valveHandle } : {}),
    ...(options.impeller ? { impeller: options.impeller } : {}),
    type: options.type,
    name: options.name,
    category: options.category,
    thumbnail: options.src,
    defaultVisual: {
      width: options.width ?? 160,
      height: options.height ?? 160,
      renderType: "svg",
      src: options.src,
      ...(options.panelOffSrc ? { panelOffSrc: options.panelOffSrc } : {}),
    },
    ...(options.connectionPorts ? { connectionPorts: options.connectionPorts } : {}),
  };
}

function waterPort(options: Omit<ConnectionPort, "category" | "medium">): ConnectionPort {
  return {
    ...options,
    category: "process-piping",
    medium: "water",
  };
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
      panelOffSrc: DEFAULT_MATERIAL_ICON_URLS.chiller + "#panel-off",
      connectionPorts: [
        waterPort({
          id: "chilled-water-inlet",
          name: labels.chillerChilledWaterInlet ?? "Chilled-water inlet",
          role: ConnectionPortRole.INLET,
          position: { x: 0, y: 0.45 },
          outward: { x: -1, y: 0 },
        }),
        waterPort({
          id: "chilled-water-outlet",
          name: labels.chillerChilledWaterOutlet ?? "Chilled-water outlet",
          role: ConnectionPortRole.OUTLET,
          position: { x: 1, y: 0.45 },
          outward: { x: 1, y: 0 },
        }),
        waterPort({
          id: "cooling-water-inlet",
          name: labels.chillerCoolingWaterInlet ?? "Cooling-water inlet",
          role: ConnectionPortRole.INLET,
          position: { x: 0, y: 0.72 },
          outward: { x: -1, y: 0 },
        }),
        waterPort({
          id: "cooling-water-outlet",
          name: labels.chillerCoolingWaterOutlet ?? "Cooling-water outlet",
          role: ConnectionPortRole.OUTLET,
          position: { x: 1, y: 0.72 },
          outward: { x: 1, y: 0 },
        }),
      ],
    }),
    createSvgMaterial({
      type: "pump",
      impeller: {
        partId: "impeller",
        version: "1",
        pivotX: 18.75,
        pivotY: 63.75,
        radius: 8,
        aspect: 0.66,
        tilt: -32,
        rpm: 30,
      },
      name: labels.pump,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.pump,
      connectionPorts: [
        waterPort({
          id: "suction",
          name: labels.pumpSuction ?? "Suction",
          role: ConnectionPortRole.INLET,
          position: { x: 0, y: 0.63 },
          outward: { x: -1, y: 0 },
        }),
        waterPort({
          id: "discharge",
          name: labels.pumpDischarge ?? "Discharge",
          role: ConnectionPortRole.OUTLET,
          position: { x: 0.26, y: 0 },
          outward: { x: 0, y: -1 },
        }),
      ],
    }),
    createSvgMaterial({
      type: "cooling_tower",
      impeller: {
        partId: "fan",
        version: "1",
        pivotX: 44.375,
        pivotY: 25,
        radius: 8,
        tilt: 90,
        aspect: 0.58,
        rpm: 30,
      },
      name: labels.coolingTower,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.coolingTower,
    }),
    createSvgMaterial({
      type: "plate_heat_exchanger",
      name: labels.plateHeatExchanger,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.plateHeatExchanger,
    }),
    createSvgMaterial({
      type: "air_compressor",
      name: labels.airCompressor,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.airCompressor,
    }),
    createSvgMaterial({
      type: "air_dryer",
      name: labels.airDryer,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.airDryer,
    }),
    createSvgMaterial({
      type: "air_receiver_tank",
      name: labels.airReceiverTank,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.airReceiverTank,
    }),
    createSvgMaterial({
      type: "valve",
      name: labels.valve,
      category: MaterialCategory.HVAC,
      src: DEFAULT_MATERIAL_ICON_URLS.valve,
      valveHandle: { partId: "handle", version: "1", pivotX: 50, pivotY: 25, radius: 20 },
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
    }),
    createSvgMaterial({
      type: "pressure_sensor",
      name: labels.pressureSensor,
      category: MaterialCategory.SENSOR,
      src: DEFAULT_MATERIAL_ICON_URLS.pressureSensor,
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
