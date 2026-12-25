import type {
  BindingValues,
  EditorDocument,
  NodeInstance,
  ScenarioFrame,
  SimulationScenario,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";
import { createDataBinding, createDemoDataConnection, createVisual } from "./sampleDocument";

export const WATER_SYSTEM_SCENARIO_NAME = "水处理系统工况";

interface WaterSystemFrameSpec {
  readonly at: number;
  readonly zh: string;
  readonly en: string;
  readonly tankLevel: number | null;
  readonly valveOpening: number;
  readonly meterFlow: number;
}

const WATER_SYSTEM_FRAME_TABLE = {
  normal: {
    at: 0,
    zh: "正常供水",
    en: "Normal supply",
    tankLevel: 50,
    valveOpening: 20,
    meterFlow: 50,
  },
  valveOpening: {
    at: 1000,
    zh: "阀位快开 (80%)",
    en: "Valve opening (80%)",
    tankLevel: 80,
    valveOpening: 80,
    meterFlow: 80,
  },
  valveRetarget: {
    at: 1100,
    zh: "阀位途中改值 (40%)",
    en: "Valve retarget (40%)",
    tankLevel: 80,
    valveOpening: 40,
    meterFlow: 40,
  },
  overrangeReverse: {
    at: 2000,
    zh: "液位越界 · 逆向回流",
    en: "Level overrange · Reverse flow",
    tankLevel: 120,
    valveOpening: 40,
    meterFlow: -25,
  },
  missingLevel: {
    at: 3000,
    zh: "液位缺值 · 管道停流",
    en: "Missing level · Zero flow",
    tankLevel: null,
    valveOpening: 0,
    meterFlow: 0,
  },
} as const satisfies Record<string, WaterSystemFrameSpec>;

export type WaterSystemFrameKey = keyof typeof WATER_SYSTEM_FRAME_TABLE;

function toBindingValues(spec: WaterSystemFrameSpec): BindingValues {
  return {
    "tank:level": spec.tankLevel,
    "valve:opening": spec.valveOpening,
    "meter:flow": spec.meterFlow,
  };
}

function buildWaterSystemFrames(): Record<
  WaterSystemFrameKey,
  { zh: string; en: string; values: BindingValues }
> {
  const entries = (Object.keys(WATER_SYSTEM_FRAME_TABLE) as WaterSystemFrameKey[]).map((key) => {
    const spec = WATER_SYSTEM_FRAME_TABLE[key];
    return [key, { zh: spec.zh, en: spec.en, values: toBindingValues(spec) }] as const;
  });
  return Object.fromEntries(entries) as Record<
    WaterSystemFrameKey,
    { zh: string; en: string; values: BindingValues }
  >;
}

export const waterSystemFrames = buildWaterSystemFrames();

export function createWaterSystemScenario(
  connectionId = createDemoDataConnection().id,
): SimulationScenario {
  const frames: ScenarioFrame[] = Object.values(WATER_SYSTEM_FRAME_TABLE).map((spec) => ({
    at: spec.at,
    inputs: [
      spec.tankLevel === null
        ? {
            connectionId,
            deviceId: "tank",
            propertyId: "level",
            kind: "empty",
            value: null,
          }
        : {
            connectionId,
            deviceId: "tank",
            propertyId: "level",
            kind: "number",
            value: spec.tankLevel,
          },
      {
        connectionId,
        deviceId: "valve",
        propertyId: "opening",
        kind: "number",
        value: spec.valveOpening,
      },
      {
        connectionId,
        deviceId: "meter",
        propertyId: "flow",
        kind: "number",
        value: spec.meterFlow,
      },
    ],
  }));
  return { name: WATER_SYSTEM_SCENARIO_NAME, frames };
}

export function formatWaterSystemSummary(values: BindingValues, locale: DemoLocale): string {
  const en = locale === "en-US";
  const level = values["tank:level"];
  const opening = values["valve:opening"];
  const flow = values["meter:flow"];

  const levelText =
    typeof level === "number" && Number.isFinite(level)
      ? `${level}%${level < 0 || level > 100 ? (en ? " (overrange)" : " (越界)") : ""}`
      : "-- %";
  const valveText =
    typeof opening === "number" && Number.isFinite(opening)
      ? `${en ? "Valve" : "阀位"} ${opening}%`
      : `${en ? "Valve" : "阀位"} -- %`;
  const flowText =
    typeof flow === "number" && Number.isFinite(flow)
      ? `${
          flow > 0
            ? en
              ? "Forward"
              : "正向"
            : flow < 0
              ? en
                ? "Reverse"
                : "反向"
              : en
                ? "Stopped"
                : "停止"
        } ${flow} m³/h`
      : "-- m³/h";

  return [`${en ? "Level" : "液位"} ${levelText}`, valveText, flowText].join(" · ");
}

export function createWaterSystemDocument(): EditorDocument {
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
        fill: "#0284c7",
        stroke: "#0284c7",
        strokeWidth: 4,
        ...overrides,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  }

  add(
    "pipe",
    "pipe_path",
    "双向主管道",
    {
      x: 330,
      y: 186,
      width: 360,
      height: 8,
    },
    {
      fill: "#0e7490",
      stroke: "#0e7490",
      strokeWidth: 8,
    },
  ).geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 4 },
      { x: 360, y: 4 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 120,
    flowSpeedBinding: { connectionId, deviceId: "meter", propertyId: "flow" },
    signedFlow: { fullScale: 100, start: 2, stop: 1 },
    flowStyle: { kind: "arrows", color: "#38bdf8", width: 5, spacing: 32 },
  };

  const tank = add(
    "tank",
    "rect",
    "清水池",
    {
      x: 60,
      y: 90,
      width: 160,
      height: 200,
    },
    {
      fill: "#e0f2fe",
      stroke: "#0369a1",
      strokeWidth: 4,
    },
  );
  tank.motion = {
    rangeFill: {
      kind: "level",
      enabled: true,
      propertyId: "level",
      min: 0,
      max: 100,
      unit: "%",
      amplitude: 3,
      speed: 1,
    },
  };
  tank.businessData.dataBindings = [
    createDataBinding({
      id: "tank-level",
      propertyId: "level",
      propertyName: "液位 / Level",
      x: 0,
      y: -26,
      unit: "%",
      precision: 0,
    }),
  ];

  const valve = add("valve", "valve", "调节阀", {
    x: 230,
    y: 136,
    width: 100,
    height: 100,
  });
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
  valve.businessData.dataBindings = [
    createDataBinding({
      id: "valve-opening",
      propertyId: "opening",
      propertyName: "开度 / Opening",
      x: 0,
      y: -26,
      unit: "%",
      precision: 0,
    }),
  ];

  const meter = add("meter", "flow_meter", "双向流量计", {
    x: 690,
    y: 110,
    width: 160,
    height: 160,
  });
  meter.businessData.dataBindings = [
    createDataBinding({
      id: "meter-flow",
      propertyId: "flow",
      propertyName: "流量 / Flow",
      x: 0,
      y: -26,
      unit: "m³/h",
      precision: 0,
    }),
  ];

  add(
    "title",
    "text_multi",
    "水处理系统 / Water Treatment System",
    {
      x: 60,
      y: 18,
      width: 420,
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
        scenarios: [createWaterSystemScenario(connectionId)],
      },
    },
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: { [connectionId]: connection },
      bindings: Object.fromEntries(
        [tank, valve, meter].map(({ id }) => [id, { nodeId: id, connectionId, deviceId: id }]),
      ),
    },
  };
}
