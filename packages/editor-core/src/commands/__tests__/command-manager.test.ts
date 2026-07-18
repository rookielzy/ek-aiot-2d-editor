import { describe, expect, it, vi } from "vitest";

import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import { issueDocumentCommand } from "../commandIssuer";
import { CommandManager } from "../commandManager";
import type {
  CommandManagerLifecycleResult,
  CommandManagerListenerError,
  CommandManagerNavigationResult,
  CommandManagerOptions,
  CommandManagerSnapshot,
} from "../commandManager";
import { CommandHistoryLedger, HISTORY_LIMIT, HISTORY_MERGE_WINDOW_MS } from "../history";
import type { DocumentCommand, DocumentCommandFailureReason } from "../types";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "text_single",
    name: `Node ${id}`,
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function buildDocument(gridSize = 24): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: gridSize,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [],
  };
}

function buildNonCanonicalDocument(): EditorDocument {
  return {
    ...buildDocument(),
    runtimeDatasets: [],
  };
}

function expectAllReachableContainersFrozen(value: unknown, visited = new Set<object>()): void {
  if (typeof value !== "object" || value === null || visited.has(value)) return;
  visited.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value)) {
    expectAllReachableContainersFrozen(child, visited);
  }
}

function assertManagerTypeContracts(
  snapshot: CommandManagerSnapshot,
  navigation: CommandManagerNavigationResult,
  lifecycle: CommandManagerLifecycleResult,
  diagnostic: CommandManagerListenerError,
  options: CommandManagerOptions,
): string {
  // @ts-expect-error Manager snapshot documents are deeply readonly
  snapshot.document.canvas.grid.size = 48;
  // @ts-expect-error Manager snapshot collections are readonly
  snapshot.document.nodes.push(snapshot.document.nodes[0]);
  // @ts-expect-error Manager snapshot wrapper fields are readonly
  snapshot.documentRevision = 2;
  // @ts-expect-error listener diagnostics are readonly
  diagnostic.message = "other";

  switch (navigation.status) {
    case "changed":
      // @ts-expect-error navigation changed results do not carry command output
      void navigation.output;
      break;
    case "no-op":
      // @ts-expect-error navigation no-op results do not carry failure metadata
      void navigation.reason;
      break;
    case "failed":
      navigation.reason satisfies "reentrant";
      break;
    default: {
      const exhaustive: never = navigation;
      return exhaustive;
    }
  }

  switch (lifecycle.status) {
    case "applied":
      return `${lifecycle.documentChanged}:${String(options.now)}`;
    case "failed":
      return `${lifecycle.reason}:${lifecycle.message}`;
    default: {
      const exhaustive: never = lifecycle;
      return exhaustive;
    }
  }
}

void assertManagerTypeContracts;

const invalidNavigation: CommandManagerNavigationResult = {
  status: "changed",
  // @ts-expect-error navigation results cannot carry command business output
  output: { nodeId: "node-1" },
};
const invalidLifecycle: CommandManagerLifecycleResult = {
  // @ts-expect-error lifecycle results use applied/failed rather than changed
  status: "changed",
};
void invalidNavigation;
void invalidLifecycle;

describe("CommandManager construction", () => {
  it("规范化并冻结合法 initial document，建立稳定的 revision-0 snapshot", () => {
    const initialDocument = buildNonCanonicalDocument();
    const now = vi.fn(() => 123);
    const onListenerError = vi.fn();

    const manager = new CommandManager(initialDocument, { now, onListenerError });
    const first = manager.getSnapshot();
    const second = manager.getSnapshot();

    expect(first).toBe(second);
    expect(first.document).toBe(second.document);
    expect(first).toEqual({
      document: expect.objectContaining({
        schemaVersion: EditorSchemaVersion,
        nodes: [],
      }),
      documentRevision: 0,
      canUndo: false,
      canRedo: false,
    });
    expect(first.document).not.toHaveProperty("runtimeDatasets");
    expectAllReachableContainersFrozen(first);
    expect(now).not.toHaveBeenCalled();
    expect(onListenerError).not.toHaveBeenCalled();

    initialDocument.canvas.grid.size = 99;
    initialDocument.runtimeDatasets?.push({
      id: "late-dataset",
      name: "Late",
      enabled: true,
      request: {
        method: "GET",
        url: "https://example.com/runtime",
        query: [],
        headers: [],
        includeRequiredKeys: false,
        requiredKeysParamName: "keys",
        intervalMs: 1000,
        timeoutMs: 1000,
      },
      mapping: { mode: "v1" },
    });
    expect(first.document.canvas.grid.size).toBe(24);
    expect(first.document).not.toHaveProperty("runtimeDatasets");
  });

  it.each([
    ["missing structure", () => ({ schemaVersion: EditorSchemaVersion, nodes: [] }), "canvas"],
    [
      "duplicate identity",
      () => ({ ...buildDocument(), nodes: [buildNode("same"), buildNode("same")] }),
      "nodes[1].id",
    ],
    [
      "non-finite number",
      () => {
        const document = buildDocument();
        document.canvas.grid.size = Number.NaN;
        return document;
      },
      "canvas.grid.size",
    ],
  ])("拒绝 %s 并在 TypeError 中保留 schema path", (_label, buildInvalid, path) => {
    expect(() => new CommandManager(buildInvalid() as EditorDocument)).toThrowError(TypeError);
    expect(() => new CommandManager(buildInvalid() as EditorDocument)).toThrow(path);
  });
});

describe("CommandHistoryLedger", () => {
  it("隔离 before/after 输入与 navigation 输出，并对 past 应用 50 条上限", () => {
    const ledger = new CommandHistoryLedger();

    for (let index = 0; index < HISTORY_LIMIT + 5; index += 1) {
      const before = buildDocument(index + 1);
      const after = buildDocument(index + 2);
      expect(
        ledger.appendOrMerge({
          before,
          after,
          commandType: `test.change-${index}`,
          committedAt: index,
        }),
      ).toBe("appended");
      before.canvas.grid.size = 5000 + index;
      after.canvas.grid.size = 6000 + index;
    }

    const latest = ledger.peekUndo();
    expect(latest?.document.canvas.grid.size).toBe(HISTORY_LIMIT + 5);
    if (!latest) throw new Error("Expected undo candidate");
    latest.document.canvas.grid.size = 9999;
    expect(ledger.peekUndo()?.document.canvas.grid.size).toBe(HISTORY_LIMIT + 5);

    let count = 0;
    let oldestRetainedSize = -1;
    while (ledger.canUndo) {
      const candidate = ledger.peekUndo();
      if (!candidate) throw new Error("Expected undo candidate");
      oldestRetainedSize = candidate.document.canvas.grid.size;
      expect(ledger.commitUndo()).toBe(true);
      count += 1;
    }

    expect(count).toBe(HISTORY_LIMIT);
    expect(oldestRetainedSize).toBe(6);
    expect(ledger.canUndo).toBe(false);
    expect(ledger.canRedo).toBe(true);
  });

  it("按 type/group/target 和闭区间 0..800ms 合并，保留首个 before 与最新 after", () => {
    const merge = { group: "node-transform", targetKey: "node-1" };
    const ledger = new CommandHistoryLedger();

    expect(
      ledger.appendOrMerge({
        before: buildDocument(1),
        after: buildDocument(2),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("appended");
    expect(
      ledger.appendOrMerge({
        before: buildDocument(2),
        after: buildDocument(3),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("merged");
    expect(
      ledger.appendOrMerge({
        before: buildDocument(3),
        after: buildDocument(4),
        commandType: "node.move",
        merge,
        committedAt: 100 + HISTORY_MERGE_WINDOW_MS,
      }),
    ).toBe("merged");

    expect(ledger.peekUndo()?.document.canvas.grid.size).toBe(1);
    expect(ledger.commitUndo()).toBe(true);
    expect(ledger.peekRedo()?.document.canvas.grid.size).toBe(4);
    expect(ledger.commitRedo()).toBe(true);

    const outsideWindowLedger = new CommandHistoryLedger();
    expect(
      outsideWindowLedger.appendOrMerge({
        before: buildDocument(1),
        after: buildDocument(2),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("appended");
    expect(
      outsideWindowLedger.appendOrMerge({
        before: buildDocument(2),
        after: buildDocument(3),
        commandType: "node.move",
        merge,
        committedAt: 101 + HISTORY_MERGE_WINDOW_MS,
      }),
    ).toBe("appended");
    expect(
      outsideWindowLedger.appendOrMerge({
        before: buildDocument(3),
        after: buildDocument(4),
        commandType: "node.move",
        merge,
        committedAt: 900,
      }),
    ).toBe("appended");

    expect(outsideWindowLedger.commitUndo()).toBe(true);
    expect(outsideWindowLedger.commitUndo()).toBe(true);
    expect(outsideWindowLedger.commitUndo()).toBe(true);
    expect(outsideWindowLedger.commitUndo()).toBe(false);
  });

  it("隔离 merge metadata，且 type/group/target 任一变化都会新建 entry", () => {
    const mutableMerge = { group: "node-transform", targetKey: "node-1" };
    const isolatedMetadataLedger = new CommandHistoryLedger();
    isolatedMetadataLedger.appendOrMerge({
      before: buildDocument(1),
      after: buildDocument(2),
      commandType: "node.move",
      merge: mutableMerge,
      committedAt: 100,
    });
    mutableMerge.group = "mutated-after-append";
    expect(
      isolatedMetadataLedger.appendOrMerge({
        before: buildDocument(2),
        after: buildDocument(3),
        commandType: "node.move",
        merge: { group: "node-transform", targetKey: "node-1" },
        committedAt: 101,
      }),
    ).toBe("merged");

    for (const changed of [
      {
        commandType: "node.resize",
        merge: { group: "node-transform", targetKey: "node-1" },
      },
      {
        commandType: "node.move",
        merge: { group: "other", targetKey: "node-1" },
      },
      {
        commandType: "node.move",
        merge: { group: "node-transform", targetKey: "node-2" },
      },
    ]) {
      const ledger = new CommandHistoryLedger();
      ledger.appendOrMerge({
        before: buildDocument(1),
        after: buildDocument(2),
        commandType: "node.move",
        merge: { group: "node-transform", targetKey: "node-1" },
        committedAt: 100,
      });
      expect(
        ledger.appendOrMerge({
          before: buildDocument(2),
          after: buildDocument(3),
          ...changed,
          committedAt: 101,
        }),
      ).toBe("appended");
    }
  });

  it("break、clear 和 branch append 精确维护 merge 与 capability", () => {
    const merge = { group: "node-transform", targetKey: "node-1" };
    const ledger = new CommandHistoryLedger();

    ledger.appendOrMerge({
      before: buildDocument(1),
      after: buildDocument(2),
      commandType: "node.move",
      merge,
      committedAt: 100,
    });
    ledger.breakMerge();
    expect(
      ledger.appendOrMerge({
        before: buildDocument(2),
        after: buildDocument(3),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("appended");

    expect(ledger.commitUndo()).toBe(true);
    expect(ledger.canRedo).toBe(true);
    expect(() =>
      ledger.appendOrMerge({
        before: buildDocument(2),
        after: buildDocument(4),
        commandType: "node.resize",
        committedAt: Number.NaN,
      }),
    ).toThrow("History committedAt must be a finite number");
    expect(ledger.canRedo).toBe(true);
    ledger.appendOrMerge({
      before: buildDocument(2),
      after: buildDocument(4),
      commandType: "node.resize",
      committedAt: 200,
    });
    expect(ledger.canRedo).toBe(false);

    ledger.clear();
    expect(ledger.canUndo).toBe(false);
    expect(ledger.canRedo).toBe(false);
    expect(ledger.peekUndo()).toBeNull();
    expect(ledger.peekRedo()).toBeNull();
  });
});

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
      draft.runtimeDatasets = [];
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
