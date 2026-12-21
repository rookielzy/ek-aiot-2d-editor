import type {
  BindingValues,
  EditorDocument,
  NodeInstance,
  RotationRule,
} from "@ek-aiot/2d-editor-core";
import { createDataBinding, createDemoDataConnection, createVisual } from "./sampleDocument";

function frame(
  zh: string,
  en: string,
  {
    run,
    flow,
    opening,
    load,
  }: { run: boolean | null; flow: number | null; opening: number | null; load: number | null },
) {
  const values: BindingValues = {
    "pump:run": run,
    "tower:run": run,
    "chiller:run": run === null ? "OFFLINE" : run ? "ON" : "OFF",
    "chiller:load": load,
    "meter:flow": flow,
    "valve:opening": opening,
  };
  return { zh, en, values };
}
export const stationFrames = {
  stopped: frame("停机", "Stopped", { run: false, flow: 0, opening: 0, load: 0 }),
  running: frame("运行", "Running", { run: true, flow: 50, opening: 50, load: 65 }),
  reverse: frame("逆流", "Reverse", { run: true, flow: -25, opening: 50, load: 65 }),
  open: frame("开度 80%", "Opening 80%", { run: true, flow: 50, opening: 80, load: 65 }),
  offline: frame("通信中断", "Disconnected", { run: null, flow: null, opening: null, load: null }),
};

function rotor(partId: string, pivotX: number, pivotY: number): RotationRule {
  return {
    enabled: true,
    direction: "clockwise",
    rpm: 30,
    pivotX,
    pivotY,
    target: { kind: "impeller", partId, version: "1" },
    feedback: { propertyId: "run", running: true },
  };
}

export function createStationDocument(): EditorDocument {
  const connection = createDemoDataConnection();
  const connectionId = connection.id;
  const nodes: NodeInstance[] = [];
  function add(
    id: string,
    type: string,
    name: string,
    bounds: Pick<NodeInstance["visual"], "x" | "y" | "width" | "height">,
  ): NodeInstance {
    const node: NodeInstance = {
      id,
      type,
      name,
      visual: createVisual({
        ...bounds,
        zIndex: nodes.length,
        fill: "#0e7490",
        stroke: "#0e7490",
        strokeWidth: 8,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  }
  const flow = {
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 120,
    flowSpeedBinding: { connectionId, deviceId: "meter", propertyId: "flow" },
    signedFlow: { fullScale: 100, start: 0, stop: 0 },
    flowStyle: { kind: "arrows", color: "#a5f3fc", width: 5, spacing: 32 },
  } as const;
  add("route", "connection_route", "主机 → 循环泵", {
    x: 200,
    y: 208,
    width: 180,
    height: 8,
  }).geometryData = {
    kind: "connection_route",
    connectionId: "supply",
    mode: "orthogonal",
    waypoints: [],
    points: [0, 16, 164, 180].map((x) => ({ x, y: 4 })),
    clearance: 8,
    leadLength: 16,
    ...structuredClone(flow),
  };
  add("pipe", "pipe_path", "循环泵 → 调节阀 → 冷却塔", {
    x: 421.6,
    y: 70,
    width: 398.4,
    height: 41.2,
  }).geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 41.2 },
      { x: 0, y: 0 },
      { x: 398.4, y: 0 },
      { x: 398.4, y: 41.2 },
    ],
    cornerRadius: 12,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
    ...flow,
  };
  const chiller = add("chiller", "chiller", "冷水机组", { x: 40, y: 140, width: 160, height: 160 });
  chiller.connectionPorts = [
    {
      id: "chilled-water-outlet",
      name: "供水",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 1, y: 0.45 },
      outward: { x: 1, y: 0 },
    },
  ];
  chiller.motion = {
    styles: ["ON", "OFF", "OFFLINE"].map((equals, i) => ({
      id: "state-" + i,
      enabled: true,
      priority: 1,
      name: ["运行", "停机", "通信中断"][i]!,
      propertyId: "run",
      equals,
      lamp: ["#16a34a", "#64748b", "#ea580c"][i]!,
      panelVisible: equals === "ON",
      signalText: equals,
    })),
  };
  chiller.motion.styles!.push({
    id: "load",
    name: "Load",
    enabled: true,
    priority: 2,
    propertyId: "load",
    min: 0,
    max: 100,
    loadPercent: true,
  });
  const pump = add("pump", "pump", "循环泵", { x: 380, y: 111.2, width: 160, height: 160 });
  pump.connectionPorts = [
    {
      id: "suction",
      name: "入口",
      role: "inlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0, y: 0.63 },
      outward: { x: -1, y: 0 },
    },
  ];
  pump.motion = { rotation: rotor("impeller", 18.75, 63.75) };
  const tower = add("tower", "cooling_tower", "冷却塔", {
    x: 740,
    y: 111.2,
    width: 160,
    height: 160,
  });
  tower.motion = { rotation: rotor("fan", 44.375, 25) };
  const valve = add("valve", "valve", "调节阀", { x: 654, y: 30, width: 80, height: 80 });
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
  const meter = add("meter", "text_multi", "流量 / Flow", {
    x: 225,
    y: 255,
    width: 140,
    height: 48,
  });
  meter.businessData.dataBindings = [
    createDataBinding({
      id: "flow",
      propertyId: "flow",
      propertyName: "Flow",
      x: 0,
      y: 32,
      unit: "m³/h",
      precision: 0,
    }),
  ];
  return {
    schemaVersion: 6,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 920, height: 380 },
      backgroundColor: "#f8fafc",
      grid: { enabled: false, size: 24, color: "#cbd5e1", opacity: 1, strokeWidth: 1 },
    },
    nodes,
    topologicalConnections: [
      {
        id: "supply",
        source: { nodeId: "chiller", portId: "chilled-water-outlet" },
        target: { nodeId: "pump", portId: "suction" },
        routeNodeId: "route",
      },
    ],
    dataSources: {
      connections: { [connectionId]: connection },
      bindings: Object.fromEntries(
        [chiller, pump, tower, valve, meter].map(({ id }) => [
          id,
          { nodeId: id, connectionId, deviceId: id },
        ]),
      ),
    },
  };
}
