import { describe, expect, it, vi } from "vitest";

import type { EditorDocument } from "../../types/schema";
import { issueDocumentCommand } from "../commandIssuer";
import { CommandManager } from "../commandManager";
import type { DocumentCommand, DocumentCommandFailureReason } from "../types";
import { buildDocument, buildNode, issueGridSizeCommand } from "./command-manager.fixtures";
import { expectAllReachableContainersFrozen } from "./testAssertions";

describe("CommandManager execute", () => {
  it("原子提交 changed command，并隔离冻结 output、selection hint 和 snapshot", () => {
    const mutableIntent = { gridSize: 36 };
    const mutableOutput = { payload: { label: "before" } };
    const mutableNodeIds = ["node-1"];
    const outcomeReads = { output: 0, selectionHint: 0 };
    const now = vi.fn(() => 100);
    const command = issueDocumentCommand(
      { type: "canvas.set-grid-size" },
      mutableIntent,
      (draft, intent) => {
        draft.canvas.grid.size = intent.gridSize;
        return new Proxy(
          {
            output: mutableOutput,
            selectionHint: { kind: "replace" as const, nodeIds: mutableNodeIds },
          },
          {
            get(target, property, receiver) {
              if (property === "output" || property === "selectionHint") {
                outcomeReads[property] += 1;
              }
              return Reflect.get(target, property, receiver);
            },
          },
        );
      },
    );
    mutableIntent.gridSize = 99;

    const manager = new CommandManager(buildDocument(), { now });
    const before = manager.getSnapshot();
    const result = manager.execute(command);

    expect(result).toEqual({
      status: "changed",
      output: { payload: { label: "before" } },
      selectionHint: { kind: "replace", nodeIds: ["node-1"] },
    });
    expect(Object.isFrozen(result)).toBe(true);
    if (result.status !== "changed") throw new Error("Expected changed result");
    expectAllReachableContainersFrozen(result.output);
    expectAllReachableContainersFrozen(result.selectionHint);
    expect(outcomeReads).toEqual({ output: 1, selectionHint: 1 });
    expect(now).toHaveBeenCalledTimes(1);

    const after = manager.getSnapshot();
    expect(after).not.toBe(before);
    expect(after.document).not.toBe(before.document);
    expect(after).toMatchObject({ documentRevision: 1, canUndo: true, canRedo: false });
    expect(after.document.canvas.grid.size).toBe(36);
    expectAllReachableContainersFrozen(after);

    mutableOutput.payload.label = "after";
    mutableNodeIds[0] = "node-mutated";
    expect(Reflect.set(result, "status", "no-op")).toBe(false);
    expect(Reflect.set(result.output?.payload ?? {}, "label", "result-mutated")).toBe(false);
    expect(Reflect.set(result.selectionHint?.nodeIds ?? [], "0", "hint-mutated")).toBe(false);
    expect(Reflect.set(after.document.canvas.grid, "size", 999)).toBe(false);
    expect(result.output).toEqual({ payload: { label: "before" } });
    expect(result.selectionHint).toEqual({ kind: "replace", nodeIds: ["node-1"] });
    expect(manager.getSnapshot()).toBe(after);
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(36);
  });

  it("接受空 selection nodeIds 并返回冻结副本", () => {
    const manager = new CommandManager(buildDocument());
    const command = issueDocumentCommand({ type: "canvas.disable-grid" }, {}, (draft) => {
      draft.canvas.grid.enabled = false;
      return { selectionHint: { kind: "replace", nodeIds: [] } };
    });

    const result = manager.execute(command);

    expect(result).toEqual({
      status: "changed",
      selectionHint: { kind: "replace", nodeIds: [] },
    });
    if (result.status !== "changed") throw new Error("Expected changed result");
    expectAllReachableContainersFrozen(result.selectionHint);
  });

  it.each([
    ["plain object", { type: "canvas.set-grid-size" }],
    [
      "spread descriptor",
      (() => {
        const issued = issueDocumentCommand({ type: "canvas.set-grid-size" }, {}, () => ({}));
        return { ...issued };
      })(),
    ],
    [
      "prototype wrapper",
      (() => {
        const issued = issueDocumentCommand({ type: "canvas.set-grid-size" }, {}, () => ({}));
        return Object.create(issued) as object;
      })(),
    ],
  ])("拒绝 forged %s 且不读取 clock 或替换 snapshot", (_label, forgedValue) => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const before = manager.getSnapshot();

    const result = manager.execute(forgedValue as unknown as DocumentCommand);

    expect(result).toEqual({
      status: "failed",
      reason: "invalid-command",
      message: expect.any(String),
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(manager.getSnapshot()).toBe(before);
    expect(now).not.toHaveBeenCalled();
  });

  it("executor 部分修改 draft 后抛错仍保持全部可观察状态，且不泄漏 raw error", () => {
    const rawError = { secret: "must-not-escape" };
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const seed = issueDocumentCommand({ type: "canvas.seed" }, {}, (draft) => {
      draft.canvas.grid.size = 25;
      return {};
    });
    expect(manager.execute(seed)).toEqual({ status: "changed" });
    now.mockClear();
    const before = manager.getSnapshot();
    const command = issueDocumentCommand({ type: "canvas.throw" }, {}, (draft) => {
      draft.canvas.grid.size = 88;
      throw rawError;
    });

    const result = manager.execute(command);

    expect(result).toEqual({
      status: "failed",
      reason: "execution-error",
      message: expect.any(String),
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(result).not.toHaveProperty("error");
    expect(JSON.stringify(result)).not.toContain(rawError.secret);
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(25);
    expect(now).not.toHaveBeenCalled();
  });

  it("隔离并冻结结构化领域错误，丢弃 executor 对 draft 的修改", () => {
    const manager = new CommandManager(buildDocument());
    const before = manager.getSnapshot();
    const command = issueDocumentCommand({ type: "topology.reject" }, {}, (draft) => {
      draft.canvas.grid.size = 99;
      return {
        domainError: {
          code: "port_occupied",
          message: "Port is occupied",
          details: { nodeId: "node-1", portId: "outlet", conflicts: ["connection-1"] },
        },
      };
    });

    const result = manager.execute(command);

    expect(result).toEqual({
      status: "failed",
      reason: "execution-error",
      message: "Port is occupied",
      domainError: {
        code: "port_occupied",
        message: "Port is occupied",
        details: { nodeId: "node-1", portId: "outlet", conflicts: ["connection-1"] },
      },
    });
    if (result.status !== "failed" || !result.domainError) {
      throw new Error("Expected domain failure");
    }
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.domainError)).toBe(true);
    expectAllReachableContainersFrozen(result.domainError.details);
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it.each([
    [
      "normalization throws",
      (draft: EditorDocument) => {
        draft.canvas = undefined as never;
      },
      "invalid-document" satisfies DocumentCommandFailureReason,
      "normalization",
    ],
    [
      "validation rejects duplicate node identity",
      (draft: EditorDocument) => {
        draft.nodes.push(buildNode("same"), buildNode("same"));
      },
      "invalid-document" satisfies DocumentCommandFailureReason,
      "nodes[1].id",
    ],
  ])("%s 时不提交非法 draft", (_label, mutate, expectedReason, expectedMessage) => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const before = manager.getSnapshot();
    const command = issueDocumentCommand({ type: "document.invalidate" }, {}, (draft) => {
      mutate(draft);
      return {};
    });

    const result = manager.execute(command);

    expect(result).toMatchObject({ status: "failed", reason: expectedReason });
    if (result.status !== "failed") throw new Error("Expected failed result");
    expect(result.message).toContain(expectedMessage);
    expect(Object.isFrozen(result)).toBe(true);
    expect(manager.getSnapshot()).toBe(before);
    expect(now).not.toHaveBeenCalled();
  });

  it.each([
    ["function output", () => () => undefined],
    ["Date output", () => new Date(0)],
    ["Map output", () => new Map([["key", "value"]])],
    [
      "cyclic output",
      () => {
        const value: Record<string, unknown> = {};
        value.self = value;
        return value;
      },
    ],
    [
      "accessor output",
      () => {
        const value = {};
        Object.defineProperty(value, "value", {
          enumerable: true,
          get: () => "not-data",
        });
        return value;
      },
    ],
  ])("拒绝 %s，并在 output isolation 失败时保持原子性", (_label, buildInvalidOutput) => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const before = manager.getSnapshot();
    const command = issueDocumentCommand({ type: "canvas.invalid-output" }, {}, (draft) => {
      draft.canvas.grid.size = 30;
      return { output: buildInvalidOutput() } as never;
    });

    const result = manager.execute(command);

    expect(result).toMatchObject({ status: "failed", reason: "execution-error" });
    expect(Object.isFrozen(result)).toBe(true);
    expect(manager.getSnapshot()).toBe(before);
    expect(now).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid kind", () => ({ kind: "append", nodeIds: [] })],
    ["blank node id", () => ({ kind: "replace", nodeIds: ["  "] })],
    ["non-string node id", () => ({ kind: "replace", nodeIds: [1] })],
    ["extra property", () => ({ kind: "replace", nodeIds: [], extra: true })],
    ["Date", () => new Date(0)],
    ["Map", () => new Map([["kind", "replace"]])],
    ["function", () => () => undefined],
    [
      "cycle",
      () => {
        const value: Record<string, unknown> = { kind: "replace", nodeIds: [] };
        value.self = value;
        return value;
      },
    ],
    [
      "accessor",
      () => {
        const value = { kind: "replace" };
        Object.defineProperty(value, "nodeIds", {
          enumerable: true,
          get: () => [],
        });
        return value;
      },
    ],
  ])("拒绝非法 selection hint: %s", (_label, buildInvalidHint) => {
    const now = vi.fn(() => 100);
    const manager = new CommandManager(buildDocument(), { now });
    const before = manager.getSnapshot();
    const command = issueDocumentCommand({ type: "canvas.invalid-hint" }, {}, (draft) => {
      draft.canvas.grid.size = 30;
      return { selectionHint: buildInvalidHint() } as never;
    });

    const result = manager.execute(command);

    expect(result).toMatchObject({ status: "failed", reason: "execution-error" });
    expect(Object.isFrozen(result)).toBe(true);
    expect(manager.getSnapshot()).toBe(before);
    expect(now).not.toHaveBeenCalled();
  });

  it.each([
    ["null outcome", () => null],
    ["array outcome", () => []],
    [
      "throwing output getter",
      () => {
        const outcome = {};
        Object.defineProperty(outcome, "output", {
          get: () => {
            throw new Error("raw getter failure");
          },
        });
        return outcome;
      },
    ],
    [
      "throwing outcome proxy",
      () =>
        new Proxy(
          {},
          {
            get: () => {
              throw new Error("raw proxy failure");
            },
          },
        ),
    ],
  ])("隔离 %s 异常并映射为 execution-error", (_label, buildOutcome) => {
    const manager = new CommandManager(buildDocument());
    const before = manager.getSnapshot();
    const command = issueDocumentCommand({ type: "canvas.invalid-outcome" }, {}, (draft) => {
      draft.canvas.grid.size = 30;
      return buildOutcome() as never;
    });

    const result = manager.execute(command);

    expect(result).toMatchObject({ status: "failed", reason: "execution-error" });
    expect(JSON.stringify(result)).not.toContain("raw");
    expect(manager.getSnapshot()).toBe(before);
  });

  it.each([
    [
      "throw",
      () => {
        throw new Error("raw clock failure");
      },
    ],
    ["NaN", () => Number.NaN],
    ["positive infinity", () => Number.POSITIVE_INFINITY],
    ["negative infinity", () => Number.NEGATIVE_INFINITY],
  ])("clock %s 时 changed candidate 不提交", (_label, readClock) => {
    const now = vi.fn(readClock);
    const manager = new CommandManager(buildDocument(), { now });
    const before = manager.getSnapshot();
    const command = issueDocumentCommand({ type: "canvas.clock-failure" }, {}, (draft) => {
      draft.canvas.grid.size = 30;
      return {};
    });

    const result = manager.execute(command);

    expect(result).toMatchObject({ status: "failed", reason: "execution-error" });
    expect(Object.isFrozen(result)).toBe(true);
    expect(manager.getSnapshot()).toBe(before);
    expect(now).toHaveBeenCalledTimes(1);
  });

  it("normalize 后相等时返回 frozen no-op，且丢弃 outcome 并不调用 clock", () => {
    const now = vi.fn(() => 100);
    const outputGetter = vi.fn(() => ({ ignored: true }));
    const manager = new CommandManager(buildDocument(), { now });
    const metadata = {
      type: "canvas.mergeable",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    };
    const seed = issueDocumentCommand(metadata, {}, (draft) => {
      draft.canvas.grid.size = 25;
      return {};
    });
    expect(manager.execute(seed)).toEqual({ status: "changed" });
    now.mockClear();
    const before = manager.getSnapshot();
    const command = issueDocumentCommand(metadata, {}, (draft) => {
      draft.dataSources = { connections: {}, bindings: {} };
      const outcome = {};
      Object.defineProperty(outcome, "output", { get: outputGetter });
      return outcome;
    });

    const result = manager.execute(command);

    expect(result).toEqual({ status: "no-op" });
    expect(Object.isFrozen(result)).toBe(true);
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(outputGetter).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
  });

  it("executor 调用 breakMerge 后抛错仍保留旧 anchor", () => {
    const metadata = {
      type: "canvas.atomic-merge-break",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    } as const;
    const manager = new CommandManager(buildDocument(), { now: () => 100 });
    expect(manager.execute(issueGridSizeCommand(25, metadata))).toEqual({ status: "changed" });

    const failed = issueDocumentCommand(metadata, {}, () => {
      manager.breakMerge();
      throw new Error("executor failed after requesting a merge break");
    });
    expect(manager.execute(failed)).toMatchObject({
      status: "failed",
      reason: "execution-error",
    });

    expect(manager.execute(issueGridSizeCommand(27, metadata))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("normalized no-op 中调用 breakMerge 不改变旧 anchor", () => {
    const metadata = {
      type: "canvas.atomic-no-op-merge-break",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    } as const;
    const manager = new CommandManager(buildDocument(), { now: () => 100 });
    expect(manager.execute(issueGridSizeCommand(25, metadata))).toEqual({ status: "changed" });

    expect(
      manager.execute(
        issueGridSizeCommand(25, metadata, () => {
          manager.breakMerge();
        }),
      ),
    ).toEqual({ status: "no-op" });

    expect(manager.execute(issueGridSizeCommand(27, metadata))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("mutation guard 优先于 forged 检查，nested execute 返回 reentrant 而外层继续提交", () => {
    const manager = new CommandManager(buildDocument());
    const forged = { type: "forged.nested" } as unknown as DocumentCommand;
    let nestedResult: ReturnType<CommandManager["execute"]> | undefined;
    const command = issueDocumentCommand({ type: "canvas.outer" }, {}, (draft) => {
      nestedResult = manager.execute(forged);
      draft.canvas.grid.size = 30;
      return {};
    });

    const result = manager.execute(command);

    expect(nestedResult).toEqual({
      status: "failed",
      reason: "reentrant",
      message: expect.any(String),
    });
    expect(Object.isFrozen(nestedResult)).toBe(true);
    expect(result).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(30);
  });
});
