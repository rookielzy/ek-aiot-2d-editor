import { describe, expect, it } from "vitest";
import type { AgentEditorToolCall } from "@ek-aiot/agent-protocol";

import { createEditorToolExecutor } from "../../editor-tool-executor";
import type { AgentHighlightRequest, EditorToolPort } from "../../tool-port";

export interface EditorToolPortContractHarness<TDocument> {
  port: EditorToolPort<TDocument>;
  highlightRequests: readonly AgentHighlightRequest[];
}

export interface EditorToolPortContractOptions<TDocument> {
  name: string;
  createHarness(options?: {
    includeObservedTopology?: boolean;
    includeTopologyMutationTargets?: boolean;
    includeTopologyBranchTargets?: boolean;
  }): EditorToolPortContractHarness<TDocument>;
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
  });
}
