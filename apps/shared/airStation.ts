import type {
  BindingValues,
  EditorDocument,
  NodeInstance,
  ScenarioFrame,
  SimulationScenario,
} from "@ek-aiot/2d-editor-core";
import { createDataBinding, createDemoDataConnection, createVisual } from "./sampleDocument";

export const AIR_STATION_SCENARIO_NAME = "空压机站工况";

interface AirStationFrameSpec {
  readonly at: number;
  readonly zh: string;
  readonly en: string;
  readonly compressorRun: boolean;
  readonly compressorLoad: boolean;
  readonly dryerRun: boolean;
  readonly dryerFault: boolean;
  readonly tankPressure: number | null;
}

const AIR_STATION_FRAME_TABLE = {
  runningUnloaded: {
    at: 0,
    zh: "运行未加载",
    en: "Running (unloaded)",
    compressorRun: true,
    compressorLoad: false,
    dryerRun: true,
    dryerFault: false,
    tankPressure: 0.35,
  },
  loaded: {
    at: 1000,
    zh: "加载",
    en: "Loaded",
    compressorRun: true,
    compressorLoad: true,
    dryerRun: true,
    dryerFault: false,
    tankPressure: 0.8,
  },
  unloaded: {
    at: 2000,
    zh: "卸载",
    en: "Unloaded",
    compressorRun: true,
    compressorLoad: false,
    dryerRun: true,
    dryerFault: false,
    tankPressure: 0.6,
  },
  stopped: {
    at: 3000,
    zh: "停机",
    en: "Stopped",
    compressorRun: false,
    compressorLoad: false,
    dryerRun: false,
    dryerFault: false,
    tankPressure: 0.2,
  },
  dryerFault: {
    at: 4000,
    zh: "冷干机故障 · 压力缺值",
    en: "Dryer fault · Missing pressure",
    compressorRun: false,
    compressorLoad: false,
    dryerRun: false,
    dryerFault: true,
    tankPressure: null,
  },
} as const satisfies Record<string, AirStationFrameSpec>;

export type AirStationFrameKey = keyof typeof AIR_STATION_FRAME_TABLE;

function toBindingValues(spec: AirStationFrameSpec): BindingValues {
  return {
    "compressor:run": spec.compressorRun,
    "compressor:load": spec.compressorLoad,
    "dryer:run": spec.dryerRun,
    "dryer:fault": spec.dryerFault,
    "tank:pressure": spec.tankPressure,
  };
}

export const airStationFrames: Record<
  AirStationFrameKey,
  { zh: string; en: string; values: BindingValues }
> = {
  runningUnloaded: {
    zh: AIR_STATION_FRAME_TABLE.runningUnloaded.zh,
    en: AIR_STATION_FRAME_TABLE.runningUnloaded.en,
    values: toBindingValues(AIR_STATION_FRAME_TABLE.runningUnloaded),
  },
  loaded: {
    zh: AIR_STATION_FRAME_TABLE.loaded.zh,
    en: AIR_STATION_FRAME_TABLE.loaded.en,
    values: toBindingValues(AIR_STATION_FRAME_TABLE.loaded),
  },
  unloaded: {
    zh: AIR_STATION_FRAME_TABLE.unloaded.zh,
    en: AIR_STATION_FRAME_TABLE.unloaded.en,
    values: toBindingValues(AIR_STATION_FRAME_TABLE.unloaded),
  },
  stopped: {
    zh: AIR_STATION_FRAME_TABLE.stopped.zh,
    en: AIR_STATION_FRAME_TABLE.stopped.en,
    values: toBindingValues(AIR_STATION_FRAME_TABLE.stopped),
  },
  dryerFault: {
    zh: AIR_STATION_FRAME_TABLE.dryerFault.zh,
    en: AIR_STATION_FRAME_TABLE.dryerFault.en,
    values: toBindingValues(AIR_STATION_FRAME_TABLE.dryerFault),
  },
};

export function createAirStationScenario(
  connectionId = createDemoDataConnection().id,
): SimulationScenario {
  const frames: ScenarioFrame[] = Object.values(AIR_STATION_FRAME_TABLE).map((spec) => ({
    at: spec.at,
    inputs: [
      {
        connectionId,
        deviceId: "compressor",
        propertyId: "run",
        kind: "boolean",
        value: spec.compressorRun,
      },
      {
        connectionId,
        deviceId: "compressor",
        propertyId: "load",
        kind: "boolean",
        value: spec.compressorLoad,
      },
      {
        connectionId,
        deviceId: "dryer",
        propertyId: "run",
        kind: "boolean",
        value: spec.dryerRun,
      },
      {
        connectionId,
        deviceId: "dryer",
        propertyId: "fault",
        kind: "boolean",
        value: spec.dryerFault,
      },
      spec.tankPressure === null
        ? {
            connectionId,
            deviceId: "tank",
            propertyId: "pressure",
            kind: "empty",
            value: null,
          }
        : {
            connectionId,
            deviceId: "tank",
            propertyId: "pressure",
            kind: "number",
            value: spec.tankPressure,
          },
    ],
  }));
  return { name: AIR_STATION_SCENARIO_NAME, frames };
}

export function formatAirStationSummary(values: BindingValues, en: boolean): string {
  const run = values["compressor:run"];
  const load = values["compressor:load"];
  const fault = values["dryer:fault"];
  const pressure = values["tank:pressure"];

  const runText =
    run === true
      ? en
        ? "Running"
        : "运行"
      : run === false
        ? en
          ? "Stopped"
          : "停机"
        : en
          ? "Unknown"
          : "未知";
  const loadText =
    load === true
      ? en
        ? "Loaded"
        : "加载"
      : load === false
        ? en
          ? "Unloaded"
          : "卸载"
        : en
          ? "Load unknown"
          : "负载未知";
  const pressureText =
    typeof pressure === "number" && Number.isFinite(pressure)
      ? `${pressure.toFixed(2)} MPa`
      : "— MPa";
  const faultText = fault === true ? (en ? "⚠ Dryer fault" : "⚠ 冷干机故障") : "";
  return [runText, loadText, pressureText, faultText].filter(Boolean).join(" · ");
}

export function createAirStationDocument(): EditorDocument {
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
        strokeWidth: 6,
        ...overrides,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  }

  add("pipe-compressor-dryer", "pipe_path", "空压机 → 冷干机", {
    x: 230,
    y: 186,
    width: 150,
    height: 8,
  }).geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 4 },
      { x: 150, y: 4 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: true,
    flowEnabled: false,
  };

  add("pipe-dryer-tank", "pipe_path", "冷干机 → 储气罐", {
    x: 540,
    y: 186,
    width: 150,
    height: 8,
  }).geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 4 },
      { x: 150, y: 4 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: true,
    flowEnabled: false,
  };

  const compressor = add("compressor", "air_compressor", "空压机", {
    x: 70,
    y: 110,
    width: 160,
    height: 160,
  });
  compressor.motion = {
    mechanical: {
      kind: "compressor",
      enabled: true,
      propertyId: "run",
      loadPropertyId: "load",
    },
  };

  const dryer = add("dryer", "air_dryer", "冷干机", {
    x: 380,
    y: 110,
    width: 160,
    height: 160,
  });
  dryer.motion = {
    mechanical: {
      kind: "dryer",
      enabled: true,
      propertyId: "run",
      faultPropertyId: "fault",
    },
  };

  const tank = add("tank", "air_receiver_tank", "储气罐", {
    x: 690,
    y: 90,
    width: 160,
    height: 180,
  });
  tank.motion = {
    rangeFill: {
      kind: "pressure",
      enabled: true,
      propertyId: "pressure",
      min: 0,
      max: 1,
      unit: "MPa",
      amplitude: 0,
      speed: 0,
    },
  };
  tank.businessData.dataBindings = [
    createDataBinding({
      id: "tank-pressure",
      propertyId: "pressure",
      propertyName: "储气罐压力",
      x: 0,
      y: -26,
      unit: "MPa",
      precision: 2,
    }),
  ];

  add(
    "title",
    "text_multi",
    "空压机站 / Air Compressor Station",
    {
      x: 70,
      y: 18,
      width: 380,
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
        scenarios: [createAirStationScenario(connectionId)],
      },
    },
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: { [connectionId]: connection },
      bindings: Object.fromEntries(
        [compressor, dryer, tank].map(({ id }) => [id, { nodeId: id, connectionId, deviceId: id }]),
      ),
    },
  };
}
