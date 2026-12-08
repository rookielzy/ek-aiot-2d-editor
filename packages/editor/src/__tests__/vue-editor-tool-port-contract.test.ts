import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";

import { defineEditorToolPortContract } from "../../../editor-agent/src/__tests__/contracts/editor-tool-port-contract";
import { createVueEditorToolPort } from "../app/agent/editorToolExecutor";
import { createEditorStore } from "../stores/editor.store";
import { EditorSchemaVersion, type MaterialItem, type NodeInstance } from "../types/schema";

function branchNode(params: {
  id: string;
  x: number;
  y: number;
  role: "inlet" | "outlet";
  portId: string;
  outwardX: number;
}): NodeInstance {
  const value = node(params.id, "device", params.id, params.x);
  value.visual.y = params.y;
  value.visual.width = 40;
  value.connectionPorts = [
    {
      id: params.portId,
      name: params.portId,
      role: params.role,
      category: "process-piping",
      medium: "water",
      position: { x: params.role === "outlet" ? 1 : 0, y: 0.5 },
      outward: { x: params.outwardX, y: 0 },
    },
  ];
  return value;
}

function teeMaterial(): MaterialItem {
  return {
    type: "process_tee",
    name: "Tee",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 40, height: 40, renderType: "rect" },
    connectionPorts: [
      {
        id: "inlet",
        name: "Inlet",
        role: "inlet",
        category: "process-piping",
        medium: "water",
        position: { x: 0, y: 0.5 },
        outward: { x: -1, y: 0 },
      },
      {
        id: "outlet-a",
        name: "Outlet A",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.25 },
        outward: { x: 1, y: 0 },
      },
      {
        id: "outlet-b",
        name: "Outlet B",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.75 },
        outward: { x: 1, y: 0 },
      },
    ],
  };
}

function node(id: string, type: string, name: string, x: number): NodeInstance {
  return {
    id,
    type,
    name,
    visual: {
      x,
      y: 20,
      width: 80,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    ...(id === "node-1"
      ? {
          connectionPorts: [
            {
              id: "author-outlet",
              name: "Author outlet",
              description: "Created on this instance",
              role: "outlet" as const,
              category: "process-piping",
              medium: "water",
              position: { x: 1, y: 0.5 },
              outward: { x: 1, y: 0 },
            },
          ],
        }
      : id === "node-2"
        ? {
            connectionPorts: [
              {
                id: "material-inlet",
                name: "Material inlet",
                role: "inlet" as const,
                category: "process-piping",
                position: { x: 0, y: 0.5 },
                outward: { x: -1, y: 0 },
              },
            ],
          }
        : id === "node-3"
          ? {
              connectionPorts: [
                {
                  id: "replacement-inlet",
                  name: "Replacement inlet",
                  role: "inlet" as const,
                  category: "process-piping",
                  medium: "water",
                  position: { x: 0, y: 0.5 },
                  outward: { x: -1, y: 0 },
                },
              ],
            }
          : {}),
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function routeNode(): NodeInstance {
  const route = node("route-1", "connection_route", "Connection route", 90);
  route.geometryData = {
    kind: "connection_route",
    connectionId: "connection-1",
    mode: "free",
    waypoints: [],
    points: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ],
    clearance: 8,
    leadLength: 16,
  };
  return route;
}

function visualPipeNode(): NodeInstance {
  const pipe = node("visual-pipe", "pipe_path", "Visual pipe", 90);
  pipe.geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 20 },
      { x: 30, y: 20 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
  };
  return pipe;
}

defineEditorToolPortContract({
  name: "Vue",
  createHarness: ({
    includeObservedTopology = false,
    includeTopologyMutationTargets = false,
    includeTopologyBranchTargets = false,
    underlay,
  } = {}) => {
    setActivePinia(createPinia());
    const store = createEditorStore(`vue-tool-port-${createUuid()}`)();
    const baseCanvas = structuredClone(store.document.canvas);
    store.resetDocument(
      {
        schemaVersion: EditorSchemaVersion,
        topologicalConnections: includeObservedTopology
          ? [
              {
                id: "connection-1",
                source: { nodeId: "node-1", portId: "author-outlet" },
                target: { nodeId: "node-2", portId: "material-inlet" },
                routeNodeId: "route-1",
              },
            ]
          : [],
        canvas: underlay
          ? {
              ...baseCanvas,
              sizeMode: "fixed",
              fixedSize: { width: underlay.width, height: underlay.height },
              underlay: {
                kind: "pdf",
                src: underlay.src,
                page: underlay.page,
                pageSize: {
                  width: (underlay.width * 72) / 96,
                  height: (underlay.height * 72) / 96,
                },
                width: underlay.width,
                height: underlay.height,
                opacity: underlay.opacity ?? 1,
                visible: underlay.visible,
                ...(underlay.fileName === undefined ? {} : { fileName: underlay.fileName }),
              },
            }
          : baseCanvas,
        nodes: includeTopologyBranchTargets
          ? [
              branchNode({
                id: "pump",
                x: 0,
                y: 80,
                role: "outlet",
                portId: "discharge",
                outwardX: 1,
              }),
              branchNode({
                id: "tank-a",
                x: 240,
                y: 0,
                role: "inlet",
                portId: "inlet",
                outwardX: -1,
              }),
              branchNode({
                id: "tank-b",
                x: 240,
                y: 160,
                role: "inlet",
                portId: "inlet",
                outwardX: -1,
              }),
            ]
          : [
              node("node-1", "device", "Pump", 10),
              node("node-2", "device", "Pump", 120),
              node("text-1", "text_single", "Title", 240),
              ...(includeTopologyMutationTargets
                ? [node("node-3", "device", "Replacement target", 360), visualPipeNode()]
                : []),
              ...(includeObservedTopology ? [routeNode()] : []),
            ],
      },
      "EditorToolPort contract fixture",
    );
    store.setMaterials([
      {
        type: "rect",
        name: "Rectangle",
        category: "basic_shape",
        thumbnail: "rect.svg",
        defaultVisual: { width: 100, height: 60, renderType: "rect" },
      },
      ...(includeTopologyBranchTargets ? [teeMaterial()] : []),
    ]);
    const highlightRequests: Array<{
      toolCallId: string;
      documentRevision: number;
      candidates: readonly { candidateId: string; targetId: string; label: string }[];
    }> = [];
    return {
      port: createVueEditorToolPort({
        store,
        highlight: {
          show: (request) => highlightRequests.push(request),
          clear: () => undefined,
        },
      }),
      highlightRequests,
    };
  },
});
