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
        nodes: [],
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
      summary: "工作区包含 0 个节点，当前选择 0 个。",
      data: {
        documentRevision: 7,
        snapshotRevision: 11,
        nodeCount: 0,
        selectedCount: 0,
        materialCount: 0,
      },
    });
    expect(executeCommand).not.toHaveBeenCalled();
  });
});
