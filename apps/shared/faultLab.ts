import {
  CanvasSizeMode,
  EditorSchemaVersion,
  createHeadlessEditor,
  createSaveScenarioCommand,
  observeMotion,
  type BindingValues,
  type DataConnection,
  type DataDeviceRealtimeItem,
  type EditorDocument,
  type InspectorView,
  type NodeInstance,
  type RotationRule,
  type ScenarioFrame,
  type ScenarioInput,
  type ScopedBindingValue,
  type SimulationScenario,
  type StageHandle,
  type StyleRule,
} from "@ek-aiot/2d-editor-core";
import type { DemoFrame, DemoLocale } from "./demoControls";
import { createDataBinding, createDemoDataConnection, createVisual } from "./sampleDocument";

export const FAULT_LAB_SCENARIO_NAME = "故障模拟中心固定时钟回放";

export const FAULT_LAB_IDS = {
  connections: {
    stationA: "station-a",
    stationB: "station-b",
  },
  nodes: {
    stationAP01: "station-a-p01",
    stationBP01: "station-b-p01",
    conflictUnit: "conflict-unit",
    valve: "valve",
    rotorPump: "rotor-pump",
    templatePump1: "template-pump-1",
    templatePump2: "template-pump-2",
    presetPump3: "preset-pump-3",
    missingFieldPump: "missing-field-pump",
    missingPartPanel: "missing-part-panel",
    brokenBindingNode: "broken-binding-node",
  },
  devices: {
    sameNamePump: "P-01",
    conflictUnit: "UNIT-01",
    valve: "V-01",
    rotorPump: "P-02",
    templatePump1: "P-T1",
    templatePump2: "P-T2",
    presetPump3: "P-P3",
    missingFieldPump: "P-MF",
    missingPartPanel: "P-MP",
  },
  brokenField: "missing_pressure",
  library: {
    sharedTemplateId: "fault-lab-pump-template",
    sharedTemplateVersion: "v1",
    independentPresetId: "fault-lab-pump-preset",
    independentPresetVersion: "v1",
  },
} as const;

export const FAULT_LAB_MILESTONES_MS = [
  0, 1000, 1100, 1200, 1300, 2000, 3000, 3250, 4000, 4500, 5000, 6000,
] as const;

export interface FaultLabMilestoneSpec {
  readonly at: number;
  readonly zh: string;
  readonly en: string;
}

export const FAULT_LAB_QUICK_MILESTONES: readonly FaultLabMilestoneSpec[] = [
  { at: 0, zh: "0s 等待首包 / 冲突", en: "0s Waiting / Conflict" },
  { at: 1000, zh: "1s 30rpm / 阀开80%", en: "1s 30rpm / Valve 80%" },
  { at: 1100, zh: "1.1s 阀途中改40%", en: "1.1s Valve retarget 40%" },
  { at: 1300, zh: "1.3s 阀到位36°", en: "1.3s Valve 36°" },
  { at: 2000, zh: "2s 180° / 解障 / B空", en: "2s 180° / Clear / B null" },
  { at: 3000, zh: "3s 平滑切60rpm", en: "3s Smooth 60rpm" },
  { at: 3250, zh: "3.25s 90°连续相位", en: "3.25s 90° continuous" },
  { at: 4000, zh: "4s 缺速仍运行", en: "4s Missing speed" },
  { at: 5000, zh: "5s 断线未知", en: "5s Disconnected" },
  { at: 6000, zh: "6s 重连离线不补播", en: "6s Offline no catch-up" },
];

export interface FaultLabFrame extends DemoFrame {
  readonly scopedValues: readonly ScopedBindingValue[];
  readonly flatValues: BindingValues;
}

function makeTempStyles(): StyleRule[] {
  return [
    {
      id: "normal-temp",
      name: "正常温度",
      enabled: true,
      priority: 40,
      propertyId: "temperature",
      min: -50,
      max: 79.99,
      fill: "#dcfce7",
    },
    {
      id: "overtemp",
      name: "过温告警",
      enabled: true,
      priority: 80,
      propertyId: "temperature",
      min: 80,
      max: 200,
      fill: "#f97316",
    },
  ];
}

function makeConflictStyles(): StyleRule[] {
  return [
    {
      id: "run",
      name: "运行绿",
      enabled: true,
      priority: 50,
      propertyId: "run",
      equals: true,
      fill: "#16a34a",
    },
    {
      id: "overtemp",
      name: "过温橙",
      enabled: true,
      priority: 80,
      propertyId: "overtemp",
      equals: true,
      fill: "#f97316",
    },
    {
      id: "fault",
      name: "故障红",
      enabled: true,
      priority: 100,
      propertyId: "fault",
      equals: true,
      fill: "#dc2626",
    },
    {
      id: "hover-outline",
      name: "悬停描边",
      enabled: true,
      priority: 60,
      propertyId: "hover",
      equals: true,
      stroke: "#0284c7",
      strokeWidth: 4,
    },
  ];
}

function makeStandardPumpRotation(rpm = 30): RotationRule {
  return {
    enabled: true,
    direction: "clockwise",
    rpm,
    pivotX: 18.75,
    pivotY: 63.75,
    target: { kind: "impeller", partId: "impeller", version: "1" },
    feedback: { propertyId: "run", running: 42, offline: 17 },
    parameter: { source: "direct", target: "rpm", propertyId: "speed", followMs: 0 },
  };
}

function numInput(
  connectionId: string,
  deviceId: string,
  propertyId: string,
  value: number,
): ScenarioInput {
  return { connectionId, deviceId, propertyId, kind: "number", value };
}

function boolInput(
  connectionId: string,
  deviceId: string,
  propertyId: string,
  value: boolean,
): ScenarioInput {
  return { connectionId, deviceId, propertyId, kind: "boolean", value };
}

function emptyInput(connectionId: string, deviceId: string, propertyId: string): ScenarioInput {
  return { connectionId, deviceId, propertyId, kind: "empty", value: null };
}

function missingInput(connectionId: string, deviceId: string, propertyId: string): ScenarioInput {
  return { connectionId, deviceId, propertyId, kind: "missing", value: null };
}

function offlineInput(connectionId: string, deviceId: string, propertyId: string): ScenarioInput {
  return { connectionId, deviceId, propertyId, kind: "offline", value: null };
}

interface FaultLabReplayStep {
  readonly at: number;
  readonly stationATemp: number;
  readonly stationBTemp: number | null;
  readonly faultActive: boolean;
  readonly valveOpening: number;
  readonly rotorMode:
    | "waiting"
    | "running30"
    | "running60"
    | "missingSpeed"
    | "offlineFault"
    | "offlineFirst";
}

const FAULT_LAB_REPLAY_STEPS: readonly FaultLabReplayStep[] = [
  {
    at: 0,
    stationATemp: 35,
    stationBTemp: 85,
    faultActive: true,
    valveOpening: 20,
    rotorMode: "waiting",
  },
  {
    at: 1000,
    stationATemp: 35,
    stationBTemp: 85,
    faultActive: true,
    valveOpening: 80,
    rotorMode: "running30",
  },
  {
    at: 1100,
    stationATemp: 35,
    stationBTemp: 85,
    faultActive: true,
    valveOpening: 40,
    rotorMode: "running30",
  },
  {
    at: 2000,
    stationATemp: 35,
    stationBTemp: null,
    faultActive: false,
    valveOpening: 40,
    rotorMode: "running30",
  },
  {
    at: 3000,
    stationATemp: 35,
    stationBTemp: null,
    faultActive: false,
    valveOpening: 40,
    rotorMode: "running60",
  },
  {
    at: 4000,
    stationATemp: 35,
    stationBTemp: null,
    faultActive: false,
    valveOpening: 40,
    rotorMode: "missingSpeed",
  },
  {
    at: 5000,
    stationATemp: 35,
    stationBTemp: null,
    faultActive: false,
    valveOpening: 40,
    rotorMode: "offlineFault",
  },
  {
    at: 6000,
    stationATemp: 35,
    stationBTemp: null,
    faultActive: false,
    valveOpening: 40,
    rotorMode: "offlineFirst",
  },
];

function buildReplayFrameInputs(step: FaultLabReplayStep): ScenarioInput[] {
  const { stationA, stationB } = FAULT_LAB_IDS.connections;
  const { sameNamePump, conflictUnit, valve, rotorPump } = FAULT_LAB_IDS.devices;
  const inputs: ScenarioInput[] = [
    numInput(stationA, sameNamePump, "temperature", step.stationATemp),
    step.stationBTemp === null
      ? emptyInput(stationB, sameNamePump, "temperature")
      : numInput(stationB, sameNamePump, "temperature", step.stationBTemp),
    boolInput(stationA, conflictUnit, "run", true),
    boolInput(stationA, conflictUnit, "overtemp", true),
    boolInput(stationA, conflictUnit, "fault", step.faultActive),
    boolInput(stationA, conflictUnit, "hover", true),
    numInput(stationA, valve, "opening", step.valveOpening),
  ];

  switch (step.rotorMode) {
    case "waiting":
      // Omit rotorPump inputs at 0 ms so the pump stays in "waiting for first packet".
      break;
    case "running30":
      inputs.push(
        numInput(stationA, rotorPump, "run", 42),
        numInput(stationA, rotorPump, "speed", 30),
      );
      break;
    case "running60":
      inputs.push(
        numInput(stationA, rotorPump, "run", 42),
        numInput(stationA, rotorPump, "speed", 60),
      );
      break;
    case "missingSpeed":
      inputs.push(
        numInput(stationA, rotorPump, "run", 42),
        missingInput(stationA, rotorPump, "speed"),
      );
      break;
    case "offlineFault":
      inputs.push(
        offlineInput(stationA, rotorPump, "run"),
        offlineInput(stationA, rotorPump, "speed"),
      );
      break;
    case "offlineFirst":
      inputs.push(numInput(stationA, rotorPump, "run", 17));
      break;
  }

  return inputs;
}

export function createFaultLabScenario(): SimulationScenario {
  const frames: ScenarioFrame[] = FAULT_LAB_REPLAY_STEPS.map((step) => ({
    at: step.at,
    inputs: buildReplayFrameInputs(step),
  }));
  return {
    name: FAULT_LAB_SCENARIO_NAME,
    frames,
  };
}

function makeScopedLiveSet(params: {
  stationATemp?: number | null;
  stationBTemp?: number | null;
  includeScopedTemp?: boolean;
  fault: boolean;
  hover?: boolean;
  valveOpening: number;
  rotorRun?: number | null;
  rotorSpeed?: number | null;
  rotorQuality?: ScopedBindingValue["quality"];
  rotorExpired?: boolean;
}): { scopedValues: ScopedBindingValue[]; flatValues: BindingValues } {
  const { stationA, stationB } = FAULT_LAB_IDS.connections;
  const {
    sameNamePump,
    conflictUnit,
    valve,
    rotorPump,
    templatePump1,
    templatePump2,
    presetPump3,
  } = FAULT_LAB_IDS.devices;
  const scopedValues: ScopedBindingValue[] = [];
  if (params.includeScopedTemp !== false) {
    if (params.stationATemp !== undefined) {
      scopedValues.push({
        connectionId: stationA,
        deviceId: sameNamePump,
        propertyId: "temperature",
        value: params.stationATemp,
        authority: "host",
        sourceId: "station-a-gateway",
        sampledAt: 1_700_000_000_000,
        receivedAt: 1_700_000_000_050,
        sequence: 1,
      });
    }
    if (params.stationBTemp !== undefined) {
      scopedValues.push({
        connectionId: stationB,
        deviceId: sameNamePump,
        propertyId: "temperature",
        value: params.stationBTemp,
        authority: "host",
        sourceId: "station-b-gateway",
        sampledAt: 1_700_000_000_000,
        receivedAt: 1_700_000_000_050,
        sequence: 1,
      });
    }
  }

  scopedValues.push(
    { connectionId: stationA, deviceId: conflictUnit, propertyId: "run", value: true },
    { connectionId: stationA, deviceId: conflictUnit, propertyId: "overtemp", value: true },
    { connectionId: stationA, deviceId: conflictUnit, propertyId: "fault", value: params.fault },
    {
      connectionId: stationA,
      deviceId: conflictUnit,
      propertyId: "hover",
      value: params.hover ?? true,
    },
    {
      connectionId: stationA,
      deviceId: valve,
      propertyId: "opening",
      value: params.valveOpening,
    },
    { connectionId: stationA, deviceId: templatePump1, propertyId: "run", value: 42 },
    { connectionId: stationA, deviceId: templatePump1, propertyId: "speed", value: 30 },
    { connectionId: stationA, deviceId: templatePump2, propertyId: "run", value: 42 },
    { connectionId: stationA, deviceId: templatePump2, propertyId: "speed", value: 30 },
    { connectionId: stationA, deviceId: presetPump3, propertyId: "run", value: 42 },
    { connectionId: stationA, deviceId: presetPump3, propertyId: "speed", value: 30 },
  );

  if (params.rotorRun !== undefined) {
    scopedValues.push({
      connectionId: stationA,
      deviceId: rotorPump,
      propertyId: "run",
      value: params.rotorRun,
      quality: params.rotorQuality,
      ...(params.rotorExpired
        ? {
            reporting: "periodic" as const,
            sampledAt: 1_700_000_000_000,
            maxAgeMs: 500,
          }
        : {}),
    });
  }
  if (params.rotorSpeed !== undefined) {
    scopedValues.push({
      connectionId: stationA,
      deviceId: rotorPump,
      propertyId: "speed",
      value: params.rotorSpeed,
      quality: params.rotorQuality,
      ...(params.rotorExpired
        ? {
            reporting: "periodic" as const,
            sampledAt: 1_700_000_000_000,
            maxAgeMs: 500,
          }
        : {}),
    });
  }

  // Flat legacy payload always includes the ambiguous "P-01:temperature": 50 probe.
  const flatValues: BindingValues = {
    "P-01:temperature": 50,
  };
  return { scopedValues, flatValues };
}

export const faultLabFrames = {
  isolatedConflict: (() => {
    const { scopedValues, flatValues } = makeScopedLiveSet({
      stationATemp: 35,
      stationBTemp: 85,
      fault: true,
      valveOpening: 20,
      rotorRun: 42,
      rotorSpeed: 30,
    });
    return {
      zh: "同名设备隔离 (35/85 vs 扁平50) · 故障覆盖过温",
      en: "Scoped P-01 (35/85 vs flat 50) · Fault overrides overtemp",
      values: flatValues,
      flatValues,
      scopedValues,
    };
  })(),
  stationBEmptyFaultCleared: (() => {
    const { scopedValues, flatValues } = makeScopedLiveSet({
      stationATemp: 35,
      stationBTemp: null,
      fault: false,
      valveOpening: 40,
      rotorRun: 42,
      rotorSpeed: 60,
    });
    return {
      zh: "B站显式空值(不回退50) · 解除故障恢复过温橙",
      en: "Station B null (no 50 fallback) · Fault cleared -> orange",
      values: flatValues,
      flatValues,
      scopedValues,
    };
  })(),
  ambiguousFlatOnly: (() => {
    const { scopedValues, flatValues } = makeScopedLiveSet({
      includeScopedTemp: false,
      fault: false,
      valveOpening: 40,
      rotorRun: 42,
      rotorSpeed: 30,
    });
    return {
      zh: "仅扁平值50 (来源不明歧义)",
      en: "Flat 50 only (ambiguous source)",
      values: flatValues,
      flatValues,
      scopedValues,
    };
  })(),
  pumpMissingSpeed: (() => {
    const { scopedValues, flatValues } = makeScopedLiveSet({
      stationATemp: 35,
      stationBTemp: 85,
      fault: false,
      valveOpening: 40,
      rotorRun: 42,
      rotorSpeed: null,
    });
    return {
      zh: "水泵缺速但仍运行",
      en: "Pump missing speed while running",
      values: flatValues,
      flatValues,
      scopedValues,
    };
  })(),
  pumpExpired: (() => {
    const { scopedValues, flatValues } = makeScopedLiveSet({
      stationATemp: 35,
      stationBTemp: 85,
      fault: false,
      valveOpening: 40,
      rotorRun: 42,
      rotorSpeed: 30,
      rotorExpired: true,
    });
    return {
      zh: "水泵数据过期 (区别于停机)",
      en: "Pump reading expired (distinct from stopped)",
      values: flatValues,
      flatValues,
      scopedValues,
    };
  })(),
  pumpDisconnected: (() => {
    const { scopedValues, flatValues } = makeScopedLiveSet({
      stationATemp: 35,
      stationBTemp: 85,
      fault: false,
      valveOpening: 40,
      rotorRun: null,
      rotorSpeed: null,
      rotorQuality: "bad",
    });
    return {
      zh: "水泵通信异常 (未知)",
      en: "Pump bad quality (unknown)",
      values: flatValues,
      flatValues,
      scopedValues,
    };
  })(),
  pumpOffline: (() => {
    const { scopedValues, flatValues } = makeScopedLiveSet({
      stationATemp: 35,
      stationBTemp: 85,
      fault: false,
      valveOpening: 40,
      rotorRun: 17,
    });
    return {
      zh: "水泵重连首包离线",
      en: "Pump reconnected first packet offline",
      values: flatValues,
      flatValues,
      scopedValues,
    };
  })(),
} as const satisfies Record<string, FaultLabFrame>;

export type FaultLabFrameKey = keyof typeof faultLabFrames;

export function formatFaultLabSummary(
  values: BindingValues,
  locale: DemoLocale,
  scopedValues?: readonly ScopedBindingValue[],
): string {
  const findScoped = (connectionId: string, deviceId: string, propertyId: string) =>
    scopedValues?.find(
      (item) =>
        item.connectionId === connectionId &&
        item.deviceId === deviceId &&
        item.propertyId === propertyId,
    );
  const aTemp = findScoped(FAULT_LAB_IDS.connections.stationA, "P-01", "temperature");
  const bTemp = findScoped(FAULT_LAB_IDS.connections.stationB, "P-01", "temperature");
  const fault = findScoped(FAULT_LAB_IDS.connections.stationA, "UNIT-01", "fault");
  const speed = findScoped(FAULT_LAB_IDS.connections.stationA, "P-02", "speed");
  const flatTemp = values["P-01:temperature"];
  const fmt = (entry: ScopedBindingValue | undefined) =>
    entry === undefined
      ? locale === "en-US"
        ? "ambiguous"
        : "来源不明"
      : entry.value === null
        ? "null"
        : String(entry.value);
  if (locale === "en-US") {
    return `A/P-01=${fmt(aTemp)}°C · B/P-01=${fmt(bTemp)}°C (flat=${flatTemp ?? "—"}) · fault=${fault?.value ?? "—"} · speed=${speed?.value ?? "—"} rpm`;
  }
  return `A站P-01=${fmt(aTemp)}°C · B站P-01=${fmt(bTemp)}°C (扁平=${flatTemp ?? "—"}) · 故障=${fault?.value ?? "—"} · 转速=${speed?.value ?? "—"} rpm`;
}

function createFaultLabConnections(): Record<string, DataConnection> {
  const base = createDemoDataConnection();
  return {
    [FAULT_LAB_IDS.connections.stationA]: {
      ...base,
      id: FAULT_LAB_IDS.connections.stationA,
      name: "A 站数据源",
      baseUrl: `${base.baseUrl}/station-a`,
    },
    [FAULT_LAB_IDS.connections.stationB]: {
      ...base,
      id: FAULT_LAB_IDS.connections.stationB,
      name: "B 站数据源",
      baseUrl: `${base.baseUrl}/station-b`,
    },
  };
}

export function createFaultLabDocument(): EditorDocument {
  const connections = createFaultLabConnections();
  const { stationA, stationB } = FAULT_LAB_IDS.connections;
  const ids = FAULT_LAB_IDS.nodes;
  const devs = FAULT_LAB_IDS.devices;
  const lib = FAULT_LAB_IDS.library;

  const nodes: NodeInstance[] = [];
  let zIndex = 1;

  const addLabel = (id: string, text: string, x: number, y: number, width = 320): NodeInstance => {
    const node: NodeInstance = {
      id,
      type: "text_single",
      name: text,
      visual: createVisual({
        x,
        y,
        width,
        height: 28,
        zIndex: zIndex++,
        fill: "#0f172a",
        stroke: "#0f172a",
        strokeWidth: 0,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  };

  const addDeviceNode = (
    id: string,
    type: string,
    name: string,
    bounds: { x: number; y: number; width: number; height: number },
    style?: { fill?: string; stroke?: string; strokeWidth?: number },
  ): NodeInstance => {
    const node: NodeInstance = {
      id,
      type,
      name,
      visual: createVisual({
        ...bounds,
        zIndex: zIndex++,
        fill: style?.fill ?? "#ffffff",
        stroke: style?.stroke ?? "#334155",
        strokeWidth: style?.strokeWidth ?? 2,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  };

  // Zone 1: Same-name device isolation (Station A P-01 vs Station B P-01)
  addLabel("label-zone-c", "1. 同名设备隔离（A/B 站 P-01 · 阈值 80°C）", 40, 24, 380);
  const stationAP01 = addDeviceNode(
    ids.stationAP01,
    "rect",
    "A 站 P-01 温度",
    { x: 40, y: 72, width: 160, height: 84 },
    { fill: "#f8fafc", stroke: "#475569" },
  );
  stationAP01.businessData.dataBindings = [
    createDataBinding({
      id: "bind-a-temp",
      propertyId: "temperature",
      propertyName: "A站温度",
      x: 12,
      y: 96,
      unit: "°C",
      precision: 1,
    }),
  ];
  stationAP01.motion = { styles: makeTempStyles() };

  const stationBP01 = addDeviceNode(
    ids.stationBP01,
    "rect",
    "B 站 P-01 温度",
    { x: 240, y: 72, width: 160, height: 84 },
    { fill: "#f8fafc", stroke: "#475569" },
  );
  stationBP01.businessData.dataBindings = [
    createDataBinding({
      id: "bind-b-temp",
      propertyId: "temperature",
      propertyName: "B站温度",
      x: 12,
      y: 96,
      unit: "°C",
      precision: 1,
    }),
  ];
  stationBP01.motion = { styles: makeTempStyles() };

  // Zone 2: Rule conflict & priority diagnostics
  addLabel("label-zone-d", "2. 规则冲突与优先级（运行50 < 过温80 < 故障100 + 描边）", 460, 24, 440);
  const conflictUnit = addDeviceNode(
    ids.conflictUnit,
    "rect",
    "规则冲突机组",
    { x: 460, y: 72, width: 200, height: 96 },
    { fill: "#f8fafc", stroke: "#475569", strokeWidth: 2 },
  );
  conflictUnit.businessData.dataBindings = [
    createDataBinding({
      id: "bind-conflict-fault",
      propertyId: "fault",
      propertyName: "故障状态",
      x: 12,
      y: 108,
      unit: "",
      precision: 0,
    }),
  ];
  conflictUnit.motion = { styles: makeConflictStyles() };

  // Zone 3: Valve mid-transition retargeting + 0-6s fixed-clock pump
  addLabel("label-zone-e", "3. 阀位中途改值（20→80→40%）与 0–6s 固定时钟水泵", 40, 240, 480);
  const valve = addDeviceNode(ids.valve, "valve", "高频调节阀 V-01", {
    x: 60,
    y: 300,
    width: 96,
    height: 96,
  });
  valve.businessData.dataBindings = [
    createDataBinding({
      id: "bind-valve-opening",
      propertyId: "opening",
      propertyName: "阀位开度",
      x: 0,
      y: 108,
      unit: "%",
      precision: 0,
    }),
  ];
  valve.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 0,
      pivotX: 50,
      pivotY: 25,
      target: { kind: "valve", mode: "percent", partId: "handle", version: "1" },
      parameter: {
        source: "linear",
        target: "angle",
        propertyId: "opening",
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 90,
        followMs: 200,
      },
    },
  };

  const rotorPump = addDeviceNode(ids.rotorPump, "pump", "固定时钟水泵 P-02", {
    x: 260,
    y: 296,
    width: 112,
    height: 112,
  });
  rotorPump.businessData.dataBindings = [
    createDataBinding({
      id: "bind-rotor-speed",
      propertyId: "speed",
      propertyName: "实测转速",
      x: 0,
      y: 124,
      unit: "rpm",
      precision: 0,
    }),
  ];
  rotorPump.motion = {
    rotation: makeStandardPumpRotation(30),
  };

  // Zone 4: Shared template vs independent preset & batch preflight targets
  addLabel("label-zone-h", "4. 共享模板 / 独立预设对比与批量预检", 460, 240, 420);
  const templatePump1 = addDeviceNode(ids.templatePump1, "pump", "模板泵 #1", {
    x: 460,
    y: 296,
    width: 96,
    height: 96,
  });
  templatePump1.motionTemplate = {
    id: lib.sharedTemplateId,
    version: lib.sharedTemplateVersion,
  };
  templatePump1.motion = { rotation: makeStandardPumpRotation(30) };

  const templatePump2 = addDeviceNode(ids.templatePump2, "pump", "模板泵 #2", {
    x: 590,
    y: 296,
    width: 96,
    height: 96,
  });
  templatePump2.motionTemplate = {
    id: lib.sharedTemplateId,
    version: lib.sharedTemplateVersion,
  };
  templatePump2.motion = { rotation: makeStandardPumpRotation(30) };

  const presetPump3 = addDeviceNode(ids.presetPump3, "pump", "独立预设泵 #3", {
    x: 720,
    y: 296,
    width: 96,
    height: 96,
  });
  presetPump3.motion = { rotation: makeStandardPumpRotation(30) };

  addDeviceNode(ids.missingFieldPump, "pump", "缺字段待检泵 #4", {
    x: 860,
    y: 296,
    width: 96,
    height: 96,
  });

  addDeviceNode(
    ids.missingPartPanel,
    "rect",
    "缺叶轮待检面板 #5",
    { x: 990, y: 304, width: 120, height: 80 },
    { fill: "#f1f5f9", stroke: "#64748b" },
  );

  // Zone 5: Intentionally broken binding for publish-check localization
  addLabel("label-zone-p", "5. 交付检查故意失效绑定（定位与修复）", 40, 500, 380);
  const brokenNode = addDeviceNode(
    ids.brokenBindingNode,
    "rect",
    "故意失效绑定检查项",
    { x: 40, y: 548, width: 220, height: 84 },
    { fill: "#fef2f2", stroke: "#ef4444" },
  );
  brokenNode.motion = {
    styles: [
      {
        id: "broken-sensor",
        name: "失效字段传感",
        enabled: true,
        priority: 70,
        propertyId: FAULT_LAB_IDS.brokenField,
        device: { connectionId: stationA, deviceId: devs.conflictUnit },
        min: 10,
        max: 100,
        fill: "#ef4444",
      },
    ],
  };

  const templateMotion = { rotation: makeStandardPumpRotation(30) };

  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    dataSources: {
      connections,
      bindings: {
        [ids.stationAP01]: {
          nodeId: ids.stationAP01,
          connectionId: stationA,
          deviceId: devs.sameNamePump,
        },
        [ids.stationBP01]: {
          nodeId: ids.stationBP01,
          connectionId: stationB,
          deviceId: devs.sameNamePump,
        },
        [ids.conflictUnit]: {
          nodeId: ids.conflictUnit,
          connectionId: stationA,
          deviceId: devs.conflictUnit,
        },
        [ids.valve]: {
          nodeId: ids.valve,
          connectionId: stationA,
          deviceId: devs.valve,
        },
        [ids.rotorPump]: {
          nodeId: ids.rotorPump,
          connectionId: stationA,
          deviceId: devs.rotorPump,
        },
        [ids.templatePump1]: {
          nodeId: ids.templatePump1,
          connectionId: stationA,
          deviceId: devs.templatePump1,
        },
        [ids.templatePump2]: {
          nodeId: ids.templatePump2,
          connectionId: stationA,
          deviceId: devs.templatePump2,
        },
        [ids.presetPump3]: {
          nodeId: ids.presetPump3,
          connectionId: stationA,
          deviceId: devs.presetPump3,
        },
        [ids.missingFieldPump]: {
          nodeId: ids.missingFieldPump,
          connectionId: stationA,
          deviceId: devs.missingFieldPump,
        },
        [ids.missingPartPanel]: {
          nodeId: ids.missingPartPanel,
          connectionId: stationA,
          deviceId: devs.missingPartPanel,
        },
      },
    },
    canvas: {
      sizeMode: CanvasSizeMode.FIXED,
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#f8fafc",
      grid: {
        enabled: true,
        size: 20,
        color: "#e2e8f0",
        opacity: 0.7,
        strokeWidth: 1,
      },
      snapping: {
        enabled: true,
      },
      motion: {
        purpose: "monitoring",
        scenarios: [createFaultLabScenario()],
        library: [
          {
            id: lib.sharedTemplateId,
            version: lib.sharedTemplateVersion,
            name: "标准水泵运行模板",
            kind: "template",
            type: "pump",
            device: { connectionId: stationA, deviceId: devs.templatePump1 },
            motion: structuredClone(templateMotion),
          },
          {
            id: lib.independentPresetId,
            version: lib.independentPresetVersion,
            name: "独立水泵预设",
            kind: "preset",
            type: "pump",
            device: { connectionId: stationA, deviceId: devs.presetPump3 },
            motion: structuredClone(templateMotion),
          },
        ],
      },
    },
    nodes,
  };
}

function makeDeviceRecord(
  deviceId: string,
  fields: Array<{
    key: string;
    desc: string;
    value: number | boolean | string | null;
    valueType: "number" | "boolean" | "string";
    unit?: string;
  }>,
): DataDeviceRealtimeItem {
  return {
    deviceId,
    runningStatus: 42,
    runningStatusEnum: [
      { value: 42, desc: "运行" },
      { value: 17, desc: "离线" },
    ],
    data: fields.map((field) => ({
      key: field.key,
      desc: field.desc,
      value: field.value,
      valueType: field.valueType,
      unit: field.unit,
    })),
  };
}

export function createFaultLabDeviceLookup(): (
  connectionId: string,
  deviceId: string,
) => DataDeviceRealtimeItem | null {
  const { stationA, stationB } = FAULT_LAB_IDS.connections;
  const devs = FAULT_LAB_IDS.devices;
  const records = new Map<string, DataDeviceRealtimeItem>([
    [
      `${stationA}/${devs.sameNamePump}`,
      makeDeviceRecord(devs.sameNamePump, [
        { key: "temperature", desc: "温度", value: 35, valueType: "number", unit: "°C" },
      ]),
    ],
    [
      `${stationB}/${devs.sameNamePump}`,
      makeDeviceRecord(devs.sameNamePump, [
        { key: "temperature", desc: "温度", value: 85, valueType: "number", unit: "°C" },
      ]),
    ],
    [
      `${stationA}/${devs.conflictUnit}`,
      makeDeviceRecord(devs.conflictUnit, [
        { key: "run", desc: "运行", value: true, valueType: "boolean" },
        { key: "overtemp", desc: "过温", value: true, valueType: "boolean" },
        { key: "fault", desc: "故障", value: true, valueType: "boolean" },
        { key: "hover", desc: "悬停", value: true, valueType: "boolean" },
      ]),
    ],
    [
      `${stationA}/${devs.valve}`,
      makeDeviceRecord(devs.valve, [
        { key: "opening", desc: "开度", value: 20, valueType: "number", unit: "%" },
      ]),
    ],
    [
      `${stationA}/${devs.rotorPump}`,
      makeDeviceRecord(devs.rotorPump, [
        { key: "run", desc: "运行状态", value: 42, valueType: "number" },
        { key: "speed", desc: "转速", value: 30, valueType: "number", unit: "rpm" },
      ]),
    ],
    [
      `${stationA}/${devs.templatePump1}`,
      makeDeviceRecord(devs.templatePump1, [
        { key: "run", desc: "运行状态", value: 42, valueType: "number" },
        { key: "speed", desc: "转速", value: 30, valueType: "number", unit: "rpm" },
      ]),
    ],
    [
      `${stationA}/${devs.templatePump2}`,
      makeDeviceRecord(devs.templatePump2, [
        { key: "run", desc: "运行状态", value: 42, valueType: "number" },
        { key: "speed", desc: "转速", value: 30, valueType: "number", unit: "rpm" },
      ]),
    ],
    [
      `${stationA}/${devs.presetPump3}`,
      makeDeviceRecord(devs.presetPump3, [
        { key: "run", desc: "运行状态", value: 42, valueType: "number" },
        { key: "speed", desc: "转速", value: 30, valueType: "number", unit: "rpm" },
      ]),
    ],
    [
      `${stationA}/${devs.missingFieldPump}`,
      makeDeviceRecord(devs.missingFieldPump, [
        { key: "run", desc: "运行状态", value: 42, valueType: "number" },
      ]),
    ],
    [
      `${stationA}/${devs.missingPartPanel}`,
      makeDeviceRecord(devs.missingPartPanel, [
        { key: "run", desc: "运行状态", value: 42, valueType: "number" },
        { key: "speed", desc: "转速", value: 30, valueType: "number", unit: "rpm" },
      ]),
    ],
  ]);

  return (connectionId, deviceId) => records.get(`${connectionId}/${deviceId}`) ?? null;
}

/**
 * Produces the canonical edited simulation scenario used to verify deterministic
 * edit -> export -> reopen parity across Vue and React shells:
 * extends the 0-6000 ms timeline with a 7000 ms recovery frame (run=42, speed=45 rpm).
 */
export function createEditedFaultLabScenario(): SimulationScenario {
  const base = createFaultLabScenario();
  const { stationA, stationB } = FAULT_LAB_IDS.connections;
  const { sameNamePump, conflictUnit, valve, rotorPump } = FAULT_LAB_IDS.devices;
  return {
    name: base.name,
    frames: [
      ...base.frames,
      {
        at: 7000,
        inputs: [
          numInput(stationA, sameNamePump, "temperature", 35),
          numInput(stationB, sameNamePump, "temperature", 82),
          boolInput(stationA, conflictUnit, "run", true),
          boolInput(stationA, conflictUnit, "overtemp", false),
          boolInput(stationA, conflictUnit, "fault", false),
          boolInput(stationA, conflictUnit, "hover", false),
          numInput(stationA, valve, "opening", 50),
          numInput(stationA, rotorPump, "run", 42),
          numInput(stationA, rotorPump, "speed", 45),
        ],
      },
    ],
  };
}

export function createCanonicalEditedFaultLabCommand() {
  return createSaveScenarioCommand(createEditedFaultLabScenario());
}

export function createCanonicalEditedFaultLabDocument(
  baseDocument: EditorDocument = createFaultLabDocument(),
): EditorDocument {
  const editor = createHeadlessEditor({ initialDocument: baseDocument });
  const result = editor.execute(createCanonicalEditedFaultLabCommand());
  if (result.status !== "changed") {
    throw new Error(`Failed to build canonical edited fault-lab document: ${result.status}`);
  }
  return editor.exportDocument();
}

/**
 * Performs a single-shot synchronous diagnostics read via the public `observeMotion` seam
 * without leaving any polling interval running.
 */
export function readSingleShotMotionView(
  stage: Pick<StageHandle, "inspectMotion">,
  nodeId: string,
  en = false,
): InspectorView | undefined {
  let captured: InspectorView | undefined;
  const stop = observeMotion(stage, nodeId, en, (view) => {
    captured = view;
  });
  stop();
  return captured;
}
