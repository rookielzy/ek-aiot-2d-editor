import { describe, expect, it, vi } from "vitest";

import { issueDocumentCommand } from "../commandIssuer";
import { CommandManager, type CommandManagerTaskMetadata } from "../commandManager";
import type { DocumentChangeEvent } from "../types";
import { buildDocument, issueGridSizeCommand } from "./command-manager.fixtures";

describe("CommandManager task transactions", () => {
  it("commits multiple changed commands as one undoable history entry", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const initialDocument = manager.getSnapshot().document;

    const started = manager.beginTask({ taskId: "task-1" });
    expect(started.status).toBe("started");
    if (started.status !== "started") throw new Error("Expected task to start");

    expect(manager.executeInTask(started.task, issueGridSizeCommand(30))).toEqual({
      status: "changed",
    });
    expect(manager.executeInTask(started.task, issueGridSizeCommand(36))).toEqual({
      status: "changed",
    });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 2,
      canUndo: false,
      canRedo: false,
    });

    expect(manager.commitTask(started.task)).toEqual({
      status: "committed",
      commandCount: 2,
      documentChanged: true,
    });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 2,
      canUndo: true,
      canRedo: false,
    });
    expect(now).toHaveBeenCalledTimes(1);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document).toBe(initialDocument);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(36);
  });

  it("rolls back the document revision and both sides of existing history", () => {
    const manager = new CommandManager(buildDocument());
    manager.execute(issueGridSizeCommand(30));
    manager.execute(issueGridSizeCommand(32));
    manager.undo();
    const beforeTask = manager.getSnapshot();
    const events: DocumentChangeEvent[] = [];
    manager.subscribeDocumentChanges((event) => events.push(event));

    const started = manager.beginTask({ taskId: "task-rollback" });
    if (started.status !== "started") throw new Error("Expected task to start");
    manager.executeInTask(started.task, issueGridSizeCommand(40));
    manager.executeInTask(started.task, issueGridSizeCommand(50));
    events.length = 0;

    expect(manager.rollbackTask(started.task, "cancelled")).toEqual({
      status: "rolled-back",
      commandCount: 2,
      documentChanged: true,
      reason: "cancelled",
    });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: beforeTask.documentRevision,
      canUndo: true,
      canRedo: true,
    });
    expect(manager.getSnapshot().document).toBe(beforeTask.document);
    expect(events).toEqual([
      {
        kind: "task",
        operation: "rollback",
        taskId: "task-rollback",
        reason: "cancelled",
        revision: beforeTask.documentRevision,
        document: beforeTask.document,
      },
    ]);

    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(32);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(30);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("rolls back immediately after a task command fails and never runs later commands", () => {
    const manager = new CommandManager(buildDocument());
    const beforeTask = manager.getSnapshot();
    const events: DocumentChangeEvent[] = [];
    manager.subscribeDocumentChanges((event) => events.push(event));
    const started = manager.beginTask({ taskId: "task-failure" });
    if (started.status !== "started") throw new Error("Expected task to start");

    expect(manager.executeInTask(started.task, issueGridSizeCommand(30))).toEqual({
      status: "changed",
    });
    const failed = issueDocumentCommand({ type: "canvas.fail" }, {}, () => {
      throw new Error("expected failure");
    });
    expect(manager.executeInTask(started.task, failed)).toMatchObject({
      status: "failed",
      reason: "execution-error",
    });
    expect(manager.getSnapshot().document).toBe(beforeTask.document);
    expect(manager.getSnapshot().documentRevision).toBe(beforeTask.documentRevision);
    expect(events.map((event) => event.kind)).toEqual(["command", "task"]);
    expect(events[1]).toMatchObject({
      kind: "task",
      operation: "rollback",
      reason: "command-failed",
    });

    const laterExecutor = vi.fn();
    expect(
      manager.executeInTask(started.task, issueGridSizeCommand(40, undefined, laterExecutor)),
    ).toMatchObject({ status: "failed", reason: "invalid-task" });
    expect(laterExecutor).not.toHaveBeenCalled();
    expect(manager.commitTask(started.task)).toMatchObject({
      status: "failed",
      reason: "invalid-task",
    });
    expect(manager.rollbackTask(started.task, "command-failed")).toMatchObject({
      status: "failed",
      reason: "invalid-task",
    });
  });

  it("rejects every external document mutation while a task is active", () => {
    const manager = new CommandManager(buildDocument());
    manager.execute(issueGridSizeCommand(30));
    manager.execute(issueGridSizeCommand(32));
    manager.undo();
    const beforeTask = manager.getSnapshot();
    const started = manager.beginTask({ taskId: "task-lock" });
    if (started.status !== "started") throw new Error("Expected task to start");

    expect(manager.beginTask({ taskId: "task-other" })).toMatchObject({
      status: "failed",
      reason: "task-active",
    });
    expect(manager.execute(issueGridSizeCommand(40))).toMatchObject({
      status: "failed",
      reason: "task-active",
    });
    expect(manager.undo()).toMatchObject({ status: "failed", reason: "task-active" });
    expect(manager.redo()).toMatchObject({ status: "failed", reason: "task-active" });
    expect(
      manager.resetDocument(buildDocument(48), {
        lifecycleType: "replace",
        reason: "host-import",
      }),
    ).toMatchObject({ status: "failed", reason: "task-active" });
    expect(manager.getSnapshot()).not.toBe(beforeTask);
    expect(manager.getSnapshot()).toMatchObject({
      document: beforeTask.document,
      documentRevision: beforeTask.documentRevision,
      canUndo: false,
      canRedo: false,
    });

    expect(manager.rollbackTask(started.task, "cancelled")).toEqual({
      status: "rolled-back",
      commandCount: 0,
      documentChanged: false,
      reason: "cancelled",
    });
    expect(manager.getSnapshot()).toMatchObject({ canUndo: true, canRedo: true });
  });

  it("rejects malformed metadata, rollback reasons, and foreign or stale handles", () => {
    const manager = new CommandManager(buildDocument());
    expect(manager.beginTask(null as unknown as CommandManagerTaskMetadata)).toMatchObject({
      status: "failed",
      reason: "invalid-metadata",
    });
    const throwingMetadata = new Proxy(
      { taskId: "hidden" },
      {
        get() {
          throw new Error("untrusted getter");
        },
      },
    );
    expect(manager.beginTask(throwingMetadata)).toMatchObject({
      status: "failed",
      reason: "invalid-metadata",
    });

    const started = manager.beginTask({ taskId: "owned-task" });
    if (started.status !== "started") throw new Error("Expected task to start");
    const otherManager = new CommandManager(buildDocument());
    const foreign = otherManager.beginTask({ taskId: "foreign-task" });
    if (foreign.status !== "started") throw new Error("Expected foreign task to start");

    expect(manager.executeInTask(foreign.task, issueGridSizeCommand(30))).toMatchObject({
      status: "failed",
      reason: "invalid-task",
    });
    expect(manager.rollbackTask(started.task, "unknown" as never)).toMatchObject({
      status: "failed",
      reason: "invalid-reason",
    });
    expect(manager.commitTask(started.task)).toEqual({
      status: "committed",
      commandCount: 0,
      documentChanged: false,
    });

    expect(manager.commitTask(started.task)).toMatchObject({
      status: "failed",
      reason: "invalid-task",
    });
    expect(manager.rollbackTask(started.task, "cancelled")).toMatchObject({
      status: "failed",
      reason: "invalid-task",
    });
  });

  it("preserves the pre-task merge chain when task-local session changes break merging", () => {
    const now = vi.fn<() => number>().mockReturnValueOnce(100).mockReturnValueOnce(101);
    const manager = new CommandManager(buildDocument(), { now });
    const merge = {
      type: "canvas.resize-grid",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    } as const;
    manager.execute(issueGridSizeCommand(30, merge));
    const started = manager.beginTask({ taskId: "task-merge" });
    if (started.status !== "started") throw new Error("Expected task to start");

    manager.breakMerge();
    expect(manager.rollbackTask(started.task, "cancelled")).toMatchObject({
      status: "rolled-back",
    });
    manager.execute(issueGridSizeCommand(32, merge));

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("keeps a task rollback-capable when commit preparation fails", () => {
    const manager = new CommandManager(buildDocument(), {
      now: () => {
        throw new Error("clock unavailable");
      },
    });
    const beforeTask = manager.getSnapshot();
    const started = manager.beginTask({ taskId: "task-commit-failure" });
    if (started.status !== "started") throw new Error("Expected task to start");
    manager.executeInTask(started.task, issueGridSizeCommand(30));

    expect(manager.commitTask(started.task)).toMatchObject({
      status: "failed",
      reason: "commit-error",
    });
    expect(manager.getSnapshot()).toMatchObject({ canUndo: false, canRedo: false });
    expect(manager.execute(issueGridSizeCommand(40))).toMatchObject({
      status: "failed",
      reason: "task-active",
    });

    expect(manager.rollbackTask(started.task, "execution-error")).toMatchObject({
      status: "rolled-back",
      commandCount: 1,
      documentChanged: true,
    });
    expect(manager.getSnapshot().document).toBe(beforeTask.document);
    expect(manager.getSnapshot().documentRevision).toBe(beforeTask.documentRevision);
  });
});
