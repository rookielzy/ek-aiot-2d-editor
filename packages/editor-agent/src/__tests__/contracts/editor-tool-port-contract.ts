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
  }): EditorToolPortContractHarness<TDocument>;
}

export function defineEditorToolPortContract<TDocument>(
  options: EditorToolPortContractOptions<TDocument>,
): void {
  describe(`${options.name} EditorToolPort contract`, () => {
    it("supports the bounded catalog v3 read and clarification surface", () => {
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

    it("executes the complete catalog v3 mutation surface with stable revisions and one batch", () => {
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
  });
}
