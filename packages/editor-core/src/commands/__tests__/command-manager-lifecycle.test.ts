import { describe, expect, it, vi } from "vitest";

import type { EditorDocument } from "../../types/schema";
import { CommandManager } from "../commandManager";
import type {
  CommandManagerListenerError,
  CommandManagerNavigationResult,
  CommandManagerSnapshot,
} from "../commandManager";
import type { DocumentChangeEvent, DocumentCommand } from "../types";
import { buildDocument, buildNode, issueGridSizeCommand } from "./command-manager.fixtures";
import { expectAllReachableContainersFrozen } from "./testAssertions";

describe("CommandManager lifecycle events and subscriptions", () => {
  it("changed execute/undo/redo 按 document 再 snapshot 的顺序发布 committed frozen state", () => {
    const manager = new CommandManager(buildDocument());
    const events: DocumentChangeEvent[] = [];
    const snapshots: CommandManagerSnapshot[] = [];
    const order: string[] = [];

    manager.subscribeDocumentChanges((event) => {
      events.push(event);
      snapshots.push(manager.getSnapshot());
      order.push(`document:${event.kind === "lifecycle" ? event.lifecycleType : event.operation}`);
    });
    manager.subscribe(() => {
      snapshots.push(manager.getSnapshot());
      order.push("snapshot");
    });

    expect(manager.execute(issueGridSizeCommand(30, { type: "canvas.notify" }))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });

    expect(order).toEqual([
      "document:execute",
      "snapshot",
      "document:undo",
      "snapshot",
      "document:redo",
      "snapshot",
    ]);
    expect(events).toHaveLength(3);
    expect(events.map((event) => event.kind === "command" && event.operation)).toEqual([
      "execute",
      "undo",
      "redo",
    ]);
    expect(events.map((event) => event.revision)).toEqual([1, 2, 3]);
    for (const [index, event] of events.entries()) {
      expect(event).toMatchObject({ kind: "command", commandType: "canvas.notify" });
      expect(event.document).toBe(snapshots[index * 2]?.document);
      expect(event.revision).toBe(snapshots[index * 2]?.documentRevision);
      expectAllReachableContainersFrozen(event);
    }
  });

  it("changed/equal reset 精确处理 revision、history、event 与 snapshot wrapper", () => {
    const manager = new CommandManager(buildDocument());
    const events: DocumentChangeEvent[] = [];
    const invalidations = vi.fn();
    manager.subscribeDocumentChanges((event) => events.push(event));
    manager.subscribe(invalidations);

    manager.execute(issueGridSizeCommand(30, { type: "canvas.seed-first" }));
    manager.execute(issueGridSizeCommand(31, { type: "canvas.seed-second" }));
    manager.undo();
    expect(manager.getSnapshot()).toMatchObject({ canUndo: true, canRedo: true });
    events.length = 0;
    invalidations.mockClear();

    const replacement = buildDocument(40);
    const changed = manager.resetDocument(replacement, {
      lifecycleType: "replace",
      reason: "host-loaded-project",
    });
    expect(changed).toEqual({ status: "applied", documentChanged: true });
    expect(Object.isFrozen(changed)).toBe(true);
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 4,
      canUndo: false,
      canRedo: false,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      kind: "lifecycle",
      lifecycleType: "replace",
      reason: "host-loaded-project",
      revision: 4,
      document: manager.getSnapshot().document,
    });
    expectAllReachableContainersFrozen(events[0]);
    expect(invalidations).toHaveBeenCalledTimes(1);

    const resetMerge = {
      type: "canvas.after-reset",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    } as const;
    manager.execute(issueGridSizeCommand(41, resetMerge));
    events.length = 0;
    invalidations.mockClear();
    const beforeEqual = manager.getSnapshot();
    const equal = manager.resetDocument(structuredClone(beforeEqual.document) as EditorDocument, {
      lifecycleType: "reset",
      reason: "host-reaffirmed-project",
    });
    const afterEqual = manager.getSnapshot();

    expect(equal).toEqual({ status: "applied", documentChanged: false });
    expect(Object.isFrozen(equal)).toBe(true);
    expect(afterEqual).not.toBe(beforeEqual);
    expect(afterEqual.document).toBe(beforeEqual.document);
    expect(afterEqual).toMatchObject({
      documentRevision: beforeEqual.documentRevision,
      canUndo: false,
      canRedo: false,
    });
    expect(events).toHaveLength(0);
    expect(invalidations).toHaveBeenCalledTimes(1);
    expect(manager.undo()).toEqual({ status: "no-op" });

    events.length = 0;
    invalidations.mockClear();
    const beforeEmptyEqual = manager.getSnapshot();
    expect(
      manager.resetDocument(structuredClone(beforeEmptyEqual.document) as EditorDocument, {
        lifecycleType: "reset",
        reason: "explicit-empty-reset",
      }),
    ).toEqual({ status: "applied", documentChanged: false });
    expect(manager.getSnapshot()).not.toBe(beforeEmptyEqual);
    expect(manager.getSnapshot().document).toBe(beforeEmptyEqual.document);
    expect(events).toHaveLength(0);
    expect(invalidations).toHaveBeenCalledTimes(1);

    expect(manager.execute(issueGridSizeCommand(42, resetMerge))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(41);
  });

  it("invalid reset 与 runtime-invalid lifecycle metadata 原子失败且不通知", () => {
    const manager = new CommandManager(buildDocument());
    manager.execute(issueGridSizeCommand(30, { type: "canvas.seed" }));
    manager.undo();
    const eventListener = vi.fn();
    const snapshotListener = vi.fn();
    manager.subscribeDocumentChanges(eventListener);
    manager.subscribe(snapshotListener);

    const beforeInvalidDocument = manager.getSnapshot();
    const invalidDocument = buildDocument();
    invalidDocument.canvas = undefined as never;
    const invalidDocumentResult = manager.resetDocument(invalidDocument, {
      lifecycleType: "reset",
      reason: "invalid-document",
    });
    expect(invalidDocumentResult).toMatchObject({
      status: "failed",
      reason: "invalid-document",
      message: expect.stringContaining("canvas"),
    });
    expect(Object.isFrozen(invalidDocumentResult)).toBe(true);
    expect(manager.getSnapshot()).toBe(beforeInvalidDocument);

    const beforeInvalidMetadata = manager.getSnapshot();
    const lifecycleReads = { lifecycleType: 0, reason: 0 };
    const invalidOptions = new Proxy(
      { lifecycleType: "reload", reason: 42 },
      {
        get(target, property, receiver) {
          if (property === "lifecycleType" || property === "reason") lifecycleReads[property] += 1;
          return Reflect.get(target, property, receiver);
        },
      },
    );
    const invalidMetadataResult = manager.resetDocument(
      buildDocument(48),
      invalidOptions as unknown as Parameters<CommandManager["resetDocument"]>[1],
    );
    expect(invalidMetadataResult).toEqual({
      status: "failed",
      reason: "invalid-document",
      message: expect.any(String),
    });
    expect(lifecycleReads).toEqual({ lifecycleType: 1, reason: 1 });
    expect(manager.getSnapshot()).toBe(beforeInvalidMetadata);
    expect(eventListener).not.toHaveBeenCalled();
    expect(snapshotListener).not.toHaveBeenCalled();
    expect(manager.redo()).toEqual({ status: "changed" });
  });

  it("invalid reset 保留 merge anchor，后续 eligible execute 仍合并到原 entry", () => {
    const manager = new CommandManager(buildDocument(), { now: () => 100 });
    const merge = {
      type: "canvas.invalid-reset-merge",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    } as const;
    manager.execute(issueGridSizeCommand(30, merge));
    const before = manager.getSnapshot();
    const invalid = buildDocument();
    invalid.nodes = [buildNode("same"), buildNode("same")];

    expect(
      manager.resetDocument(invalid, {
        lifecycleType: "reset",
        reason: "invalid-must-preserve-merge",
      }),
    ).toMatchObject({ status: "failed", reason: "invalid-document" });
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.execute(issueGridSizeCommand(31, merge))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("reset metadata getter 调用 breakMerge 后抛错仍保留旧 anchor", () => {
    const merge = {
      type: "canvas.throwing-reset-metadata",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    } as const;
    const manager = new CommandManager(buildDocument(), { now: () => 100 });
    expect(manager.execute(issueGridSizeCommand(30, merge))).toEqual({ status: "changed" });
    const before = manager.getSnapshot();
    const throwingOptions = new Proxy(
      { lifecycleType: "reset" as const, reason: "unreachable" },
      {
        get() {
          manager.breakMerge();
          throw new Error("reset metadata getter failed after requesting a merge break");
        },
      },
    );

    expect(manager.resetDocument(buildDocument(40), throwingOptions)).toEqual({
      status: "failed",
      reason: "invalid-document",
      message: expect.any(String),
    });
    expect(manager.getSnapshot()).toBe(before);

    expect(manager.execute(issueGridSizeCommand(31, merge))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("failed/no-op execute 与 empty navigation 不发布任一 channel", () => {
    const manager = new CommandManager(buildDocument());
    const eventListener = vi.fn();
    const snapshotListener = vi.fn();
    manager.subscribeDocumentChanges(eventListener);
    manager.subscribe(snapshotListener);

    expect(manager.execute({ type: "forged" } as unknown as DocumentCommand)).toMatchObject({
      status: "failed",
    });
    expect(manager.execute(issueGridSizeCommand(24))).toEqual({ status: "no-op" });
    expect(manager.undo()).toEqual({ status: "no-op" });
    expect(manager.redo()).toEqual({ status: "no-op" });
    expect(eventListener).not.toHaveBeenCalled();
    expect(snapshotListener).not.toHaveBeenCalled();
  });

  it("首个 callback 前复制两个 listener sets，订阅变化只影响下一次 operation", () => {
    const manager = new CommandManager(buildDocument());
    const calls: string[] = [];
    const lateDocument = vi.fn(() => calls.push("document:late"));
    const oldDocument = vi.fn(() => calls.push("document:old"));
    const lateSnapshot = vi.fn(() => calls.push("snapshot:late"));
    const oldSnapshot = vi.fn(() => calls.push("snapshot:old"));
    let unsubscribeOldDocument: () => void = () => undefined;
    let unsubscribeOldSnapshot: () => void = () => undefined;

    manager.subscribeDocumentChanges(() => {
      calls.push("document:first");
      unsubscribeOldDocument();
      unsubscribeOldDocument();
      manager.subscribeDocumentChanges(lateDocument);
      unsubscribeOldSnapshot();
      manager.subscribe(lateSnapshot);
    });
    unsubscribeOldDocument = manager.subscribeDocumentChanges(oldDocument);
    manager.subscribe(() => calls.push("snapshot:first"));
    unsubscribeOldSnapshot = manager.subscribe(oldSnapshot);

    manager.execute(issueGridSizeCommand(30, { type: "canvas.first" }));
    expect(calls).toEqual(["document:first", "document:old", "snapshot:first", "snapshot:old"]);

    calls.length = 0;
    manager.execute(issueGridSizeCommand(31, { type: "canvas.second" }));
    expect(calls).toEqual(["document:first", "document:late", "snapshot:first", "snapshot:late"]);
  });

  it("listener errors 隔离并报告 frozen diagnostic，observer failure 不改变结果", () => {
    const diagnostics: CommandManagerListenerError[] = [];
    let observerNestedResult: CommandManagerNavigationResult | undefined;
    const onListenerError = vi.fn((diagnostic: CommandManagerListenerError) => {
      diagnostics.push(diagnostic);
      observerNestedResult = manager.undo();
      throw new Error("observer failure must be swallowed");
    });
    const manager = new CommandManager(buildDocument(), { onListenerError });
    const laterDocument = vi.fn(() => {
      expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    });
    const laterSnapshot = vi.fn();
    const throwingMessage = new Error("hidden original message");
    Object.defineProperty(throwingMessage, "message", {
      get: () => {
        throw new Error("hidden message getter");
      },
    });
    const proxyError = new Proxy(new Error("hidden proxy message"), {
      getPrototypeOf: () => {
        throw new Error("hidden proxy trap");
      },
    });

    manager.subscribeDocumentChanges(() => {
      throw new Error("document listener failed");
    });
    manager.subscribeDocumentChanges(laterDocument);
    manager.subscribe(() => {
      throw throwingMessage;
    });
    manager.subscribe(() => {
      throw proxyError;
    });
    manager.subscribe(() => {
      throw "hidden non-error value";
    });
    manager.subscribe(laterSnapshot);

    const result = manager.execute(issueGridSizeCommand(30, { type: "canvas.errors" }));

    expect(result).toEqual({ status: "changed" });
    expect(laterDocument).toHaveBeenCalledTimes(1);
    expect(laterSnapshot).toHaveBeenCalledTimes(1);
    expect(observerNestedResult).toMatchObject({ status: "failed", reason: "reentrant" });
    expect(diagnostics).toEqual([
      {
        channel: "document-change",
        operation: "execute",
        message: "document listener failed",
      },
      {
        channel: "snapshot-invalidation",
        operation: "execute",
        message: expect.any(String),
      },
      {
        channel: "snapshot-invalidation",
        operation: "execute",
        message: expect.any(String),
      },
      {
        channel: "snapshot-invalidation",
        operation: "execute",
        message: expect.any(String),
      },
    ]);
    for (const diagnostic of diagnostics.slice(1)) {
      expect(diagnostic.message).toBe("Listener threw an unavailable error");
      expect(diagnostic.message).not.toContain("hidden");
    }
    expect(onListenerError).toHaveBeenCalledTimes(4);
    for (const diagnostic of diagnostics) expectAllReachableContainersFrozen(diagnostic);
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
  });

  it("document 与 snapshot listener 中所有 mutation 均 reentrant，breakMerge 仍可中断新 anchor", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const nestedResults: unknown[] = [];
    const nestedCommand = issueGridSizeCommand(90, { type: "canvas.nested" });
    const captureNestedMutations = () => {
      nestedResults.push(manager.execute(nestedCommand));
      nestedResults.push(manager.undo());
      nestedResults.push(manager.redo());
      nestedResults.push(
        manager.resetDocument(buildDocument(80), {
          lifecycleType: "reset",
          reason: "nested",
        }),
      );
      expect(manager.breakMerge()).toBeUndefined();
    };
    manager.subscribeDocumentChanges(captureNestedMutations);
    manager.subscribe(captureNestedMutations);

    const merge = {
      type: "canvas.listener-break",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    } as const;
    expect(manager.execute(issueGridSizeCommand(30, merge))).toEqual({ status: "changed" });
    expect(nestedResults).toHaveLength(8);
    for (const nestedResult of nestedResults) {
      expect(nestedResult).toMatchObject({ status: "failed", reason: "reentrant" });
      expect(Object.isFrozen(nestedResult)).toBe(true);
    }
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(30);

    expect(manager.execute(issueGridSizeCommand(31, merge))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(30);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });
});
