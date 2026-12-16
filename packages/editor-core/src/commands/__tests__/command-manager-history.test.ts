import { describe, expect, it, vi } from "vitest";

import type { EditorDocument } from "../../types/schema";
import { issueDocumentCommand } from "../commandIssuer";
import { CommandManager } from "../commandManager";
import type { CommandManagerNavigationResult } from "../commandManager";
import { HISTORY_LIMIT } from "../history";
import type { DocumentCommand } from "../types";
import {
  buildDataConnection,
  buildDocument,
  buildNode,
  issueGridSizeCommand,
} from "./command-manager.fixtures";
import { expectAllReachableContainersFrozen } from "./testAssertions";

describe("CommandManager merge and navigation", () => {
  const mergeMetadata = {
    type: "canvas.resize-grid",
    merge: { group: "canvas-grid", targetKey: "canvas" },
  } as const;

  it("只对当前摘要中的已解析历史目标执行批次 undo/redo", () => {
    const manager = new CommandManager(buildDocument());
    const history = { batchId: "batch-resolved", source: "agent" } as const;
    manager.execute(issueGridSizeCommand(25, { type: "canvas.batch-first" }), { history });
    manager.execute(issueGridSizeCommand(26, { type: "canvas.batch-second" }), { history });

    const undoTarget = manager.getResolvedHistoryTargets().undoTarget;
    expect(undoTarget).toEqual({
      kind: "batch",
      id: "batch-resolved",
      commandType: "canvas.batch-second",
    });
    expect(manager.getResolvedHistoryTargets().redoTarget).toBeNull();

    const beforeRejected = manager.getSnapshot();
    expect(manager.undoResolved({ ...undoTarget!, id: "another-batch" })).toEqual({
      status: "no-op",
    });
    expect(manager.getSnapshot()).toBe(beforeRejected);

    expect(manager.undoResolved(undoTarget!)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    const redoTarget = manager.getResolvedHistoryTargets().redoTarget;
    expect(redoTarget).toEqual({
      kind: "batch",
      id: "batch-resolved",
      commandType: "canvas.batch-first",
    });

    expect(manager.redoResolved(redoTarget!)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(26);
  });

  it("普通历史项使用稳定 entry 目标且新增历史会使旧目标失效", () => {
    const manager = new CommandManager(buildDocument());
    manager.execute(issueGridSizeCommand(25, { type: "canvas.first" }));
    const firstTarget = manager.getResolvedHistoryTargets().undoTarget;

    expect(firstTarget).toMatchObject({ kind: "entry", commandType: "canvas.first" });
    expect(firstTarget?.id).toMatch(/^history-\d+$/);
    expect(manager.getResolvedHistoryTargets().undoTarget).toEqual(firstTarget);

    manager.execute(issueGridSizeCommand(26, { type: "canvas.second" }));
    const beforeRejected = manager.getSnapshot();
    expect(manager.undoResolved(firstTarget!)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(beforeRejected);
  });

  it("连续同批次 changed 条目位于顶部时按新到旧的正常历史顺序整批撤销", () => {
    const manager = new CommandManager(buildDocument());
    const commandTypes: string[] = [];
    manager.subscribeDocumentChanges((event) => {
      if (event.kind === "command" && event.operation === "undo") {
        commandTypes.push(event.commandType);
      }
    });
    const history = { batchId: "batch-1", source: "agent" } as const;

    manager.execute(issueGridSizeCommand(25, { type: "canvas.batch-first" }), { history });
    manager.execute(issueGridSizeCommand(26, { type: "canvas.batch-second" }), { history });

    expect(manager.canUndoBatch("batch-1")).toBe(true);
    expect(manager.undoBatch("batch-1")).toEqual({ status: "changed" });
    expect(commandTypes).toEqual(["canvas.batch-second", "canvas.batch-first"]);
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 4,
      canUndo: false,
      canRedo: true,
    });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.canUndoBatch("batch-1")).toBe(false);
  });

  it("failed/no-op 不影响批次入口，后续人工 changed 永久使旧批次入口失效", () => {
    const manager = new CommandManager(buildDocument(), { now: () => 100 });
    const history = { batchId: "batch-1", source: "agent" } as const;
    manager.execute(issueGridSizeCommand(25, mergeMetadata), { history });

    expect(manager.execute(issueGridSizeCommand(25))).toEqual({ status: "no-op" });
    expect(manager.execute({ type: "forged" } as unknown as DocumentCommand)).toMatchObject({
      status: "failed",
    });
    expect(manager.canUndoBatch("batch-1")).toBe(true);

    manager.execute(issueGridSizeCommand(26, mergeMetadata));
    const afterManual = manager.getSnapshot();
    expect(manager.canUndoBatch("batch-1")).toBe(false);
    expect(manager.undoBatch("batch-1")).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(afterManual);
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(26);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    expect(manager.canUndoBatch("batch-1")).toBe(false);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("其他 Agent 批次使旧批次失效，撤销新批次后也不重新启用旧批次", () => {
    const manager = new CommandManager(buildDocument());
    const firstBatch = { batchId: "batch-1", source: "agent" } as const;
    const secondBatch = { batchId: "batch-2", source: "agent" } as const;

    manager.execute(issueGridSizeCommand(25, { type: "canvas.first-batch" }), {
      history: firstBatch,
    });
    manager.execute(issueGridSizeCommand(26, { type: "canvas.second-batch" }), {
      history: secondBatch,
    });

    expect(manager.canUndoBatch("batch-1")).toBe(false);
    expect(manager.canUndoBatch("batch-2")).toBe(true);
    expect(manager.undoBatch("batch-1")).toEqual({ status: "no-op" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(26);

    expect(manager.undoBatch("batch-2")).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    expect(manager.canUndoBatch("batch-1")).toBe(false);
  });

  it("同一批次内的历史合并保持首个 before 与最新 after", () => {
    const manager = new CommandManager(buildDocument(), { now: () => 100 });
    const history = { batchId: "batch-1", source: "agent" } as const;

    manager.execute(issueGridSizeCommand(25, mergeMetadata), { history });
    manager.execute(issueGridSizeCommand(26, mergeMetadata), { history });

    expect(manager.undoBatch("batch-1")).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 3,
      canUndo: false,
      canRedo: true,
    });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(26);
  });

  it("在 executor 运行前拒绝无效的批次历史元数据", () => {
    const manager = new CommandManager(buildDocument());
    const before = manager.getSnapshot();
    const executor = vi.fn((draft: EditorDocument) => {
      draft.canvas.grid.size = 25;
      return {};
    });
    const command = issueDocumentCommand({ type: "canvas.agent" }, {}, executor);

    expect(
      manager.execute(command, {
        history: { batchId: " ", source: "agent" },
      }),
    ).toMatchObject({ status: "failed", reason: "invalid-command" });
    expect(executor).not.toHaveBeenCalled();
    expect(manager.getSnapshot()).toBe(before);
  });

  it("批次起点被 history limit 淘汰后不允许部分批次撤销", () => {
    const manager = new CommandManager(buildDocument());
    const history = { batchId: "batch-over-limit", source: "agent" } as const;

    for (let index = 0; index <= HISTORY_LIMIT; index += 1) {
      manager.execute(issueGridSizeCommand(25 + index, { type: `canvas.batch-${String(index)}` }), {
        history,
      });
    }

    const beforeUndo = manager.getSnapshot();
    expect(manager.canUndoBatch("batch-over-limit")).toBe(false);
    expect(manager.undoBatch("batch-over-limit")).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(beforeUndo);
  });

  it("在 0、1、800ms 闭区间精确合并，保留 first before、latest after 和逐次 revision", () => {
    const now = vi
      .fn<() => number>()
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(101)
      .mockReturnValueOnce(901);
    const manager = new CommandManager(buildDocument(), { now });
    const initialDocument = manager.getSnapshot().document;
    let latestCommittedDocument = initialDocument;

    for (const [index, size] of [25, 26, 27, 28].entries()) {
      expect(manager.execute(issueGridSizeCommand(size, mergeMetadata))).toEqual({
        status: "changed",
      });
      expect(manager.getSnapshot().documentRevision).toBe(index + 1);
      latestCommittedDocument = manager.getSnapshot().document;
    }

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 5,
      canUndo: false,
      canRedo: true,
    });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.getSnapshot().document).toBe(initialDocument);

    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 6,
      canUndo: true,
      canRedo: false,
    });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(28);
    expect(manager.getSnapshot().document).toBe(latestCommittedDocument);
    expect(now).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["elapsed 801", 100, 901, mergeMetadata, mergeMetadata],
    ["negative elapsed", 100, 99, mergeMetadata, mergeMetadata],
    ["different type", 100, 101, mergeMetadata, { ...mergeMetadata, type: "canvas.other-type" }],
    [
      "different group",
      100,
      101,
      mergeMetadata,
      { ...mergeMetadata, merge: { ...mergeMetadata.merge, group: "other-group" } },
    ],
    [
      "different target",
      100,
      101,
      mergeMetadata,
      { ...mergeMetadata, merge: { ...mergeMetadata.merge, targetKey: "other-target" } },
    ],
    ["absent descriptor", 100, 101, mergeMetadata, { type: mergeMetadata.type }],
  ])("%s 会建立新的 history entry", (_label, firstAt, secondAt, first, second) => {
    const now = vi.fn<() => number>().mockReturnValueOnce(firstAt).mockReturnValueOnce(secondAt);
    const manager = new CommandManager(buildDocument(), { now });

    expect(manager.execute(issueGridSizeCommand(25, first))).toEqual({ status: "changed" });
    expect(manager.execute(issueGridSizeCommand(26, second))).toEqual({ status: "changed" });

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("intervening changed command 和 breakMerge 各自中断 merge chain", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });

    manager.execute(issueGridSizeCommand(25, mergeMetadata));
    manager.execute(issueGridSizeCommand(26, { type: "canvas.unrelated" }));
    manager.execute(issueGridSizeCommand(27, mergeMetadata));
    manager.breakMerge();
    manager.breakMerge();
    manager.execute(issueGridSizeCommand(28, mergeMetadata));

    for (const expected of [27, 26, 25, 24]) {
      expect(manager.undo()).toEqual({ status: "changed" });
      expect(manager.getSnapshot().document.canvas.grid.size).toBe(expected);
    }
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("targetKey 只按 issuer 字符串比较，不重排或解释 target IDs", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const first = {
      type: mergeMetadata.type,
      merge: { group: mergeMetadata.merge.group, targetKey: "node-a,node-b" },
    } as const;
    const reordered = {
      type: mergeMetadata.type,
      merge: { group: mergeMetadata.merge.group, targetKey: "node-b,node-a" },
    } as const;

    manager.execute(issueGridSizeCommand(25, first));
    manager.execute(issueGridSizeCommand(26, reordered));
    manager.execute(issueGridSizeCommand(27, reordered));

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("failure/no-op 不读取 clock、不刷新 anchor，且 redo future 只被 changed branch 清空", () => {
    const now = vi
      .fn<() => number>()
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(101)
      .mockReturnValueOnce(900);
    const manager = new CommandManager(buildDocument(), { now });
    manager.execute(issueGridSizeCommand(25, mergeMetadata));
    manager.execute(issueGridSizeCommand(26, { type: "canvas.unmerged" }));
    manager.undo();
    const withFuture = manager.getSnapshot();

    const forgedResult = manager.execute({ type: "forged" } as unknown as DocumentCommand);
    expect(forgedResult).toMatchObject({ status: "failed", reason: "invalid-command" });
    expect(manager.getSnapshot()).toBe(withFuture);

    const executorFailure = issueDocumentCommand(mergeMetadata, {}, () => {
      throw new Error("expected failure");
    });
    expect(manager.execute(executorFailure)).toMatchObject({
      status: "failed",
      reason: "execution-error",
    });
    expect(manager.getSnapshot()).toBe(withFuture);

    const invalidDocument = issueDocumentCommand(mergeMetadata, {}, (draft) => {
      draft.canvas = undefined as never;
      return {};
    });
    expect(manager.execute(invalidDocument)).toMatchObject({
      status: "failed",
      reason: "invalid-document",
    });
    expect(manager.getSnapshot()).toBe(withFuture);

    expect(manager.execute(issueGridSizeCommand(25, mergeMetadata))).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(withFuture);
    expect(manager.getSnapshot().canRedo).toBe(true);
    expect(now).toHaveBeenCalledTimes(2);

    expect(manager.execute(issueGridSizeCommand(27, mergeMetadata))).toEqual({
      status: "changed",
    });
    expect(now).toHaveBeenCalledTimes(3);
    expect(manager.getSnapshot()).toMatchObject({ canUndo: true, canRedo: false });
    expect(manager.redo()).toEqual({ status: "no-op" });
  });

  it("failure/no-op 不刷新 merge timestamp", () => {
    const now = vi.fn<() => number>().mockReturnValueOnce(100).mockReturnValueOnce(900);
    const manager = new CommandManager(buildDocument(), { now });
    manager.execute(issueGridSizeCommand(25, mergeMetadata));

    const failed = issueDocumentCommand(mergeMetadata, {}, () => {
      throw new Error("expected failure");
    });
    expect(manager.execute(failed)).toMatchObject({ status: "failed" });
    expect(manager.execute(issueGridSizeCommand(25, mergeMetadata))).toEqual({ status: "no-op" });
    manager.execute(issueGridSizeCommand(26, mergeMetadata));

    expect(now).toHaveBeenCalledTimes(2);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("history 保留最新 50 条，limit 上 merge 不淘汰、新 entry 只淘汰最旧一条", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });

    for (let index = 0; index < HISTORY_LIMIT - 1; index += 1) {
      manager.execute(
        issueGridSizeCommand(25 + index, { type: `canvas.unmerged-${String(index)}` }),
      );
    }
    manager.execute(issueGridSizeCommand(74, mergeMetadata));
    manager.execute(issueGridSizeCommand(75, mergeMetadata));

    let undoCount = 0;
    while (manager.undo().status === "changed") undoCount += 1;
    expect(undoCount).toBe(HISTORY_LIMIT);
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);

    while (manager.redo().status === "changed") {
      // Restore the latest merged state before testing one-entry eviction.
    }
    manager.execute(issueGridSizeCommand(76, { type: "canvas.new-entry" }));

    undoCount = 0;
    while (manager.undo().status === "changed") undoCount += 1;
    expect(undoCount).toBe(HISTORY_LIMIT);
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
  });

  it("undo/redo 以 snapshot 恢复完整 canvas/nodes/dataSources，并复用同一 ledger entry", () => {
    const initial = buildDocument();
    initial.nodes = [buildNode("initial")];
    initial.dataSources.connections["conn-initial"] = buildDataConnection("conn-initial");
    const manager = new CommandManager(initial);
    const initialSnapshot = structuredClone(manager.getSnapshot().document);
    const executor = vi.fn((draft: EditorDocument) => {
      draft.canvas.backgroundColor = "#123456";
      draft.canvas.grid.size = 48;
      draft.nodes = [buildNode("changed")];
      draft.dataSources = {
        connections: { "conn-changed": buildDataConnection("conn-changed") },
        bindings: {},
      };
      return {};
    });
    const command = issueDocumentCommand({ type: "document.replace-all" }, {}, executor);

    expect(manager.execute(command)).toEqual({ status: "changed" });
    const changedSnapshot = structuredClone(manager.getSnapshot().document);
    expect(executor).toHaveBeenCalledTimes(1);

    const undoResult = manager.undo();
    expect(undoResult).toEqual({ status: "changed" });
    expect(Object.isFrozen(undoResult)).toBe(true);
    expect(manager.getSnapshot().document).toEqual(initialSnapshot);
    expectAllReachableContainersFrozen(manager.getSnapshot().document);

    const redoResult = manager.redo();
    expect(redoResult).toEqual({ status: "changed" });
    expect(Object.isFrozen(redoResult)).toBe(true);
    expect(manager.getSnapshot().document).toEqual(changedSnapshot);
    expectAllReachableContainersFrozen(manager.getSnapshot().document);
    expect(executor).toHaveBeenCalledTimes(1);
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 3,
      canUndo: true,
      canRedo: false,
    });
  });

  it("empty navigation 是 frozen no-op，复用 exact snapshot 且不读取 clock", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const before = manager.getSnapshot();

    const undoResult = manager.undo();
    const redoResult = manager.redo();

    expect(undoResult).toEqual({ status: "no-op" });
    expect(redoResult).toEqual({ status: "no-op" });
    expect(Object.isFrozen(undoResult)).toBe(true);
    expect(Object.isFrozen(redoResult)).toBe(true);
    expect(manager.getSnapshot()).toBe(before);
    expect(now).not.toHaveBeenCalled();
  });

  it("undo/redo 清除 merge，partial redo 保持 LIFO，changed branch 清空 future", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    manager.execute(issueGridSizeCommand(25, mergeMetadata));
    manager.execute(issueGridSizeCommand(26, { type: "canvas.second" }));
    manager.execute(issueGridSizeCommand(27, { type: "canvas.third" }));

    manager.undo();
    manager.undo();
    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    manager.redo();
    manager.redo();
    expect(manager.getSnapshot()).toMatchObject({ canUndo: true, canRedo: true });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(26);

    manager.execute(issueGridSizeCommand(40, mergeMetadata));
    expect(manager.getSnapshot()).toMatchObject({ canUndo: true, canRedo: false });
    expect(manager.redo()).toEqual({ status: "no-op" });
    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(26);
    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("undo/redo 后相同 metadata 和时间也创建新 chain", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    manager.execute(issueGridSizeCommand(25, mergeMetadata));
    manager.undo();
    manager.redo();
    manager.execute(issueGridSizeCommand(26, mergeMetadata));

    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("任意数量 undo/redo 都不重放 executor", () => {
    const executor = vi.fn((draft: EditorDocument) => {
      draft.canvas.grid.size = 30;
      return {};
    });
    const command = issueDocumentCommand({ type: "canvas.count-execution" }, {}, executor);
    const manager = new CommandManager(buildDocument());
    manager.execute(command);

    for (let index = 0; index < 5; index += 1) {
      expect(manager.undo()).toEqual({ status: "changed" });
      expect(manager.redo()).toEqual({ status: "changed" });
    }
    expect(executor).toHaveBeenCalledTimes(1);
  });

  it("nested undo/redo 返回 frozen reentrant，外层 execute 仍提交", () => {
    const manager = new CommandManager(buildDocument());
    let undoResult: CommandManagerNavigationResult | undefined;
    let redoResult: CommandManagerNavigationResult | undefined;
    const command = issueGridSizeCommand(30, { type: "canvas.outer" }, () => {
      undoResult = manager.undo();
      redoResult = manager.redo();
    });

    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(undoResult).toMatchObject({ status: "failed", reason: "reentrant" });
    expect(redoResult).toMatchObject({ status: "failed", reason: "reentrant" });
    expect(Object.isFrozen(undoResult)).toBe(true);
    expect(Object.isFrozen(redoResult)).toBe(true);
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(30);
  });

  it("breakMerge 始终可用且幂等；changed execute preparation 中的请求原子建立新 chain", () => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    manager.execute(issueGridSizeCommand(25, mergeMetadata));
    const beforeBreak = manager.getSnapshot();

    expect(manager.breakMerge()).toBeUndefined();
    expect(manager.breakMerge()).toBeUndefined();
    expect(manager.getSnapshot()).toBe(beforeBreak);
    expect(now).toHaveBeenCalledTimes(1);

    manager.execute(
      issueGridSizeCommand(26, mergeMetadata, () => {
        expect(manager.breakMerge()).toBeUndefined();
      }),
    );
    manager.execute(issueGridSizeCommand(27, mergeMetadata));

    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    manager.undo();
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });
});
