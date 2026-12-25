import type {
  BindingValues,
  EditorDocument,
  HostAlarms,
  NodeInstance,
  ScenarioFrame,
  SimulationScenario,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";
import { createDataBinding, createDemoDataConnection, createVisual } from "./sampleDocument";

export const POWER_MONITOR_SCENARIO_NAME = "配电监控工况";

interface PowerMonitorFrameSpec {
  readonly at: number;
  readonly zh: string;
  readonly en: string;
  readonly cabinetPower: boolean | null;
  readonly meterPower: number | null;
  readonly hostAlarms: HostAlarms;
}

const POWER_MONITOR_FRAME_TABLE = {
  forward: {
    at: 0,
    zh: "通电 · 正向供电",
    en: "Energized · Forward supply",
    cabinetPower: true,
    meterPower: 60,
    hostAlarms: {},
  },
  reverse: {
    at: 1000,
    zh: "通电 · 反向馈电",
    en: "Energized · Reverse export",
    cabinetPower: true,
    meterPower: -45,
    hostAlarms: {},
  },
  alarmUnack: {
    at: 2000,
    zh: "宿主异常 · 未确认",
    en: "Host alarm · Unacknowledged",
    cabinetPower: true,
    meterPower: -45,
    hostAlarms: { cabinet: { active: true, acknowledged: false } },
  },
  alarmAckActive: {
    at: 3000,
    zh: "宿主异常 · 已确认仍激活",
    en: "Host alarm · Acknowledged, active",
    cabinetPower: true,
    meterPower: 0,
    hostAlarms: { cabinet: { active: true, acknowledged: true } },
  },
  breakerOff: {
    at: 4000,
    zh: "断电 · 开关分闸",
    en: "De-energized · Breaker open",
    cabinetPower: false,
    meterPower: 0,
    hostAlarms: {},
  },
  disconnected: {
    at: 5000,
    zh: "断数 · 信号缺失",
    en: "Disconnected · Missing readings",
    cabinetPower: null,
    meterPower: null,
    hostAlarms: { cabinet: { active: true, acknowledged: true } },
  },
} as const satisfies Record<string, PowerMonitorFrameSpec>;

export type PowerMonitorFrameKey = keyof typeof POWER_MONITOR_FRAME_TABLE;

function toBindingValues(spec: PowerMonitorFrameSpec): BindingValues {
  return {
    "cabinet:power": spec.cabinetPower,
    "meter:power": spec.meterPower,
  };
}

function buildPowerMonitorFrames(): Record<
  PowerMonitorFrameKey,
  { zh: string; en: string; values: BindingValues; hostAlarms: HostAlarms }
> {
  const entries = (Object.keys(POWER_MONITOR_FRAME_TABLE) as PowerMonitorFrameKey[]).map((key) => {
    const spec = POWER_MONITOR_FRAME_TABLE[key];
    return [
      key,
      {
        zh: spec.zh,
        en: spec.en,
        values: toBindingValues(spec),
        hostAlarms: spec.hostAlarms,
      },
    ] as const;
  });
  return Object.fromEntries(entries) as Record<
    PowerMonitorFrameKey,
    { zh: string; en: string; values: BindingValues; hostAlarms: HostAlarms }
  >;
}

export const powerMonitorFrames = buildPowerMonitorFrames();

export function createPowerMonitorScenario(
  connectionId = createDemoDataConnection().id,
): SimulationScenario {
  const frames: ScenarioFrame[] = Object.values(POWER_MONITOR_FRAME_TABLE).map((spec) => ({
    at: spec.at,
    inputs: [
      spec.cabinetPower === null
        ? {
            connectionId,
            deviceId: "cabinet",
            propertyId: "power",
            kind: "empty",
            value: null,
          }
        : {
            connectionId,
            deviceId: "cabinet",
            propertyId: "power",
            kind: "boolean",
            value: spec.cabinetPower,
          },
      spec.meterPower === null
        ? {
            connectionId,
            deviceId: "meter",
            propertyId: "power",
            kind: "empty",
            value: null,
          }
        : {
            connectionId,
            deviceId: "meter",
            propertyId: "power",
            kind: "number",
            value: spec.meterPower,
          },
    ],
  }));
  return { name: POWER_MONITOR_SCENARIO_NAME, frames };
}

export function formatPowerMonitorSummary(
  values: BindingValues,
  locale: DemoLocale,
  hostAlarms?: HostAlarms,
): string {
  const en = locale === "en-US";
  const breakerEnergized = values["cabinet:power"];
  const meterPowerKw = values["meter:power"];

  const breakerText =
    breakerEnergized === true
      ? en
        ? "Energized"
        : "通电"
      : breakerEnergized === false
        ? en
          ? "De-energized"
          : "断电"
        : en
          ? "Breaker unknown"
          : "通断未知";

  const powerText =
    typeof meterPowerKw === "number" && Number.isFinite(meterPowerKw)
      ? `${
          meterPowerKw > 0
            ? en
              ? "Forward"
              : "正向"
            : meterPowerKw < 0
              ? en
                ? "Reverse"
                : "反向"
              : en
                ? "Stopped"
                : "停止"
        } ${meterPowerKw} kW`
      : "-- kW";

  const cabinetAlarm =
    hostAlarms && Object.prototype.hasOwnProperty.call(hostAlarms, "cabinet")
      ? hostAlarms.cabinet
      : undefined;
  const alarmText = cabinetAlarm?.active
    ? cabinetAlarm.acknowledged
      ? en
        ? "Alarm (ack, active)"
        : "告警(已确认仍激活)"
      : en
        ? "Alarm (unack)"
        : "告警(未确认)"
    : "";

  return [breakerText, powerText, alarmText].filter(Boolean).join(" · ");
}

export function createPowerMonitorDocument(): EditorDocument {
  const connection = createDemoDataConnection();
  const connectionId = connection.id;
  const nodes: NodeInstance[] = [];

  function add(
    id: string,
    type: string,
    name: string,
    bounds: Pick<NodeInstance["visual"], "x" | "y" | "width" | "height">,
    overrides: Partial<NodeInstance["visual"]> = {},
  ): NodeInstance {
    const node: NodeInstance = {
      id,
      type,
      name,
      visual: createVisual({
        ...bounds,
        zIndex: nodes.length,
        fill: "#0f172a",
        stroke: "#0f172a",
        strokeWidth: 4,
        ...overrides,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  }

  add(
    "bus",
    "pipe_path",
    "能量传输母线",
    {
      x: 250,
      y: 186,
      width: 380,
      height: 8,
    },
    {
      fill: "#1e293b",
      stroke: "#1e293b",
      strokeWidth: 8,
    },
  ).geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 4 },
      { x: 380, y: 4 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 100,
    flowSpeedBinding: { connectionId, deviceId: "meter", propertyId: "power" },
    signedFlow: { fullScale: 100, start: 0, stop: 0 },
    flowStyle: { kind: "glow", color: "#f59e0b", width: 6, spacing: 36 },
  };

  const cabinet = add("cabinet", "power_cabinet", "主动力柜", {
    x: 70,
    y: 110,
    width: 160,
    height: 170,
  });
  cabinet.motion = {
    styles: [
      {
        id: "on",
        name: "通电 / On",
        propertyId: "power",
        equals: true,
        enabled: true,
        priority: 50,
        lamp: "#16a34a",
        signalIcon: "●",
        signalText: "通电 / On",
      },
      {
        id: "off",
        name: "断电 / Off",
        propertyId: "power",
        equals: false,
        enabled: true,
        priority: 50,
        lamp: "#64748b",
        signalIcon: "○",
        signalText: "断电 / Off",
      },
    ],
  };

  const meter = add("meter", "electricity_meter", "双向电表", {
    x: 650,
    y: 115,
    width: 120,
    height: 154,
  });
  meter.motion = {
    rangeFill: {
      kind: "meter",
      enabled: true,
      propertyId: "power",
      min: -100,
      max: 100,
      unit: "kW",
      pivotX: 50,
      pivotY: 50,
      startAngle: 135,
      endAngle: 405,
      precision: 1,
      durationMs: 200,
      pointId: "meter-power",
      bold: true,
      rollMs: 0,
    },
  };
  meter.businessData.dataBindings = [
    createDataBinding({
      id: "meter-power",
      propertyId: "power",
      propertyName: "功率 / Power",
      x: 0,
      y: -26,
      unit: "kW",
      precision: 1,
    }),
  ];

  add(
    "title",
    "text_multi",
    "配电监控系统 / Power Distribution Monitor",
    {
      x: 60,
      y: 18,
      width: 460,
      height: 32,
    },
    {
      fill: "#0f172a",
      stroke: "#0f172a",
      strokeWidth: 0,
    },
  );

  return {
    schemaVersion: 6,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 920, height: 380 },
      backgroundColor: "#f8fafc",
      grid: { enabled: false, size: 24, color: "#cbd5e1", opacity: 1, strokeWidth: 1 },
      motion: {
        purpose: "monitoring",
        scenarios: [createPowerMonitorScenario(connectionId)],
      },
    },
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: { [connectionId]: connection },
      bindings: Object.fromEntries(
        [cabinet, meter].map(({ id }) => [id, { nodeId: id, connectionId, deviceId: id }]),
      ),
    },
  };
}
