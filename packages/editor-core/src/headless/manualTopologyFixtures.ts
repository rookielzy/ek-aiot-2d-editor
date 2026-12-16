import { createEmptyDataSources } from "../data-sources/defaults";
import type { ConnectionRouteCrossingInput } from "../geometry/connectionRouter";
import { EditorSchemaVersion, type EditorDocument, type NodeInstance } from "../types/schema";

function createCanvas(): EditorDocument["canvas"] {
  return {
    sizeMode: "fit",
    fixedSize: { width: 400, height: 240 },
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

function createDevice(params: {
  id: string;
  x: number;
  role: "inlet" | "outlet";
  portId: string;
  outwardX: number;
}): NodeInstance {
  return {
    id: params.id,
    type: params.id,
    name: params.id === "pump" ? "Right-facing pump" : "Left-facing tank",
    visual: {
      x: params.x,
      y: 0,
      width: 40,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#f8fafc",
      stroke: "#0f766e",
      strokeWidth: 1,
    },
    connectionPorts: [
      {
        id: params.portId,
        name: params.portId,
        role: params.role,
        category: "process-piping",
        medium: "water",
        position: { x: params.role === "outlet" ? 1 : 0, y: 0.5 },
        outward: { x: params.outwardX, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

export function createPumpTankFixture(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createCanvas(),
    nodes: [
      createDevice({ id: "pump", x: 0, role: "outlet", portId: "discharge", outwardX: 1 }),
      createDevice({ id: "tank", x: 160, role: "inlet", portId: "inlet", outwardX: -1 }),
    ],
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}

export function createBlockedPumpTankFixture(): EditorDocument {
  const document = createPumpTankFixture();
  document.nodes.push({
    id: "lead-blocker",
    type: "rect",
    name: "Lead blocker",
    visual: {
      x: 44,
      y: 0,
      width: 8,
      height: 40,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#fee2e2",
      stroke: "#b91c1c",
      strokeWidth: 1,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  });
  return document;
}

export function createCrossingFixture(): {
  document: EditorDocument;
  routes: ConnectionRouteCrossingInput;
} {
  return {
    document: {
      schemaVersion: EditorSchemaVersion,
      canvas: createCanvas(),
      nodes: [],
      topologicalConnections: [],
      dataSources: createEmptyDataSources(),
    },
    routes: {
      points: [
        { x: 20, y: 100 },
        { x: 180, y: 100 },
      ],
      softRoutes: [
        {
          connectionId: "vertical",
          points: [
            { x: 100, y: 20 },
            { x: 100, y: 180 },
          ],
        },
      ],
    },
  };
}

export function createV1VisualPipeFixtureJson(): string {
  return JSON.stringify({
    schemaVersion: 1,
    canvas: createCanvas(),
    nodes: [
      {
        id: "legacy-visual-pipe",
        type: "pipe_path",
        name: "Legacy flowing visual pipe",
        visual: {
          x: 20,
          y: 16,
          width: 120,
          height: 8,
          rotation: 0,
          zIndex: 0,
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
          points: [
            { x: 0, y: 4 },
            { x: 120, y: 4 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: true,
          flowEnabled: true,
          flowSpeed: 1,
        },
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
    ],
  });
}
