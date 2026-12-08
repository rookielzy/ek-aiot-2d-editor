import {
  EditorSchemaVersion,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { createEditorToolExecutor } from "@ek-aiot/2d-editor-agent";
import { describe, expect, it, vi } from "vitest";

import {
  defineEditorToolPortContract,
  type EditorToolPortContractUnderlayFixture,
} from "../../../editor-agent/src/__tests__/contracts/editor-tool-port-contract";
import { createReactEditorToolPort } from "../agent/editorToolPort";
import { createEditorController } from "../controller/editorController";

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

function document(
  includeObservedTopology = false,
  includeTopologyMutationTargets = false,
): EditorDocument {
  return {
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
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [
      node("node-1", "device", "Pump", 10),
      node("node-2", "device", "Pump", 120),
      node("text-1", "text_single", "Title", 240),
      ...(includeTopologyMutationTargets
        ? [node("node-3", "device", "Replacement target", 360), visualPipeNode()]
        : []),
      ...(includeObservedTopology ? [routeNode()] : []),
    ],
  };
}

function material(): MaterialItem {
  return {
    type: "rect",
    name: "Rectangle",
    category: "basic_shape",
    thumbnail: "rect.svg",
    defaultVisual: { width: 100, height: 60, renderType: "rect" },
  };
}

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

function createHarness({
  includeObservedTopology = false,
  includeTopologyMutationTargets = false,
  includeTopologyBranchTargets = false,
  underlay,
}: {
  includeObservedTopology?: boolean;
  includeTopologyMutationTargets?: boolean;
  includeTopologyBranchTargets?: boolean;
  underlay?: EditorToolPortContractUnderlayFixture;
} = {}) {
  const baseDocument = includeTopologyBranchTargets
    ? {
        ...document(),
        nodes: [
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
        ],
      }
    : document(includeObservedTopology, includeTopologyMutationTargets);
  const initialDocument: EditorDocument = underlay
    ? {
        ...baseDocument,
        canvas: {
          ...baseDocument.canvas,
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
        },
      }
    : baseDocument;
  const controller = createEditorController({
    initialDocument,
    initialSession: {
      materials: [material(), ...(includeTopologyBranchTargets ? [teeMaterial()] : [])],
    },
  });
  const highlightRequests: Array<{
    toolCallId: string;
    documentRevision: number;
    candidates: readonly { candidateId: string; targetId: string; label: string }[];
  }> = [];
  const clearHighlights = vi.fn();
  return {
    controller,
    port: createReactEditorToolPort({
      controller,
      highlight: {
        show: (request) => highlightRequests.push(request),
        clear: clearHighlights,
      },
    }),
    highlightRequests,
    clearHighlights,
  };
}

defineEditorToolPortContract({
  name: "React",
  createHarness,
});

describe("React EditorToolPort recovery", () => {
  it("rolls back the latest batch effect and then undoes the remaining batch", () => {
    const harness = createHarness();
    const executor = createEditorToolExecutor({ port: harness.port });
    const original = harness.port.exportDocument();
    const documentChanges = vi.fn();
    harness.controller.subscribeDocumentChanges(documentChanges);
    const batchId = "recovery-batch";

    expect(
      executor.execute(
        {
          toolCallId: "rename",
          name: "nodes.set_name",
          arguments: {
            targetIds: ["node-1"],
            name: "Primary Pump",
            expectedRevision: harness.port.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      executor.execute(
        {
          toolCallId: "hide",
          name: "nodes.set_visibility",
          arguments: {
            targetIds: ["node-1"],
            visible: false,
            expectedRevision: harness.port.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed" });

    expect(harness.port.rollbackLatestBatchEntry(batchId)).toBe(true);
    expect(harness.port.getSnapshot().nodes.find((item) => item.id === "node-1")).toMatchObject({
      name: "Primary Pump",
      visual: { visible: true },
    });
    expect(harness.port.canUndoBatch(batchId)).toBe(true);
    expect(harness.port.undoBatch(batchId)).toBe(true);
    expect(harness.port.exportDocument()).toEqual(original);
    expect(documentChanges).toHaveBeenCalledTimes(4);
  });

  it("keeps clarification highlights separate from selection and clears them on resolution", () => {
    const harness = createHarness();
    const executor = createEditorToolExecutor({ port: harness.port });

    expect(
      executor.execute({
        toolCallId: "clarify",
        name: "nodes.find",
        arguments: { query: { name: "Pump", nameMatch: "exact" }, resolveTarget: true },
      }),
    ).toMatchObject({ status: "needs_clarification" });
    expect(harness.highlightRequests).toHaveLength(1);
    expect(harness.port.getSnapshot().selectedNodeIds).toEqual([]);

    expect(
      executor.execute({
        toolCallId: "select",
        name: "selection.set",
        arguments: {
          targetIds: ["node-1"],
          expectedRevision: harness.port.getSnapshot().documentRevision,
        },
      }),
    ).toMatchObject({ status: "changed" });
    expect(harness.clearHighlights).toHaveBeenCalledOnce();
    expect(harness.port.getSnapshot().selectedNodeIds).toEqual(["node-1"]);

    executor.clearHighlights();
    expect(harness.clearHighlights).toHaveBeenCalledTimes(2);
  });

  it("restores a confirmed document through the controller lifecycle boundary", () => {
    const harness = createHarness();
    const executor = createEditorToolExecutor({ port: harness.port });
    const confirmedDocument = harness.port.exportDocument();

    expect(
      executor.execute(
        {
          toolCallId: "move-before-restore",
          name: "nodes.move",
          arguments: {
            targetIds: ["node-1"],
            delta: { x: 40, y: 20 },
            expectedRevision: harness.port.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "restore-batch" },
      ),
    ).toMatchObject({ status: "changed" });

    expect(harness.port.restoreDocument(confirmedDocument)).toBe(true);
    expect(harness.port.exportDocument()).toEqual(confirmedDocument);
    expect(harness.port.getSnapshot().history).toMatchObject({
      canUndo: false,
      canRedo: false,
      undoTarget: null,
      redoTarget: null,
    });
  });
});
