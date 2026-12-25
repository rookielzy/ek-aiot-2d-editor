import { airStationFrames, createAirStationDocument, formatAirStationSummary } from "./airStation";
import {
  basicMotionWallFrames,
  createBasicMotionWallDocument,
  formatBasicMotionSummary,
} from "./basicMotionWall";
import type { DemoCaseDefinition } from "./demoControls";
import { createFaultLabDocument, faultLabFrames, formatFaultLabSummary } from "./faultLab";
import {
  createMaterialDemoDocument,
  createMaterialDemoMaterials,
  formatMaterialDemoSummary,
  materialDemoFrames,
} from "./materialDemo";
import {
  createPowerMonitorDocument,
  formatPowerMonitorSummary,
  powerMonitorFrames,
} from "./powerMonitor";
import {
  createProcessDemoDocument,
  formatProcessDemoSummary,
  processDemoFrames,
} from "./processDemo";
import { createStationDocument, stationFrames } from "./station";
import {
  createWaterSystemDocument,
  formatWaterSystemSummary,
  waterSystemFrames,
} from "./waterSystem";

export const demoCases = {
  station: {
    id: "station",
    title: { zh: "智慧冷站 · 模拟", en: "Cooling station · Simulation" },
    createDocument: createStationDocument,
    frames: stationFrames,
    defaultFrame: "running",
    formatOutput: (values) =>
      `${values["meter:flow"] ?? "—"} m³/h · ${values["valve:opening"] ?? "—"}%`,
  },
  air: {
    id: "air",
    title: { zh: "空压机站 · 模拟", en: "Air compressor station · Simulation" },
    createDocument: createAirStationDocument,
    frames: airStationFrames,
    defaultFrame: "loaded",
    formatOutput: formatAirStationSummary,
  },
  water: {
    id: "water",
    title: { zh: "水处理系统 · 模拟", en: "Water treatment system · Simulation" },
    createDocument: createWaterSystemDocument,
    frames: waterSystemFrames,
    defaultFrame: "normal",
    formatOutput: formatWaterSystemSummary,
  },
  power: {
    id: "power",
    title: { zh: "配电监控 · 模拟", en: "Power distribution · Simulation" },
    createDocument: createPowerMonitorDocument,
    frames: powerMonitorFrames,
    defaultFrame: "forward",
    formatOutput: formatPowerMonitorSummary,
  },
  basics: {
    id: "basics",
    title: { zh: "基础动效展示墙 · B01–B12", en: "Basic motion wall · B01–B12" },
    createDocument: createBasicMotionWallDocument,
    frames: basicMotionWallFrames,
    defaultFrame: "active",
    formatOutput: formatBasicMotionSummary,
  },
  process: {
    id: "process",
    title: {
      zh: "工艺编排演示 · 时间轴与支路追踪",
      en: "Process orchestration · Timeline & trace",
    },
    createDocument: createProcessDemoDocument,
    frames: processDemoFrames,
    defaultFrame: "runningA",
    formatOutput: formatProcessDemoSummary,
  },
  material: {
    id: "material",
    title: {
      zh: "自定义物料制作 · SVG 分层、遮罩与帧序列",
      en: "Custom material authoring · SVG parts, masks & frames",
    },
    createDocument: createMaterialDemoDocument,
    createMaterials: createMaterialDemoMaterials,
    frames: materialDemoFrames,
    defaultFrame: "running",
    formatOutput: formatMaterialDemoSummary,
  },
  "fault-lab": {
    id: "fault-lab",
    title: {
      zh: "故障模拟中心 · 断线、冲突与固定时钟回归",
      en: "Fault simulation lab · Isolation, conflicts & fixed clock",
    },
    createDocument: createFaultLabDocument,
    frames: faultLabFrames,
    defaultFrame: "isolatedConflict",
    formatOutput: (values, locale) =>
      formatFaultLabSummary(values, locale, faultLabFrames.isolatedConflict.scopedValues),
  },
} satisfies Record<string, DemoCaseDefinition>;

export function getDemoCase(id: string | null): DemoCaseDefinition | undefined {
  if (id !== null && Object.prototype.hasOwnProperty.call(demoCases, id)) {
    return demoCases[id as keyof typeof demoCases];
  }
  return undefined;
}
