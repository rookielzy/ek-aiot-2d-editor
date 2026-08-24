import { describe, expect, it, vi } from "vitest";

import {
  createEditorToolExecutor,
  type EditorToolCommandResult,
  type EditorToolPort,
} from "../index";

describe("shared EditorToolExecutor", () => {
  it("reads the workspace exclusively through a framework-neutral EditorToolPort", () => {
    const executeCommand = vi.fn<() => EditorToolCommandResult>(() => ({ status: "no-op" }));
    const port = {
      getSnapshot: () => ({
        documentRevision: 7,
        snapshotRevision: 11,
        nodes: [
          {
            id: "pump",
            type: "rect",
            name: "Pump",
            visual: {
              x: 10,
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
            connectionPorts: [
              {
                nodeId: "pump",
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
            businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
          },
        ],
        selectedNodeIds: [],
        materials: [],
        canvas: {
          sizeMode: "fit",
          fixedSize: { width: 1920, height: 1080 },
          backgroundColor: "#ffffff",
          grid: {
            enabled: true,
            size: 20,
            color: "#d1d5db",
            opacity: 0.5,
            strokeWidth: 1,
          },
        },
        snapping: { enabled: false },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      executeCommand,
      breakHistoryMerge: vi.fn(),
      exportDocument: () => ({ id: "document-1" }),
      restoreDocument: vi.fn(() => true),
      rollbackLatestBatchEntry: vi.fn(() => false),
      canUndoBatch: vi.fn(() => false),
      undoBatch: vi.fn(() => false),
      showHighlights: vi.fn(),
      clearHighlights: vi.fn(),
    } satisfies EditorToolPort<{ id: string }>;

    const executor = createEditorToolExecutor({ port });

    expect(
      executor.execute({
        toolCallId: "workspace-summary",
        name: "workspace.get_summary",
        arguments: {},
      }),
    ).toEqual({
      toolCallId: "workspace-summary",
      name: "workspace.get_summary",
      status: "noop",
      summary: "工作区包含 1 个节点，当前选择 0 个。",
      data: {
        documentRevision: 7,
        snapshotRevision: 11,
        nodeCount: 1,
        selectedCount: 0,
        materialCount: 0,
      },
    });
    expect(
      executor.execute({
        toolCallId: "port-observation",
        name: "nodes.get",
        arguments: { targetIds: ["pump"], fields: ["connectionPorts"] },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        items: [
          {
            connectionPorts: [
              {
                nodeId: "pump",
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
        ],
      },
    });
    expect(executeCommand).not.toHaveBeenCalled();
  });
});
