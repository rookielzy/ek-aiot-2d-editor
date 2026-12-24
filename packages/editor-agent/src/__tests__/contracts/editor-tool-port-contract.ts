import { describe, expect, it } from "vitest";
import type { AgentEditorToolCall } from "@ek-aiot/agent-protocol";

import { createEditorToolExecutor } from "../../editor-tool-executor";
import type { AgentHighlightRequest, EditorToolPort } from "../../tool-port";

export interface EditorToolPortContractHarness<TDocument> {
  port: EditorToolPort<TDocument>;
  highlightRequests: readonly AgentHighlightRequest[];
}

export interface EditorToolPortContractUnderlayFixture {
  src: string;
  page: number;
  width: number;
  height: number;
  visible: boolean;
  opacity?: number;
  fileName?: string;
}

export function createContractCanvasUnderlay(underlay: EditorToolPortContractUnderlayFixture) {
  return {
    kind: "pdf" as const,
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
  };
}

export interface EditorToolPortContractOptions<TDocument> {
  name: string;
  createHarness(options?: {
    includeObservedTopology?: boolean;
    includeTopologyMutationTargets?: boolean;
    includeTopologyBranchTargets?: boolean;
    underlay?: EditorToolPortContractUnderlayFixture;
  }): EditorToolPortContractHarness<TDocument>;
}

function readExportedCanvasUnderlay(document: unknown): unknown {
  if (!document || typeof document !== "object" || !("canvas" in document)) return undefined;
  const canvas = (document as { canvas?: unknown }).canvas;
  if (!canvas || typeof canvas !== "object" || !("underlay" in canvas)) return undefined;
  return (canvas as { underlay?: unknown }).underlay;
}

export function defineEditorToolPortContract<TDocument>(
  options: EditorToolPortContractOptions<TDocument>,
): void {
  describe(`${options.name} EditorToolPort contract`, () => {
    it("supports the bounded catalog v4 read and clarification surface", () => {
      const harness = options.createHarness({ includeObservedTopology: true });
      const executor = createEditorToolExecutor({ port: harness.port });
      const revision = harness.port.getSnapshot().documentRevision;

      expect(
        executor.execute({
          toolCallId: "workspace",
          name: "workspace.get_summary",
          arguments: {},
        }),
      ).toMatchObject({ status: "noop", data: { documentRevision: revision, nodeCount: 4 } });
      expect(
        executor.execute({
          toolCallId: "canvas",
          name: "canvas.get_settings",
          arguments: {},
        }),
      ).toMatchObject({ status: "noop", data: { documentRevision: revision } });
      expect(
        executor.execute({
          toolCallId: "nodes",
          name: "nodes.get",
          arguments: {
            targetIds: ["node-1", "node-2"],
            fields: ["id", "connectionPorts"],
          },
        }),
      ).toMatchObject({
        status: "noop",
        data: {
          total: 2,
          items: [
            {
              id: "node-1",
              connectionPorts: [
                {
                  nodeId: "node-1",
                  portId: "author-outlet",
                  name: "Author outlet",
                  description: "Created on this instance",
                  role: "outlet",
                  category: "process-piping",
                  medium: "water",
                  worldPosition: { x: 90, y: 40 },
                  worldDirection: { x: 1, y: 0 },
                  occupied: true,
                  occupiedByConnectionId: "connection-1",
                },
              ],
            },
            {
              id: "node-2",
              connectionPorts: [
                {
                  nodeId: "node-2",
                  portId: "material-inlet",
                  name: "Material inlet",
                  role: "inlet",
                  category: "process-piping",
                  worldPosition: { x: 120, y: 40 },
                  worldDirection: { x: -1, y: 0 },
                  occupied: true,
                  occupiedByConnectionId: "connection-1",
                },
              ],
            },
          ],
        },
      });
      expect(
        executor.execute({
          toolCallId: "selection",
          name: "selection.get",
          arguments: {},
        }),
      ).toMatchObject({ status: "noop", data: { total: 0 } });
      expect(
        executor.execute({
          toolCallId: "materials",
          name: "materials.list",
          arguments: {},
        }),
      ).toMatchObject({ status: "noop", data: { total: 1 } });
      expect(
        executor.execute({
          toolCallId: "history",
          name: "history.get_summary",
          arguments: {},
        }),
      ).toMatchObject({ status: "noop", data: { canUndo: false, canRedo: false } });
      expect(
        executor.execute({
          toolCallId: "connections-find",
          name: "connections.find",
          arguments: {
            query: {
              endpointNodeIds: ["node-1"],
              endpointPortIds: ["author-outlet"],
              routeNodeIds: ["route-1"],
              intersects: { x: 80, y: 20, width: 80, height: 40 },
            },
            fields: ["id", "source", "target", "routeNodeId", "routeMode", "waypoints"],
          },
        }),
      ).toMatchObject({
        status: "noop",
        data: {
          documentRevision: revision,
          total: 1,
          items: [
            {
              id: "connection-1",
              source: { nodeId: "node-1", portId: "author-outlet" },
              target: { nodeId: "node-2", portId: "material-inlet" },
              routeNodeId: "route-1",
              routeMode: "free",
              waypoints: [],
            },
          ],
        },
      });
      expect(
        executor.execute({
          toolCallId: "connections-get",
          name: "connections.get",
          arguments: { connectionIds: ["connection-1"], fields: ["id", "routeNodeId"] },
        }),
      ).toMatchObject({
        status: "noop",
        data: { total: 1, items: [{ id: "connection-1", routeNodeId: "route-1" }] },
      });

      expect(
        executor.execute({
          toolCallId: "clarify",
          name: "nodes.find",
          arguments: {
            query: { name: "Pump", nameMatch: "exact" },
            resolveTarget: true,
          },
        }),
      ).toMatchObject({ status: "needs_clarification" });
      expect(harness.highlightRequests).toHaveLength(1);
      expect(harness.port.getSnapshot().selectedNodeIds).toEqual([]);

      expect(() =>
        executor.execute({
          toolCallId: "unknown",
          name: "nodes.unknown",
          arguments: {},
        } as unknown as AgentEditorToolCall),
      ).toThrow();
    });

    it("executes the complete catalog v4 mutation surface with stable revisions and one batch", () => {
      const harness = options.createHarness();
      const executor = createEditorToolExecutor({ port: harness.port });
      const batchId = "contract-batch";
      const revision = () => harness.port.getSnapshot().documentRevision;

      expect(
        executor.execute({
          toolCallId: "select",
          name: "selection.set",
          arguments: { targetIds: ["node-1"], expectedRevision: revision() },
        }),
      ).toMatchObject({ status: "changed" });
      expect(
        executor.execute(
          {
            toolCallId: "create",
            name: "nodes.create",
            arguments: {
              materialType: "rect",
              worldPosition: { x: 400, y: 200 },
              expectedRevision: revision(),
              fencingToken: 1,
            },
          },
          { batchId },
        ),
      ).toMatchObject({ status: "changed" });
      expect(
        executor.execute(
          {
            toolCallId: "pipe",
            name: "pipes.create",
            arguments: {
              points: [
                { x: 0, y: 0 },
                { x: 100, y: 0 },
              ],
              expectedRevision: revision(),
              fencingToken: 1,
            },
          },
          { batchId },
        ),
      ).toMatchObject({ status: "changed" });
      expect(
        executor.execute(
          {
            toolCallId: "duplicate",
            name: "nodes.duplicate",
            arguments: {
              targetIds: ["node-1"],
              expectedRevision: revision(),
              fencingToken: 1,
            },
          },
          { batchId },
        ),
      ).toMatchObject({ status: "changed" });

      const targetedCalls: Array<(documentRevision: number) => AgentEditorToolCall> = [
        (documentRevision) => ({
          toolCallId: "move",
          name: "nodes.move",
          arguments: {
            targetIds: ["node-1"],
            delta: { x: 10, y: 5 },
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "transform",
          name: "nodes.transform",
          arguments: {
            targetIds: ["node-1"],
            transform: { rotation: 15 },
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "reorder",
          name: "nodes.reorder",
          arguments: {
            targetIds: ["node-1"],
            kind: "front",
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "align",
          name: "nodes.align",
          arguments: {
            targetIds: ["node-1", "node-2"],
            kind: "left",
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "distribute",
          name: "nodes.distribute",
          arguments: {
            targetIds: ["node-1", "node-2", "text-1"],
            kind: "hspace",
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "name",
          name: "nodes.set_name",
          arguments: {
            targetIds: ["node-1"],
            name: "Primary Pump",
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "text",
          name: "nodes.set_text",
          arguments: {
            targetIds: ["text-1"],
            text: "Overview",
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "appearance",
          name: "nodes.set_appearance",
          arguments: {
            targetIds: ["node-1"],
            appearance: { fill: "#123456" },
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
        (documentRevision) => ({
          toolCallId: "visibility",
          name: "nodes.set_visibility",
          arguments: {
            targetIds: ["node-1"],
            visible: false,
            expectedRevision: documentRevision,
            fencingToken: 1,
          },
        }),
      ];
      for (const createCall of targetedCalls) {
        expect(executor.execute(createCall(revision()), { batchId })).toMatchObject({
          status: "changed",
        });
      }

      expect(
        executor.execute(
          {
            toolCallId: "canvas-update",
            name: "canvas.update_settings",
            arguments: {
              settings: { backgroundColor: "#101828", snapping: { enabled: true } },
              expectedRevision: revision(),
              fencingToken: 1,
            },
          },
          { batchId },
        ),
      ).toMatchObject({ status: "changed" });
      expect(
        executor.execute(
          {
            toolCallId: "delete",
            name: "nodes.delete",
            arguments: {
              targetIds: ["node-2"],
              expectedRevision: revision(),
              fencingToken: 1,
            },
          },
          { batchId },
        ),
      ).toMatchObject({ status: "changed" });
      expect(executor.canUndoBatch?.(batchId)).toBe(true);
    });

    it("rejects stale targets and navigates only the current resolved history target", () => {
      const harness = options.createHarness();
      const executor = createEditorToolExecutor({ port: harness.port });
      const revision = harness.port.getSnapshot().documentRevision;

      expect(
        executor.execute(
          {
            toolCallId: "stale-move",
            name: "nodes.move",
            arguments: {
              targetIds: ["node-1"],
              delta: { x: 1, y: 1 },
              expectedRevision: revision + 1,
              fencingToken: 1,
            },
          },
          { batchId: "stale" },
        ),
      ).toMatchObject({ status: "revision_conflict" });

      executor.execute(
        {
          toolCallId: "prepare-history",
          name: "nodes.set_name",
          arguments: {
            targetIds: ["node-1"],
            name: "Renamed",
            expectedRevision: revision,
            fencingToken: 1,
          },
        },
        { batchId: "history-source" },
      );
      const undoTarget = harness.port.getSnapshot().history.undoTarget;
      expect(undoTarget).not.toBeNull();
      expect(
        executor.execute(
          {
            toolCallId: "undo",
            name: "history.undo",
            arguments: {
              target: undoTarget!,
              expectedRevision: harness.port.getSnapshot().documentRevision,
              fencingToken: 1,
            },
          },
          { batchId: "history-navigation" },
        ),
      ).toMatchObject({ status: "changed" });
      const redoTarget = harness.port.getSnapshot().history.redoTarget;
      expect(redoTarget).not.toBeNull();
      expect(
        executor.execute(
          {
            toolCallId: "redo",
            name: "history.redo",
            arguments: {
              target: redoTarget!,
              expectedRevision: harness.port.getSnapshot().documentRevision,
              fencingToken: 1,
            },
          },
          { batchId: "history-navigation" },
        ),
      ).toMatchObject({ status: "changed" });
    });

    it("creates topology through the real HeadlessEditor boundary and supports batch undo", () => {
      const harness = options.createHarness();
      const executor = createEditorToolExecutor({ port: harness.port });
      const batchId = "topology-create-batch";
      const beforeRevision = harness.port.getSnapshot().documentRevision;

      const result = executor.execute(
        {
          toolCallId: "topology-create",
          name: "connections.create",
          arguments: {
            source: { nodeId: "node-1", portId: "author-outlet" },
            target: { nodeId: "node-2", portId: "material-inlet" },
            routeMode: "free",
            expectedRevision: beforeRevision,
            fencingToken: 1,
          },
        },
        { batchId },
      );

      expect(result).toMatchObject({
        status: "changed",
        data: {
          previousDocumentRevision: beforeRevision,
          documentRevision: beforeRevision + 1,
          affectedNodeIds: expect.arrayContaining(["node-1", "node-2"]),
          affectedConnectionIds: [expect.any(String)],
          affectedRouteNodeIds: [expect.any(String)],
        },
      });
      expect(harness.port.getSnapshot().topologicalConnections).toHaveLength(1);
      expect(executor.canUndoBatch?.(batchId)).toBe(true);
      expect(executor.undoBatch?.(batchId)).toBe(true);
      expect(harness.port.getSnapshot().topologicalConnections).toEqual([]);
    });

    it("creates a pump, tee, and two-tank branch atomically through HeadlessEditor", () => {
      const harness = options.createHarness({ includeTopologyBranchTargets: true });
      const executor = createEditorToolExecutor({ port: harness.port });
      const batchId = "topology-branch-batch";
      const beforeRevision = harness.port.getSnapshot().documentRevision;

      const result = executor.execute(
        {
          toolCallId: "topology-branch",
          name: "connections.create_branch",
          arguments: {
            fittingMaterialType: "process_tee",
            worldPosition: { x: 140, y: 100 },
            connections: [
              {
                source: { kind: "external", nodeId: "pump", portId: "discharge" },
                target: { kind: "fitting", portId: "inlet" },
              },
              {
                source: { kind: "fitting", portId: "outlet-a" },
                target: { kind: "external", nodeId: "tank-a", portId: "inlet" },
              },
              {
                source: { kind: "fitting", portId: "outlet-b" },
                target: { kind: "external", nodeId: "tank-b", portId: "inlet" },
              },
            ],
            expectedRevision: beforeRevision,
            fencingToken: 1,
          },
        },
        { batchId },
      );

      expect(result).toMatchObject({
        status: "changed",
        data: {
          previousDocumentRevision: beforeRevision,
          documentRevision: beforeRevision + 1,
          fittingNodeId: expect.any(String),
          connectionIds: [expect.any(String), expect.any(String), expect.any(String)],
          routeNodeIds: [expect.any(String), expect.any(String), expect.any(String)],
          affectedConnectionIds: [expect.any(String), expect.any(String), expect.any(String)],
          affectedRouteNodeIds: [expect.any(String), expect.any(String), expect.any(String)],
        },
      });
      expect(harness.port.getSnapshot().topologicalConnections).toHaveLength(3);
      expect(executor.canUndoBatch?.(batchId)).toBe(true);
      expect(executor.undoBatch?.(batchId)).toBe(true);
      expect(harness.port.getSnapshot().topologicalConnections).toEqual([]);
      expect(
        harness.port
          .getSnapshot()
          .nodes.map((node) => node.id)
          .sort(),
      ).toEqual(["pump", "tank-a", "tank-b"]);
    });

    it("rejects a missing fitting material without changing the branch document", () => {
      const harness = options.createHarness({ includeTopologyBranchTargets: true });
      const executor = createEditorToolExecutor({ port: harness.port });
      const beforeRevision = harness.port.getSnapshot().documentRevision;
      const beforeDocument = harness.port.exportDocument();

      expect(
        executor.execute(
          {
            toolCallId: "topology-branch-missing-material",
            name: "connections.create_branch",
            arguments: {
              fittingMaterialType: "missing-tee",
              worldPosition: { x: 140, y: 100 },
              connections: [
                {
                  source: { kind: "external", nodeId: "pump", portId: "discharge" },
                  target: { kind: "fitting", portId: "inlet" },
                },
                {
                  source: { kind: "fitting", portId: "outlet-a" },
                  target: { kind: "external", nodeId: "tank-a", portId: "inlet" },
                },
              ],
              expectedRevision: beforeRevision,
              fencingToken: 1,
            },
          },
          { batchId: "topology-branch-missing-material-batch" },
        ),
      ).toMatchObject({
        status: "failed",
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "fitting_material_not_found",
            details: { fittingMaterialType: "missing-tee" },
          },
        },
      });
      expect(harness.port.getSnapshot().documentRevision).toBe(beforeRevision);
      expect(harness.port.exportDocument()).toEqual(beforeDocument);
      expect(executor.canUndoBatch?.("topology-branch-missing-material-batch")).toBe(false);
    });

    it("reroutes an existing connection without changing its topology identity or endpoints", () => {
      const harness = options.createHarness({ includeObservedTopology: true });
      const executor = createEditorToolExecutor({ port: harness.port });
      const beforeRevision = harness.port.getSnapshot().documentRevision;
      const beforeConnection = harness.port.getSnapshot().topologicalConnections?.[0];

      expect(
        executor.execute(
          {
            toolCallId: "topology-reroute",
            name: "connections.reroute",
            arguments: {
              connectionId: "connection-1",
              routeMode: "orthogonal",
              expectedRevision: beforeRevision,
              fencingToken: 1,
            },
          },
          { batchId: "topology-reroute-batch" },
        ),
      ).toMatchObject({
        status: "changed",
        data: {
          previousDocumentRevision: beforeRevision,
          documentRevision: beforeRevision + 1,
          affectedConnectionIds: ["connection-1"],
          affectedRouteNodeIds: ["route-1"],
        },
      });
      expect(harness.port.getSnapshot().topologicalConnections?.[0]).toMatchObject({
        id: beforeConnection?.id,
        source: beforeConnection?.source,
        target: beforeConnection?.target,
        routeNodeId: beforeConnection?.routeNodeId,
        routeMode: "orthogonal",
      });
    });

    it("reconnects one endpoint and route intent atomically through HeadlessEditor", () => {
      const harness = options.createHarness({
        includeObservedTopology: true,
        includeTopologyMutationTargets: true,
      });
      const executor = createEditorToolExecutor({ port: harness.port });
      const beforeRevision = harness.port.getSnapshot().documentRevision;

      expect(
        executor.execute(
          {
            toolCallId: "topology-reconnect",
            name: "connections.reconnect",
            arguments: {
              connectionId: "connection-1",
              endpoint: "target",
              replacement: { nodeId: "node-3", portId: "replacement-inlet" },
              routeMode: "orthogonal",
              waypoints: [{ worldPosition: { x: 225, y: 100 } }],
              expectedRevision: beforeRevision,
              fencingToken: 1,
            },
          },
          { batchId: "topology-reconnect-batch" },
        ),
      ).toMatchObject({
        status: "changed",
        data: {
          previousDocumentRevision: beforeRevision,
          documentRevision: beforeRevision + 1,
          affectedConnectionIds: ["connection-1"],
          affectedRouteNodeIds: ["route-1"],
        },
      });
      expect(harness.port.getSnapshot().topologicalConnections?.[0]).toMatchObject({
        id: "connection-1",
        source: { nodeId: "node-1", portId: "author-outlet" },
        target: { nodeId: "node-3", portId: "replacement-inlet" },
        routeNodeId: "route-1",
        routeMode: "orthogonal",
        waypoints: [
          {
            waypointId: "topology-reconnect:waypoint:1",
            worldPosition: { x: 225, y: 100 },
          },
        ],
      });
    });

    it("promotes a resolved visual pipe atomically and restores it with batch undo", () => {
      const harness = options.createHarness({ includeTopologyMutationTargets: true });
      const executor = createEditorToolExecutor({ port: harness.port });
      const batchId = "topology-promote-batch";
      const beforeRevision = harness.port.getSnapshot().documentRevision;

      expect(
        executor.execute(
          {
            toolCallId: "topology-promote",
            name: "connections.promote",
            arguments: {
              visualPipeNodeId: "visual-pipe",
              source: { nodeId: "node-1", portId: "author-outlet" },
              target: { nodeId: "node-2", portId: "material-inlet" },
              expectedRevision: beforeRevision,
              fencingToken: 1,
            },
          },
          { batchId },
        ),
      ).toMatchObject({
        status: "changed",
        data: {
          previousDocumentRevision: beforeRevision,
          documentRevision: beforeRevision + 1,
          affectedNodeIds: expect.arrayContaining(["visual-pipe", "node-1", "node-2"]),
          affectedConnectionIds: [expect.any(String)],
          affectedRouteNodeIds: [expect.any(String)],
        },
      });
      expect(harness.port.getSnapshot().nodes.some((node) => node.id === "visual-pipe")).toBe(
        false,
      );
      expect(harness.port.getSnapshot().topologicalConnections).toHaveLength(1);

      expect(executor.undoBatch?.(batchId)).toBe(true);
      expect(harness.port.getSnapshot().nodes.some((node) => node.id === "visual-pipe")).toBe(true);
      expect(harness.port.getSnapshot().topologicalConnections).toEqual([]);
    });

    it("keeps topology unchanged for stale, occupied, and missing write targets", () => {
      const harness = options.createHarness({ includeObservedTopology: true });
      const executor = createEditorToolExecutor({ port: harness.port });
      const beforeRevision = harness.port.getSnapshot().documentRevision;
      const beforeDocument = harness.port.exportDocument();

      expect(
        executor.execute(
          {
            toolCallId: "topology-stale",
            name: "connections.reroute",
            arguments: {
              connectionId: "connection-1",
              expectedRevision: beforeRevision + 1,
              fencingToken: 1,
            },
          },
          { batchId: "topology-failure-batch" },
        ),
      ).toMatchObject({
        status: "revision_conflict",
        data: { error: { code: "stale_revision", details: {} } },
      });
      expect(
        executor.execute(
          {
            toolCallId: "topology-occupied",
            name: "connections.create",
            arguments: {
              source: { nodeId: "node-1", portId: "author-outlet" },
              target: { nodeId: "node-2", portId: "material-inlet" },
              expectedRevision: beforeRevision,
              fencingToken: 1,
            },
          },
          { batchId: "topology-failure-batch" },
        ),
      ).toMatchObject({
        status: "failed",
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "port_occupied",
            details: {
              endpoint: "source",
              nodeId: "node-1",
              portId: "author-outlet",
              occupiedByConnectionId: "connection-1",
            },
          },
        },
      });
      expect(
        executor.execute(
          {
            toolCallId: "topology-missing",
            name: "connections.reroute",
            arguments: {
              connectionId: "missing-connection",
              expectedRevision: beforeRevision,
              fencingToken: 1,
            },
          },
          { batchId: "topology-failure-batch" },
        ),
      ).toMatchObject({
        status: "failed",
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "connection_not_found",
            details: { connectionId: "missing-connection" },
          },
        },
      });
      expect(harness.port.getSnapshot().documentRevision).toBe(beforeRevision);
      expect(harness.port.exportDocument()).toEqual(beforeDocument);
      expect(executor.canUndoBatch?.("topology-failure-batch")).toBe(false);
    });

    it("exposes sanitized underlay metadata without src and preserves underlay across canvas.update_settings", () => {
      const noUnderlayHarness = options.createHarness();
      const noUnderlayExecutor = createEditorToolExecutor({ port: noUnderlayHarness.port });
      expect(noUnderlayHarness.port.getSnapshot().canvas).not.toHaveProperty("underlay");
      expect(
        noUnderlayExecutor.execute({
          toolCallId: "summary-no-underlay",
          name: "workspace.get_summary",
          arguments: {},
        }),
      ).toMatchObject({ status: "noop", data: { underlay: null } });
      expect(
        noUnderlayExecutor.execute({
          toolCallId: "settings-no-underlay",
          name: "canvas.get_settings",
          arguments: { fields: ["underlay"] },
        }),
      ).toMatchObject({ status: "noop", data: { settings: { underlay: null } } });

      const secretSrc = "data:application/pdf;base64,SENSITIVE_FLOORPLAN_PAYLOAD";
      const harness = options.createHarness({
        underlay: {
          src: secretSrc,
          page: 3,
          width: 1123,
          height: 794,
          visible: false,
          opacity: 0.6,
          fileName: "floor-3-secret.pdf",
        },
      });
      const executor = createEditorToolExecutor({ port: harness.port });
      const initialExportedUnderlay = structuredClone(
        readExportedCanvasUnderlay(harness.port.exportDocument()),
      );
      expect(initialExportedUnderlay).toMatchObject({
        kind: "pdf",
        src: secretSrc,
        page: 3,
        width: 1123,
        height: 794,
        visible: false,
        opacity: 0.6,
        fileName: "floor-3-secret.pdf",
      });

      const snapshot = harness.port.getSnapshot();
      expect(snapshot.canvas.underlay).toEqual({
        kind: "pdf",
        width: 1123,
        height: 794,
        page: 3,
        visible: false,
      });
      expect(JSON.stringify(snapshot.canvas)).not.toContain("src");
      expect(JSON.stringify(snapshot.canvas)).not.toContain(secretSrc);
      expect(JSON.stringify(snapshot.canvas)).not.toContain("floor-3-secret.pdf");

      const summary = executor.execute({
        toolCallId: "summary-with-underlay",
        name: "workspace.get_summary",
        arguments: {},
      });
      expect(summary).toMatchObject({
        status: "noop",
        summary: expect.stringContaining("隐藏"),
        data: {
          documentRevision: snapshot.documentRevision,
          underlay: {
            kind: "pdf",
            width: 1123,
            height: 794,
            page: 3,
            visible: false,
          },
        },
      });
      expect(JSON.stringify(summary)).not.toContain("src");
      expect(JSON.stringify(summary)).not.toContain(secretSrc);

      const settings = executor.execute({
        toolCallId: "settings-with-underlay",
        name: "canvas.get_settings",
        arguments: {},
      });
      expect(settings).toMatchObject({
        status: "noop",
        data: {
          documentRevision: snapshot.documentRevision,
          settings: {
            underlay: {
              kind: "pdf",
              width: 1123,
              height: 794,
              page: 3,
              visible: false,
            },
          },
        },
      });
      expect(JSON.stringify(settings)).not.toContain("src");
      expect(JSON.stringify(settings)).not.toContain(secretSrc);

      const batchId = "underlay-preserve-batch";
      const updateResult = executor.execute(
        {
          toolCallId: "update-canvas-keep-underlay",
          name: "canvas.update_settings",
          arguments: {
            settings: {
              fixedSize: { width: 2400, height: 1600 },
              backgroundColor: "#0f172a",
              grid: { enabled: false, size: 32, color: "#334155", opacity: 0.25, strokeWidth: 2 },
              snapping: { enabled: true },
            },
            expectedRevision: harness.port.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId },
      );
      expect(updateResult).toMatchObject({ status: "changed" });
      expect(readExportedCanvasUnderlay(harness.port.exportDocument())).toEqual(
        initialExportedUnderlay,
      );
      expect(
        executor.execute({
          toolCallId: "settings-after-resize",
          name: "canvas.get_settings",
          arguments: {},
        }),
      ).toMatchObject({
        status: "noop",
        data: {
          settings: {
            sizeMode: "fixed",
            fixedSize: { width: 2400, height: 1600 },
            backgroundColor: "#0f172a",
            grid: { enabled: false, size: 32, color: "#334155", opacity: 0.25, strokeWidth: 2 },
            snapping: { enabled: true },
            underlay: {
              kind: "pdf",
              width: 1123,
              height: 794,
              page: 3,
              visible: false,
            },
          },
        },
      });

      const revisionBeforeRejected = harness.port.getSnapshot().documentRevision;
      const docBeforeRejected = harness.port.exportDocument();
      expect(() =>
        executor.execute(
          {
            toolCallId: "reject-underlay-mutation",
            name: "canvas.update_settings",
            arguments: {
              settings: {
                underlay: { visible: true },
              },
              expectedRevision: revisionBeforeRejected,
              fencingToken: 1,
            },
          } as unknown as AgentEditorToolCall,
          { batchId },
        ),
      ).toThrowError(/Agent editor tool call/);
      expect(harness.port.getSnapshot().documentRevision).toBe(revisionBeforeRejected);
      expect(harness.port.exportDocument()).toEqual(docBeforeRejected);

      expect(executor.undoBatch?.(batchId)).toBe(true);
      expect(readExportedCanvasUnderlay(harness.port.exportDocument())).toEqual(
        initialExportedUnderlay,
      );
    });

    it("supports the catalog v5 read-only motion inspection surface without writes or credential leaks", () => {
      const harness = options.createHarness();
      if (!harness.port.motion) {
        throw new Error(
          `${options.name} EditorToolPort must implement port.motion for catalog v5.`,
        );
      }
      const executor = createEditorToolExecutor({ port: harness.port });
      const revisionBefore = harness.port.getSnapshot().documentRevision;

      const clarification = executor.execute({
        toolCallId: "motion-clarify",
        name: "motion.inspect",
        arguments: { query: { name: "Pump" } },
      });
      expect(clarification).toMatchObject({
        name: "motion.inspect",
        status: "needs_clarification",
        data: {
          documentRevision: revisionBefore,
          candidates: [
            expect.objectContaining({ targetId: "node-1" }),
            expect.objectContaining({ targetId: "node-2" }),
          ],
        },
      });
      expect(harness.highlightRequests.length).toBeGreaterThan(0);

      const inspected = executor.execute({
        toolCallId: "motion-inspect-node-1",
        name: "motion.inspect",
        arguments: { targetId: "node-1" },
      });
      expect(inspected).toMatchObject({
        name: "motion.inspect",
        status: "noop",
        data: {
          documentRevision: revisionBefore,
          resolvedTarget: { id: "node-1" },
          parts: expect.arrayContaining([
            expect.objectContaining({ kind: "body", available: true }),
          ]),
        },
      });

      const rules = executor.execute({
        toolCallId: "motion-rules",
        name: "motion.rules.find",
        arguments: {},
      });
      expect(rules).toMatchObject({
        name: "motion.rules.find",
        status: "noop",
        data: { documentRevision: revisionBefore },
      });

      const fields = executor.execute({
        toolCallId: "motion-fields",
        name: "motion.fields.list",
        arguments: { targetId: "node-1", includeConnections: true },
      });
      expect(fields).toMatchObject({
        name: "motion.fields.list",
        status: "noop",
        data: { documentRevision: revisionBefore },
      });
      expect(JSON.stringify(fields)).not.toContain("credentialRef");

      const templates = executor.execute({
        toolCallId: "motion-templates",
        name: "motion.templates.list",
        arguments: {},
      });
      expect(templates).toMatchObject({
        name: "motion.templates.list",
        status: "noop",
        data: { documentRevision: revisionBefore },
      });

      expect(harness.port.getSnapshot().documentRevision).toBe(revisionBefore);
    });

    it("supports catalog v6 single-item motion mutation and batch undo on rect nodes", () => {
      const harness = options.createHarness();
      const executor = createEditorToolExecutor({ port: harness.port });
      const startRevision = harness.port.getSnapshot().documentRevision;

      const createdNode = executor.execute(
        {
          toolCallId: "motion-rect-node",
          name: "nodes.create",
          arguments: {
            materialType: "rect",
            worldPosition: { x: 260, y: 120 },
            expectedRevision: startRevision,
            fencingToken: 1,
          },
        },
        { batchId: "motion-setup-batch" },
      );
      expect(createdNode.status).toBe("changed");
      const rectId =
        harness.port.getSnapshot().nodes.find((node) => node.type === "rect")?.id ?? "";
      expect(rectId).toBeTruthy();

      const batchId = "motion-edit-contract-batch";
      const baseRevision = harness.port.getSnapshot().documentRevision;
      const created = executor.execute(
        {
          toolCallId: "motion-rot-create",
          name: "motion.rotation.set",
          arguments: {
            targetId: rectId,
            operation: "create",
            rule: {
              enabled: true,
              direction: "clockwise",
              rpm: 24,
              pivotX: 50,
              pivotY: 50,
            },
            expectedRevision: baseRevision,
            fencingToken: 1,
          },
        },
        { batchId },
      );
      expect(created).toMatchObject({
        name: "motion.rotation.set",
        status: "changed",
        data: {
          previousDocumentRevision: baseRevision,
          documentRevision: baseRevision + 1,
          targetId: rectId,
          ruleKind: "rotation",
        },
      });

      const updated = executor.execute(
        {
          toolCallId: "motion-rot-update",
          name: "motion.rotation.set",
          arguments: {
            targetId: rectId,
            operation: "update",
            rule: { rpm: 48, direction: "counterclockwise" },
            expectedRevision: baseRevision + 1,
            fencingToken: 1,
          },
        },
        { batchId },
      );
      expect(updated).toMatchObject({
        name: "motion.rotation.set",
        status: "changed",
        data: {
          previousDocumentRevision: baseRevision + 1,
          documentRevision: baseRevision + 2,
          targetId: rectId,
          ruleKind: "rotation",
        },
      });

      const deleted = executor.execute(
        {
          toolCallId: "motion-rot-delete",
          name: "motion.rule.delete",
          arguments: {
            targetId: rectId,
            ruleKind: "rotation",
            expectedRevision: baseRevision + 2,
            fencingToken: 1,
          },
        },
        { batchId },
      );
      expect(deleted).toMatchObject({
        name: "motion.rule.delete",
        status: "changed",
        data: {
          previousDocumentRevision: baseRevision + 2,
          documentRevision: baseRevision + 3,
          targetId: rectId,
          ruleKind: "rotation",
        },
      });

      expect(executor.canUndoBatch?.(batchId)).toBe(true);
      expect(executor.undoBatch?.(batchId)).toBe(true);
      expect(executor.canUndoBatch?.(batchId)).toBe(false);
      const undoneNode = harness.port.getSnapshot().nodes.find((node) => node.id === rectId);
      expect(undoneNode).toBeDefined();
      expect((undoneNode as { motion?: unknown }).motion).toBeUndefined();
    });

    it("supports catalog v7 custom preset save, batch preview, batch apply, and batch undo across shells", () => {
      const harness = options.createHarness();
      const executor = createEditorToolExecutor({ port: harness.port });
      const rev = () => harness.port.getSnapshot().documentRevision;

      // Create two rect nodes (source + target)
      for (let i = 0; i < 2; i += 1) {
        expect(
          executor.execute(
            {
              toolCallId: `v7-rect-${i}`,
              name: "nodes.create",
              arguments: {
                materialType: "rect",
                worldPosition: { x: 260 + i * 120, y: 120 },
                expectedRevision: rev(),
                fencingToken: 1,
              },
            },
            { batchId: "v7-setup" },
          ).status,
        ).toBe("changed");
      }
      const rects = harness.port.getSnapshot().nodes.filter((node) => node.type === "rect");
      expect(rects.length).toBeGreaterThanOrEqual(2);
      const [sourceRect, targetRect] = rects;

      expect(
        executor.execute(
          {
            toolCallId: "v7-src-rot",
            name: "motion.rotation.set",
            arguments: {
              targetId: sourceRect!.id,
              operation: "create",
              rule: {
                enabled: true,
                direction: "clockwise",
                rpm: 18,
                pivotX: 50,
                pivotY: 50,
              },
              expectedRevision: rev(),
              fencingToken: 1,
            },
          },
          { batchId: "v7-setup" },
        ).status,
      ).toBe("changed");

      const batchId = "v7-batch-contract";
      const beforeBatchRev = rev();
      const saved = executor.execute(
        {
          toolCallId: "v7-preset-save",
          name: "motion.preset.save",
          arguments: {
            sourceNodeId: sourceRect!.id,
            name: "契约自定义预设",
            kind: "preset",
            expectedRevision: beforeBatchRev,
            fencingToken: 1,
          },
        },
        { batchId },
      );
      expect(saved).toMatchObject({
        name: "motion.preset.save",
        status: "changed",
        data: {
          previousDocumentRevision: beforeBatchRev,
          documentRevision: beforeBatchRev + 1,
          sourceNodeId: sourceRect!.id,
          name: "契约自定义预设",
          kind: "preset",
          templateRef: null,
        },
      });
      const entryId = (saved.data as { entryId: string }).entryId;

      const preview = executor.execute({
        toolCallId: "v7-batch-preview",
        name: "motion.batch.preview",
        arguments: {
          source: { kind: "library", entryId },
          targetIds: [targetRect!.id],
          mode: "adapt",
          merge: "append",
        },
      });
      expect(preview).toMatchObject({
        name: "motion.batch.preview",
        status: "noop",
        data: {
          documentRevision: beforeBatchRev + 1,
          counts: { requested: 1, compatible: 1, needsRepair: 0 },
          compatibleTargetIds: [targetRect!.id],
          needsRepairTargetIds: [],
        },
      });

      const applied = executor.execute(
        {
          toolCallId: "v7-batch-apply",
          name: "motion.batch.apply",
          arguments: {
            source: { kind: "library", entryId },
            targetIds: [targetRect!.id],
            mode: "adapt",
            merge: "append",
            expectedRevision: rev(),
            fencingToken: 1,
          },
        },
        { batchId },
      );
      expect(applied).toMatchObject({
        name: "motion.batch.apply",
        status: "changed",
        data: {
          appliedTargetIds: [targetRect!.id],
          appliedCount: 1,
          sourceKind: "library",
          entryId,
        },
      });

      expect(executor.canUndoBatch?.(batchId)).toBe(true);
      expect(executor.undoBatch?.(batchId)).toBe(true);
      expect(executor.canUndoBatch?.(batchId)).toBe(false);
    });

    it("supports read-only motion.audit without mutating revision or selection", () => {
      const harness = options.createHarness();
      const executor = createEditorToolExecutor({ port: harness.port });
      const beforeRevision = harness.port.getSnapshot().documentRevision;
      const beforeSelected = [...harness.port.getSnapshot().selectedNodeIds];

      const result = executor.execute({
        toolCallId: "contract-motion-audit",
        name: "motion.audit",
        arguments: { limit: 50 },
      });
      expect(result).toMatchObject({
        name: "motion.audit",
        status: "noop",
        data: {
          documentRevision: beforeRevision,
          publishCheck: { policyModified: false },
          privacy: { credentialsIncluded: false },
          readOnlyAudit: {
            mutatedDocument: false,
            modifiedPublishPolicy: false,
            repairRequiresWriteTool: true,
          },
        },
      });
      expect(harness.port.getSnapshot().documentRevision).toBe(beforeRevision);
      expect(harness.port.getSnapshot().selectedNodeIds).toEqual(beforeSelected);
    });
  });
}
