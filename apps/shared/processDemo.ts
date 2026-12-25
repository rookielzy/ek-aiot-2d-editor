import type {
  BindingValues,
  CanvasPurpose,
  EditorDocument,
  NodeInstance,
  ScenarioFrame,
  SequenceStep,
  SimulationScenario,
  TopologicalConnection,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";
import { createDataBinding, createDemoDataConnection, createVisual } from "./sampleDocument";

export const PROCESS_DEMO_SCENARIO_NAME = "工艺编排工况";
export const PROCESS_DEMO_CONDITION_SIGNAL = "pressureReady";

export type ProcessOrchestrationVariant =
  | "timeline"
  | "condition-continue"
  | "condition-timeout-stop";

export interface ProcessTraceBranchSpec {
  readonly id: "branchA" | "branchB" | "crossingBroken";
  readonly zh: string;
  readonly en: string;
  readonly connectionIds: readonly string[];
  readonly routeNodeIds: readonly string[];
}

export const PROCESS_TRACE_BRANCHES = {
  branchA: {
    id: "branchA",
    zh: "工艺支路 A（泵 → 集管 → A阀 → A罐）",
    en: "Branch A (Pump → Manifold → Valve A → Tank A)",
    connectionIds: ["conn-main", "conn-a1", "conn-a2"],
    routeNodeIds: ["route-main", "route-a1", "route-a2"],
  },
  branchB: {
    id: "branchB",
    zh: "旁通支路 B（泵 → 集管 → B阀 → B罐）",
    en: "Branch B (Pump → Manifold → Valve B → Tank B)",
    connectionIds: ["conn-main", "conn-b1", "conn-b2"],
    routeNodeIds: ["route-main", "route-b1", "route-b2"],
  },
  crossingBroken: {
    id: "crossingBroken",
    zh: "相交断路校验（主干 → 交叉排污线）",
    en: "Crossing check (Main → Crossing drain)",
    connectionIds: ["conn-main", "conn-cross"],
    routeNodeIds: [],
  },
} as const satisfies Record<string, ProcessTraceBranchSpec>;

export type ProcessTraceBranchKey = keyof typeof PROCESS_TRACE_BRANCHES;

interface ProcessDemoFrameSpec {
  readonly at: number;
  readonly zh: string;
  readonly en: string;
  readonly pumpRun: boolean | null;
  readonly pumpRpm: number | null;
  readonly pumpFlow: number | null;
  readonly valveAOpening: number | null;
  readonly valveBOpening: number | null;
  readonly branchAFlow: number | null;
  readonly branchBFlow: number | null;
  readonly tankALevel: number | null;
  readonly tankBLevel: number | null;
  readonly carrierDistance: number | null;
}

const PROCESS_DEMO_FRAME_TABLE = {
  idle: {
    at: 0,
    zh: "待机 · 泵阀关闭",
    en: "Idle · Pump & valves closed",
    pumpRun: false,
    pumpRpm: 0,
    pumpFlow: 0,
    valveAOpening: 0,
    valveBOpening: 0,
    branchAFlow: 0,
    branchBFlow: 0,
    tankALevel: 20,
    tankBLevel: 15,
    carrierDistance: 0,
  },
  runningA: {
    at: 1000,
    zh: "支路 A 运行 · 实测输送",
    en: "Branch A active · Live delivery",
    pumpRun: true,
    pumpRpm: 45,
    pumpFlow: 60,
    valveAOpening: 80,
    valveBOpening: 0,
    branchAFlow: 60,
    branchBFlow: 0,
    tankALevel: 72,
    tankBLevel: 15,
    carrierDistance: 65,
  },
  runningB: {
    at: 2000,
    zh: "支路 B 旁通 · 分流切换",
    en: "Branch B bypass · Diverted flow",
    pumpRun: true,
    pumpRpm: 30,
    pumpFlow: 40,
    valveAOpening: 0,
    valveBOpening: 75,
    branchAFlow: 0,
    branchBFlow: 40,
    tankALevel: 25,
    tankBLevel: 68,
    carrierDistance: 0,
  },
  disconnected: {
    at: 3000,
    zh: "断数 · 现场信号缺失",
    en: "Disconnected · Missing live signals",
    pumpRun: null,
    pumpRpm: null,
    pumpFlow: null,
    valveAOpening: null,
    valveBOpening: null,
    branchAFlow: null,
    branchBFlow: null,
    tankALevel: null,
    tankBLevel: null,
    carrierDistance: null,
  },
} as const satisfies Record<string, ProcessDemoFrameSpec>;

export type ProcessDemoFrameKey = keyof typeof PROCESS_DEMO_FRAME_TABLE;

function toBindingValues(spec: ProcessDemoFrameSpec): BindingValues {
  return {
    "pump:run": spec.pumpRun,
    "pump:rpm": spec.pumpRpm,
    "pump:flow": spec.pumpFlow,
    "valve-a:opening": spec.valveAOpening,
    "valve-b:opening": spec.valveBOpening,
    "branch-a:flow": spec.branchAFlow,
    "branch-b:flow": spec.branchBFlow,
    "tank-a:level": spec.tankALevel,
    "tank-b:level": spec.tankBLevel,
    "carrier:distance": spec.carrierDistance,
  };
}

function buildProcessDemoFrames(): Record<
  ProcessDemoFrameKey,
  { zh: string; en: string; values: BindingValues }
> {
  const entries = (Object.keys(PROCESS_DEMO_FRAME_TABLE) as ProcessDemoFrameKey[]).map((key) => {
    const spec = PROCESS_DEMO_FRAME_TABLE[key];
    return [key, { zh: spec.zh, en: spec.en, values: toBindingValues(spec) }] as const;
  });
  return Object.fromEntries(entries) as Record<
    ProcessDemoFrameKey,
    { zh: string; en: string; values: BindingValues }
  >;
}

export const processDemoFrames = buildProcessDemoFrames();

export function formatProcessDemoSummary(values: BindingValues, locale: DemoLocale): string {
  const en = locale === "en-US";
  const run = values["pump:run"];
  const rpm = values["pump:rpm"];
  const valveA = values["valve-a:opening"];
  const valveB = values["valve-b:opening"];
  const distance = values["carrier:distance"];
  if (run === null || run === undefined) {
    return en ? "Live · Disconnected (no fallback)" : "实时 · 信号缺失（不自动模拟）";
  }
  if (!run) {
    return en ? "Live · Pump stopped · Valves 0%" : "实时 · 泵停机 · 阀门 0%";
  }
  const activeBranch =
    typeof valveB === "number" && valveB > 0 && !(typeof valveA === "number" && valveA > 0)
      ? en
        ? `Branch B ${valveB}%`
        : `支路 B ${valveB}%`
      : en
        ? `Branch A ${valveA ?? 0}%`
        : `支路 A ${valveA ?? 0}%`;
  return en
    ? `Live · Pump ${rpm ?? 0} rpm · ${activeBranch} · Carrier ${distance ?? 0}%`
    : `实时 · 泵 ${rpm ?? 0} rpm · ${activeBranch} · 行程 ${distance ?? 0}%`;
}

function numericInput(
  connectionId: string,
  deviceId: string,
  propertyId: string,
  value: number | null,
) {
  return value === null
    ? { connectionId, deviceId, propertyId, kind: "empty" as const, value: null }
    : { connectionId, deviceId, propertyId, kind: "number" as const, value };
}

function booleanInput(
  connectionId: string,
  deviceId: string,
  propertyId: string,
  value: boolean | null,
) {
  return value === null
    ? { connectionId, deviceId, propertyId, kind: "empty" as const, value: null }
    : { connectionId, deviceId, propertyId, kind: "boolean" as const, value };
}

export function createProcessDemoScenario(
  connectionId = createDemoDataConnection().id,
): SimulationScenario {
  const frames: ScenarioFrame[] = Object.values(PROCESS_DEMO_FRAME_TABLE).map((spec) => ({
    at: spec.at,
    inputs: [
      booleanInput(connectionId, "pump", "run", spec.pumpRun),
      numericInput(connectionId, "pump", "rpm", spec.pumpRpm),
      numericInput(connectionId, "pump", "flow", spec.pumpFlow),
      numericInput(connectionId, "valve-a", "opening", spec.valveAOpening),
      numericInput(connectionId, "valve-b", "opening", spec.valveBOpening),
      numericInput(connectionId, "branch-a", "flow", spec.branchAFlow),
      numericInput(connectionId, "branch-b", "flow", spec.branchBFlow),
      numericInput(connectionId, "tank-a", "level", spec.tankALevel),
      numericInput(connectionId, "tank-b", "level", spec.tankBLevel),
      numericInput(connectionId, "carrier", "distance", spec.carrierDistance),
    ],
  }));
  return { name: PROCESS_DEMO_SCENARIO_NAME, frames };
}

export function createProcessDemoSequenceMap(
  connectionId: string,
  variant: ProcessOrchestrationVariant = "timeline",
): Record<string, SequenceStep> {
  const valveOpeningInput = {
    connectionId,
    deviceId: "valve-a",
    propertyId: "opening",
    kind: "number" as const,
    value: 0,
    keyframes: [
      {
        at: 1000,
        value: 80,
        easing: { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 },
      },
    ],
  };

  const valveStep: SequenceStep =
    variant === "timeline"
      ? {
          groups: ["process-startup", "branch-a-stage"],
          after: "pump",
          relation: "progress",
          threshold: 50,
          duration: 1000,
          inputs: [valveOpeningInput],
        }
      : {
          groups: ["process-startup", "branch-a-stage"],
          after: "pump",
          relation: "condition",
          signal: PROCESS_DEMO_CONDITION_SIGNAL,
          timeoutMs: 800,
          onTimeout: variant === "condition-timeout-stop" ? "stop" : "continue",
          duration: 1000,
          inputs: [valveOpeningInput],
        };

  return {
    pump: {
      groups: ["process-startup", "supply-stage"],
      duration: 1200,
      inputs: [
        { connectionId, deviceId: "pump", propertyId: "run", kind: "boolean", value: true },
        {
          connectionId,
          deviceId: "pump",
          propertyId: "rpm",
          kind: "number",
          value: 15,
          keyframes: [
            { at: 600, value: 45, easing: "easeOut" },
            { at: 1200, value: 60, easing: "linear" },
          ],
        },
      ],
    },
    "route-main": {
      groups: ["process-startup", "supply-stage"],
      after: "pump",
      relation: "start",
      delay: 200,
      duration: 1000,
      inputs: [
        {
          connectionId,
          deviceId: "pump",
          propertyId: "flow",
          kind: "number",
          value: 0,
          keyframes: [
            { at: 500, value: 50, easing: "easeInOut" },
            { at: 1000, value: 80, easing: "linear" },
          ],
        },
      ],
    },
    "valve-a": valveStep,
    "carrier-measured": {
      groups: ["process-startup", "branch-a-stage"],
      after: "valve-a",
      relation: "same",
      duration: 1000,
      inputs: [
        {
          connectionId,
          deviceId: "carrier",
          propertyId: "distance",
          kind: "number",
          value: 0,
          keyframes: [
            { at: 500, value: 50, easing: "easeInOut" },
            { at: 1000, value: 100, easing: "linear" },
          ],
        },
      ],
    },
    "route-a1": {
      groups: ["process-startup", "branch-a-stage"],
      after: "valve-a",
      relation: "finish",
      duration: 1000,
      inputs: [
        {
          connectionId,
          deviceId: "branch-a",
          propertyId: "flow",
          kind: "number",
          value: 0,
          keyframes: [{ at: 1000, value: 75, easing: "easeOut" }],
        },
      ],
    },
    "tank-a": {
      groups: ["process-startup", "branch-a-stage"],
      after: "route-a1",
      relation: "same",
      duration: 1000,
      inputs: [
        {
          connectionId,
          deviceId: "tank-a",
          propertyId: "level",
          kind: "number",
          value: 20,
          keyframes: [{ at: 1000, value: 85, easing: "easeInOut" }],
        },
      ],
    },
  };
}

export function createProcessDemoDocument(
  variant: ProcessOrchestrationVariant = "timeline",
  purpose: CanvasPurpose = "process",
): EditorDocument {
  const connection = createDemoDataConnection();
  const connectionId = connection.id;
  const nodes: NodeInstance[] = [];

  function add(
    id: string,
    type: string,
    name: string,
    bounds: Pick<NodeInstance["visual"], "x" | "y" | "width" | "height">,
    visualExtra: Partial<NodeInstance["visual"]> = {},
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
        ...visualExtra,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  }

  // Topological connection routes (drawn beneath devices so ports and carriers remain crisp).
  add("route-main", "connection_route", "主供水管路（泵 → 集管）", {
    x: 180,
    y: 246,
    width: 120,
    height: 8,
  }).geometryData = {
    kind: "connection_route",
    connectionId: "conn-main",
    mode: "orthogonal",
    waypoints: [],
    points: [
      { x: 0, y: 4 },
      { x: 120, y: 4 },
    ],
    clearance: 8,
    leadLength: 16,
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 100,
    flowSpeedBinding: { connectionId, deviceId: "pump", propertyId: "flow" },
    signedFlow: { fullScale: 100, start: 0, stop: 0 },
    flowStyle: { kind: "glow", color: "#38bdf8", width: 5, spacing: 24 },
  };

  add("route-a1", "connection_route", "支路 A 上游（集管 → A阀）", {
    x: 420,
    y: 126,
    width: 120,
    height: 98,
  }).geometryData = {
    kind: "connection_route",
    connectionId: "conn-a1",
    mode: "orthogonal",
    waypoints: [],
    points: [
      { x: 0, y: 94 },
      { x: 60, y: 94 },
      { x: 60, y: 4 },
      { x: 120, y: 4 },
    ],
    clearance: 8,
    leadLength: 16,
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 100,
    flowSpeedBinding: { connectionId, deviceId: "branch-a", propertyId: "flow" },
    signedFlow: { fullScale: 100, start: 0, stop: 0 },
    flowStyle: { kind: "arrows", color: "#22d3ee", width: 5, spacing: 28 },
  };

  add("route-a2", "connection_route", "支路 A 下游（A阀 → A罐）", {
    x: 620,
    y: 126,
    width: 160,
    height: 8,
  }).geometryData = {
    kind: "connection_route",
    connectionId: "conn-a2",
    mode: "orthogonal",
    waypoints: [],
    points: [
      { x: 0, y: 4 },
      { x: 160, y: 4 },
    ],
    clearance: 8,
    leadLength: 16,
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 100,
    flowSpeedBinding: { connectionId, deviceId: "branch-a", propertyId: "flow" },
    signedFlow: { fullScale: 100, start: 0, stop: 0 },
    flowStyle: { kind: "arrows", color: "#22d3ee", width: 5, spacing: 28 },
  };

  add(
    "route-b1",
    "connection_route",
    "支路 B 上游（集管 → B阀）",
    { x: 420, y: 276, width: 120, height: 78 },
    { stroke: "#64748b" },
  ).geometryData = {
    kind: "connection_route",
    connectionId: "conn-b1",
    mode: "orthogonal",
    waypoints: [],
    points: [
      { x: 0, y: 4 },
      { x: 60, y: 4 },
      { x: 60, y: 74 },
      { x: 120, y: 74 },
    ],
    clearance: 8,
    leadLength: 16,
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 100,
    flowSpeedBinding: { connectionId, deviceId: "branch-b", propertyId: "flow" },
    signedFlow: { fullScale: 100, start: 0, stop: 0 },
    flowStyle: { kind: "dash", color: "#94a3b8", width: 4, spacing: 24 },
  };

  add(
    "route-b2",
    "connection_route",
    "支路 B 下游（B阀 → B罐）",
    { x: 620, y: 346, width: 160, height: 8 },
    { stroke: "#64748b" },
  ).geometryData = {
    kind: "connection_route",
    connectionId: "conn-b2",
    mode: "orthogonal",
    waypoints: [],
    points: [
      { x: 0, y: 4 },
      { x: 160, y: 4 },
    ],
    clearance: 8,
    leadLength: 16,
    flowEnabled: true,
    flowSpeedMode: "signed",
    flowSpeed: 100,
    flowSpeedBinding: { connectionId, deviceId: "branch-b", propertyId: "flow" },
    signedFlow: { fullScale: 100, start: 0, stop: 0 },
    flowStyle: { kind: "dash", color: "#94a3b8", width: 4, spacing: 24 },
  };

  // Visually crosses route-main at x = 240 without any topological connection to pump or manifold.
  add(
    "route-cross",
    "connection_route",
    "交叉排污管（独立未连通）",
    { x: 236, y: 110, width: 8, height: 280 },
    { stroke: "#94a3b8", strokeWidth: 4 },
  ).geometryData = {
    kind: "connection_route",
    connectionId: "conn-cross",
    mode: "orthogonal",
    waypoints: [],
    points: [
      { x: 4, y: 0 },
      { x: 4, y: 280 },
    ],
    clearance: 8,
    leadLength: 16,
    flowEnabled: false,
  };

  // Devices and topology ports.
  const pump = add("pump", "pump", "循环泵 P-01", { x: 40, y: 180, width: 140, height: 140 });
  pump.connectionPorts = [
    {
      id: "outlet",
      name: "出口",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 1, y: 0.5 },
      outward: { x: 1, y: 0 },
    },
  ];
  pump.businessData.dataBindings = [
    createDataBinding({
      id: "pump-rpm",
      propertyId: "rpm",
      propertyName: "转速",
      x: 0,
      y: 148,
      unit: "rpm",
      precision: 0,
    }),
  ];
  pump.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 30,
      pivotX: 18.75,
      pivotY: 63.75,
      target: { kind: "impeller", partId: "impeller", version: "1" },
      feedback: { propertyId: "run", running: true },
      parameter: {
        source: "linear",
        target: "rpm",
        propertyId: "rpm",
        inputStart: 0,
        inputEnd: 60,
        outputStart: 0,
        outputEnd: 60,
        followMs: 0,
      },
    },
    events: [
      {
        id: "pump-enter",
        event: "scene-enter",
        effect: "transition",
        color: "#38bdf8",
        delayMs: 0,
        durationMs: 500,
        slideX: -24,
        scale: 0.9,
      },
      {
        id: "pump-sweep",
        event: "scene-enter",
        effect: "sweep",
        color: "#38bdf8",
        delayMs: 200,
        durationMs: 800,
        angle: 45,
        width: 24,
        intensity: 0.5,
      },
      {
        id: "pump-exit",
        event: "scene-exit",
        effect: "transition",
        color: "#38bdf8",
        durationMs: 400,
        slideY: 16,
        scale: 0.92,
      },
    ],
  };

  const manifold = add("manifold", "plate_heat_exchanger", "分流集管 M-01", {
    x: 300,
    y: 190,
    width: 120,
    height: 120,
  });
  manifold.connectionPorts = [
    {
      id: "inlet",
      name: "总入口",
      role: "inlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
    {
      id: "out-a",
      name: "支路 A 出口",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 1, y: 0.25 },
      outward: { x: 1, y: 0 },
    },
    {
      id: "out-b",
      name: "支路 B 出口",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 1, y: 0.75 },
      outward: { x: 1, y: 0 },
    },
  ];
  manifold.motion = {
    events: [
      {
        id: "manifold-enter",
        event: "scene-enter",
        effect: "transition",
        color: "#38bdf8",
        delayMs: 150,
        durationMs: 500,
        slideY: -16,
        scale: 0.94,
      },
    ],
  };

  const valveA = add("valve-a", "valve", "支路 A 调节阀", { x: 540, y: 90, width: 80, height: 80 });
  valveA.connectionPorts = [
    {
      id: "inlet",
      name: "入口",
      role: "inlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
    {
      id: "outlet",
      name: "出口",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 1, y: 0.5 },
      outward: { x: 1, y: 0 },
    },
  ];
  valveA.motion = {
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
        followMs: 0,
      },
    },
    events: [
      {
        id: "valve-a-enter",
        event: "scene-enter",
        effect: "transition",
        color: "#22d3ee",
        delayMs: 300,
        durationMs: 500,
        slideX: 20,
      },
    ],
  };

  const tankA = add("tank-a", "air_receiver_tank", "支路 A 工艺罐", {
    x: 780,
    y: 70,
    width: 120,
    height: 120,
  });
  tankA.connectionPorts = [
    {
      id: "inlet",
      name: "进水口",
      role: "inlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
  ];
  tankA.motion = {
    rangeFill: {
      kind: "pressure",
      enabled: true,
      propertyId: "level",
      min: 0,
      max: 100,
      unit: "%",
      amplitude: 0,
      speed: 0,
    },
  };

  const valveB = add("valve-b", "valve", "支路 B 旁通阀", {
    x: 540,
    y: 310,
    width: 80,
    height: 80,
  });
  valveB.connectionPorts = [
    {
      id: "inlet",
      name: "入口",
      role: "inlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
    {
      id: "outlet",
      name: "出口",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 1, y: 0.5 },
      outward: { x: 1, y: 0 },
    },
  ];
  valveB.motion = {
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
        followMs: 0,
      },
    },
  };

  const tankB = add("tank-b", "air_receiver_tank", "支路 B 缓冲罐", {
    x: 780,
    y: 290,
    width: 120,
    height: 120,
  });
  tankB.connectionPorts = [
    {
      id: "inlet",
      name: "进水口",
      role: "inlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    },
  ];
  tankB.motion = {
    rangeFill: {
      kind: "pressure",
      enabled: true,
      propertyId: "level",
      min: 0,
      max: 100,
      unit: "%",
      amplitude: 0,
      speed: 0,
    },
  };

  // Independent crossing endpoints (proves geometric crossing != topological adjacency).
  const auxInlet = add(
    "aux-inlet",
    "rect",
    "排污集水口",
    { x: 220, y: 70, width: 40, height: 40 },
    { fill: "#e2e8f0", stroke: "#64748b", strokeWidth: 2 },
  );
  auxInlet.connectionPorts = [
    {
      id: "bottom",
      name: "下排口",
      role: "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0.5, y: 1 },
      outward: { x: 0, y: 1 },
    },
  ];

  const auxOutlet = add(
    "aux-outlet",
    "rect",
    "排污井",
    { x: 220, y: 390, width: 40, height: 40 },
    { fill: "#e2e8f0", stroke: "#64748b", strokeWidth: 2 },
  );
  auxOutlet.connectionPorts = [
    {
      id: "top",
      name: "接入口",
      role: "inlet",
      category: "process-piping",
      medium: "water",
      position: { x: 0.5, y: 0 },
      outward: { x: 0, y: -1 },
    },
  ];

  // I08 Path Travel: measured carrier along Branch A upstream + illustrated demo carrier along main route.
  const carrierMeasured = add(
    "carrier-measured",
    "circle",
    "实测巡检载体",
    { x: 420, y: 209, width: 22, height: 22 },
    { fill: "#0284c7", stroke: "#0369a1", strokeWidth: 2 },
  );
  carrierMeasured.motion = {
    travel: {
      enabled: true,
      pathId: "route-a1",
      follow: true,
      offset: 0,
      end: 100,
      mode: "measured",
      device: { connectionId, deviceId: "carrier" },
      propertyId: "distance",
      max: 100,
    },
  };

  const carrierDemo = add(
    "carrier-demo",
    "circle",
    "示意巡检行程",
    { x: 180, y: 227, width: 18, height: 18 },
    { fill: "#f59e0b", stroke: "#b45309", strokeWidth: 2 },
  );
  carrierDemo.motion = {
    travel: {
      enabled: true,
      pathId: "route-main",
      follow: true,
      offset: -16,
      end: 100,
      mode: "demo",
      durationMs: 2000,
      loop: true,
    },
  };

  // Attach sequence steps for the selected orchestration variant.
  const sequences = createProcessDemoSequenceMap(connectionId, variant);
  for (const node of nodes) {
    const step = sequences[node.id];
    if (step) node.sequence = step;
  }

  const topologicalConnections: TopologicalConnection[] = [
    {
      id: "conn-main",
      source: { nodeId: "pump", portId: "outlet" },
      target: { nodeId: "manifold", portId: "inlet" },
      routeNodeId: "route-main",
    },
    {
      id: "conn-a1",
      source: { nodeId: "manifold", portId: "out-a" },
      target: { nodeId: "valve-a", portId: "inlet" },
      routeNodeId: "route-a1",
    },
    {
      id: "conn-a2",
      source: { nodeId: "valve-a", portId: "outlet" },
      target: { nodeId: "tank-a", portId: "inlet" },
      routeNodeId: "route-a2",
    },
    {
      id: "conn-b1",
      source: { nodeId: "manifold", portId: "out-b" },
      target: { nodeId: "valve-b", portId: "inlet" },
      routeNodeId: "route-b1",
    },
    {
      id: "conn-b2",
      source: { nodeId: "valve-b", portId: "outlet" },
      target: { nodeId: "tank-b", portId: "inlet" },
      routeNodeId: "route-b2",
    },
    {
      id: "conn-cross",
      source: { nodeId: "aux-inlet", portId: "bottom" },
      target: { nodeId: "aux-outlet", portId: "top" },
      routeNodeId: "route-cross",
    },
  ];

  const boundNodes = [pump, valveA, tankA, valveB, tankB];

  return {
    schemaVersion: 6,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 960, height: 480 },
      backgroundColor: "#f8fafc",
      grid: { enabled: false, size: 24, color: "#cbd5e1", opacity: 1, strokeWidth: 1 },
      motion: {
        purpose,
        scenarios: [createProcessDemoScenario(connectionId)],
      },
    },
    nodes,
    topologicalConnections,
    dataSources: {
      connections: { [connectionId]: connection },
      bindings: Object.fromEntries(
        boundNodes.map(({ id }) => [id, { nodeId: id, connectionId, deviceId: id }]),
      ),
    },
  };
}
