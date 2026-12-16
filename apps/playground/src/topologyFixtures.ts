import {
  EditorSchemaVersion,
  createBuiltinMaterials,
  createEmptyDataSources,
  parseEditorDocumentJson,
  type ConnectionPort,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type PipePoint,
} from "@ek-aiot/2d-editor";

export type TopologyFixtureId =
  | "pump-tank"
  | "branch"
  | "unroutable"
  | "crossing"
  | "v1-visual-pipe"
  | "device-rules"
  | "binding-validation";

export const TOPOLOGY_FIXTURE_OPTIONS: readonly {
  readonly id: TopologyFixtureId;
  readonly label: string;
}[] = [
  { id: "pump-tank", label: "泵到储罐" },
  { id: "branch", label: "三通分支" },
  { id: "unroutable", label: "硬障碍无解" },
  { id: "crossing", label: "非连通交叉" },
  { id: "v1-visual-pipe", label: "v1 视觉管道迁移" },
  { id: "device-rules", label: "设备规则测点选择" },
  { id: "binding-validation", label: "切换设备绑定验证" },
];

const PROCESS_CATEGORY = "process-piping";
const PROCESS_MEDIUM = "water";

function port(
  id: string,
  name: string,
  role: ConnectionPort["role"],
  position: ConnectionPort["position"],
  outward: ConnectionPort["outward"],
): ConnectionPort {
  return {
    id,
    name,
    role,
    category: PROCESS_CATEGORY,
    medium: PROCESS_MEDIUM,
    position,
    outward,
  };
}

function materialFromBuiltin(params: {
  sourceType: string;
  type: string;
  name: string;
  connectionPorts: ConnectionPort[];
}): MaterialItem {
  const source = createBuiltinMaterials().find((material) => material.type === params.sourceType);
  if (!source) throw new Error(`Missing builtin material: ${params.sourceType}`);
  return {
    ...structuredClone(source),
    type: params.type,
    name: params.name,
    connectionPorts: structuredClone(params.connectionPorts),
  };
}

const teeSvg = `data:image/svg+xml;utf8,${encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
    <rect width="96" height="96" fill="#f8fafc"/>
    <path d="M12 48h72M48 48v36" fill="none" stroke="#0f766e" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="48" cy="48" r="8" fill="#ccfbf1"/>
  </svg>
`)}`;

export const PROCESS_TOPOLOGY_MATERIALS: readonly MaterialItem[] = [
  materialFromBuiltin({
    sourceType: "pump",
    type: "process_pump",
    name: "工艺泵",
    connectionPorts: [
      port("suction", "入口", "inlet", { x: 0, y: 0.5 }, { x: -1, y: 0 }),
      port("discharge", "出口", "outlet", { x: 1, y: 0.5 }, { x: 1, y: 0 }),
      port("outlet-top", "顶部出口", "outlet", { x: 0.5, y: 0 }, { x: 0, y: -1 }),
    ],
  }),
  materialFromBuiltin({
    sourceType: "air_receiver_tank",
    type: "process_tank",
    name: "工艺储罐",
    connectionPorts: [
      port("inlet", "入口", "inlet", { x: 0, y: 0.5 }, { x: -1, y: 0 }),
      port("inlet-bottom", "底部入口", "inlet", { x: 0.5, y: 1 }, { x: 0, y: 1 }),
    ],
  }),
  materialFromBuiltin({
    sourceType: "valve",
    type: "process_valve",
    name: "双向阀",
    connectionPorts: [
      port("left", "左端", "bidirectional", { x: 0, y: 0.5 }, { x: -1, y: 0 }),
      port("right", "右端", "bidirectional", { x: 1, y: 0.5 }, { x: 1, y: 0 }),
    ],
  }),
  {
    type: "process_tee",
    name: "显式三通",
    category: "hvac",
    thumbnail: teeSvg,
    defaultVisual: { width: 96, height: 96, renderType: "svg", src: teeSvg },
    connectionPorts: [
      port("inlet", "入口", "inlet", { x: 0, y: 0.5 }, { x: -1, y: 0 }),
      port("outlet-a", "直通出口", "outlet", { x: 1, y: 0.5 }, { x: 1, y: 0 }),
      port("outlet-b", "分支出口", "outlet", { x: 0.5, y: 1 }, { x: 0, y: 1 }),
    ],
  },
];

function material(type: string): MaterialItem {
  const value = PROCESS_TOPOLOGY_MATERIALS.find((candidate) => candidate.type === type);
  if (!value) throw new Error(`Missing process topology material: ${type}`);
  return value;
}

function createNode(params: {
  id: string;
  materialType: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  zIndex?: number;
}): NodeInstance {
  const source = material(params.materialType);
  return {
    id: params.id,
    type: source.type,
    name: source.name,
    visual: {
      x: params.x,
      y: params.y,
      width: params.width ?? source.defaultVisual.width,
      height: params.height ?? source.defaultVisual.height,
      rotation: params.rotation ?? 0,
      zIndex: params.zIndex ?? 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#f8fafc",
      stroke: "#334155",
      strokeWidth: 1,
    },
    connectionPorts: source.connectionPorts?.map((connectionPort) =>
      structuredClone(connectionPort),
    ),
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createObstacle(id: string, x: number, y: number, width: number, height: number) {
  return {
    id,
    type: "rect",
    name: "硬障碍",
    visual: {
      x,
      y,
      width,
      height,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#fee2e2",
      stroke: "#b91c1c",
      strokeWidth: 2,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  } satisfies NodeInstance;
}

function projectPoints(pointsWorld: readonly PipePoint[]) {
  const xs = pointsWorld.map((point) => point.x);
  const ys = pointsWorld.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const rawWidth = maxX - minX;
  const rawHeight = maxY - minY;
  const width = Math.max(rawWidth, 8);
  const height = Math.max(rawHeight, 8);
  const x = minX - (width - rawWidth) / 2;
  const y = minY - (height - rawHeight) / 2;
  return {
    visual: { x, y, width, height },
    points: pointsWorld.map((point) => ({ x: point.x - x, y: point.y - y })),
  };
}

function createVisualPipe(id: string, pointsWorld: readonly PipePoint[]): NodeInstance {
  const projected = projectPoints(pointsWorld);
  return {
    id,
    type: "pipe_path",
    name: "视觉管道",
    visual: {
      ...projected.visual,
      rotation: 0,
      zIndex: 3,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f766e",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: projected.points,
      cornerRadius: 8,
      dashed: false,
      arrowStart: false,
      arrowEnd: true,
      flowEnabled: true,
      flowSpeed: 1,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createRouteNode(
  id: string,
  connectionId: string,
  pointsWorld: readonly PipePoint[],
  zIndex: number,
): NodeInstance {
  const projected = projectPoints(pointsWorld);
  return {
    id,
    type: "connection_route",
    name: "连接路径",
    visual: {
      ...projected.visual,
      rotation: 0,
      zIndex,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f766e",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "connection_route",
      connectionId,
      mode: "orthogonal",
      waypoints: [],
      points: projected.points,
      clearance: 8,
      leadLength: 16,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createCanvas(): EditorDocument["canvas"] {
  return {
    sizeMode: "fit",
    fixedSize: { width: 800, height: 520 },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  };
}

function createPumpTankDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createCanvas(),
    nodes: [
      createNode({ id: "pump", materialType: "process_pump", x: 80, y: 160 }),
      createNode({ id: "tank", materialType: "process_tank", x: 560, y: 150 }),
      createVisualPipe("promotion-pipe", [
        { x: 240, y: 240 },
        { x: 560, y: 240 },
      ]),
    ],
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}

function createBranchDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createCanvas(),
    nodes: [
      createNode({ id: "pump", materialType: "process_pump", x: 40, y: 200 }),
      createNode({ id: "tee", materialType: "process_tee", x: 340, y: 230 }),
      createNode({ id: "tank-a", materialType: "process_tank", x: 620, y: 80 }),
      createNode({ id: "tank-b", materialType: "process_tank", x: 620, y: 340 }),
      createNode({ id: "valve", materialType: "process_valve", x: 350, y: 390 }),
    ],
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}

function createUnroutableDocument(): EditorDocument {
  const document = createPumpTankDocument();
  document.nodes = document.nodes.filter((node) => node.id !== "promotion-pipe");
  document.nodes.push(createObstacle("lead-blocker", 532, 140, 12, 140));
  return document;
}

function createCrossingDocument(): EditorDocument {
  const horizontalConnectionId = "connection-horizontal";
  const verticalConnectionId = "connection-vertical";
  const horizontalRouteId = "route-horizontal";
  const verticalRouteId = "route-vertical";
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createCanvas(),
    nodes: [
      createNode({
        id: "pump-horizontal",
        materialType: "process_pump",
        x: 40,
        y: 180,
        width: 120,
        height: 64,
      }),
      createNode({
        id: "tank-horizontal",
        materialType: "process_tank",
        x: 600,
        y: 162,
        width: 120,
        height: 100,
      }),
      createNode({
        id: "pump-vertical",
        materialType: "process_pump",
        x: 340,
        y: 360,
        width: 120,
        height: 64,
      }),
      createNode({
        id: "tank-vertical",
        materialType: "process_tank",
        x: 340,
        y: 40,
        width: 120,
        height: 100,
      }),
      createRouteNode(
        horizontalRouteId,
        horizontalConnectionId,
        [
          { x: 160, y: 212 },
          { x: 176, y: 212 },
          { x: 584, y: 212 },
          { x: 600, y: 212 },
        ],
        4,
      ),
      createRouteNode(
        verticalRouteId,
        verticalConnectionId,
        [
          { x: 400, y: 360 },
          { x: 400, y: 344 },
          { x: 400, y: 156 },
          { x: 400, y: 140 },
        ],
        5,
      ),
    ],
    topologicalConnections: [
      {
        id: horizontalConnectionId,
        source: { nodeId: "pump-horizontal", portId: "discharge" },
        target: { nodeId: "tank-horizontal", portId: "inlet" },
        routeNodeId: horizontalRouteId,
      },
      {
        id: verticalConnectionId,
        source: { nodeId: "pump-vertical", portId: "outlet-top" },
        target: { nodeId: "tank-vertical", portId: "inlet-bottom" },
        routeNodeId: verticalRouteId,
      },
    ],
    dataSources: createEmptyDataSources(),
  };
}

function createMigratedV1VisualPipeDocument(): EditorDocument {
  const legacyDocument = {
    schemaVersion: 1,
    canvas: createCanvas(),
    nodes: [
      createVisualPipe("legacy-visual-pipe", [
        { x: 120, y: 180 },
        { x: 300, y: 180 },
        { x: 300, y: 320 },
      ]),
    ],
  };
  const parsed = parseEditorDocumentJson(JSON.stringify(legacyDocument));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

function createDeviceRulesDocument(): EditorDocument {
  const node = createNode({ id: "rule-node", materialType: "process_pump", x: 200, y: 190 });
  node.businessData = {
    deviceInfo: { isBound: true, deviceId: "DEMO_1", deviceName: "演示设备" },
    dataBindings: [
      {
        id: "rule-temp-in",
        propertyId: "temp_in",
        propertyName: "进水温度",
        relativeVisual: {
          x: 12,
          y: 150,
          fontSize: 14,
          fill: "#0f172a",
          fontFamily: "Arial",
          align: "left",
          visible: true,
        },
        format: { unit: "°C", precision: 1 },
      },
    ],
  };
  node.runtimeStyle = {
    visualRules: [
      {
        id: "rule-fill-temp-in",
        propertyId: "temp_in",
        target: "fill",
        mode: "threshold",
        cases: [
          { when: { max: 18 }, value: "#dbeafe" },
          { when: { min: 18, max: 26 }, value: "#dcfce7" },
          { when: { min: 26 }, value: "#fee2e2" },
        ],
      },
      {
        id: "rule-opacity-temp-out",
        propertyId: "temp_out",
        target: "opacity",
        mode: "threshold",
        cases: [
          { when: { max: 10 }, value: 0.5 },
          { when: { min: 10 }, value: 1 },
        ],
      },
    ],
  };
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createCanvas(),
    nodes: [node],
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}

function createBindingValidationDocument(): EditorDocument {
  const node = createNode({ id: "validation-node", materialType: "process_pump", x: 200, y: 190 });
  node.businessData = {
    deviceInfo: { isBound: true, deviceId: "DEMO_1", deviceName: "演示设备" },
    dataBindings: [
      {
        id: "validation-temp-in",
        propertyId: "temp_in",
        propertyName: "进水温度（自定义）",
        relativeVisual: {
          x: 14,
          y: 152,
          fontSize: 15,
          fill: "#7c2d12",
          fontFamily: "Arial",
          align: "center",
          visible: true,
        },
        format: { unit: "°C", precision: 2, prefix: "T1=" },
      },
      {
        id: "validation-temp-out",
        propertyId: "temp_out",
        propertyName: "出水温度",
        relativeVisual: {
          x: 14,
          y: 176,
          fontSize: 13,
          fill: "#0f172a",
          fontFamily: "Arial",
          align: "left",
          visible: true,
        },
        format: { unit: "°C", precision: 1 },
      },
    ],
  };
  node.runtimeStyle = {
    visualRules: [
      {
        id: "validation-fill",
        propertyId: "temp_in",
        target: "fill",
        mode: "threshold",
        cases: [
          { when: { max: 18 }, value: "#dbeafe" },
          { when: { min: 18, max: 26 }, value: "#dcfce7" },
          { when: { min: 26 }, value: "#fee2e2" },
        ],
      },
      {
        id: "validation-opacity",
        propertyId: "temp_out",
        target: "opacity",
        mode: "threshold",
        cases: [
          { when: { max: 10 }, value: 0.5 },
          { when: { min: 10 }, value: 1 },
        ],
      },
      {
        id: "validation-blink",
        propertyId: "alarm",
        target: "blink",
        mode: "boolean",
        cases: [
          { when: true, value: 0.2 },
          { when: false, value: 1 },
        ],
      },
    ],
  };
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createCanvas(),
    nodes: [node],
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}

export function createProcessTopologyMaterials(): MaterialItem[] {
  return PROCESS_TOPOLOGY_MATERIALS.map((processMaterial) => structuredClone(processMaterial));
}

export function createTopologyFixtureDocument(id: TopologyFixtureId): EditorDocument {
  const document = (() => {
    switch (id) {
      case "pump-tank":
        return createPumpTankDocument();
      case "branch":
        return createBranchDocument();
      case "unroutable":
        return createUnroutableDocument();
      case "crossing":
        return createCrossingDocument();
      case "v1-visual-pipe":
        return createMigratedV1VisualPipeDocument();
      case "device-rules":
        return createDeviceRulesDocument();
      case "binding-validation":
        return createBindingValidationDocument();
    }
  })();
  return structuredClone(document);
}
