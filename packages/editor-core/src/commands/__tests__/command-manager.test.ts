import { describe, expect, it, vi } from "vitest";

import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument, NodeInstance, RuntimeHttpDataset } from "../../types/schema";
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
import type { DocumentChangeEvent, DocumentCommand, DocumentCommandFailureReason } from "../types";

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

function buildDataset(id: string): RuntimeHttpDataset {
  return {
    id,
    name: `Dataset ${id}`,
    enabled: true,
    request: {
      method: "GET",
      url: `https://example.com/${id}`,
      query: [],
      headers: [],
      includeRequiredKeys: false,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

function issueGridSizeCommand(
  size: number,
  metadata: {
    readonly type: string;
    readonly merge?: { readonly group: string; readonly targetKey: string };
  } = { type: "canvas.set-grid-size" },
  onExecute?: () => void,
) {
  return issueDocumentCommand(metadata, { size }, (draft, intent) => {
    onExecute?.();
    draft.canvas.grid.size = intent.size;
    return {};
  });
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

describe("CommandManager merge and navigation", () => {
  const mergeMetadata = {
    type: "canvas.resize-grid",
    merge: { group: "canvas-grid", targetKey: "canvas" },
  } as const;

  it("在 0、1、800ms 闭区间精确合并，保留 first before、latest after 和逐次 revision", () => {
    const now = vi
      .fn<() => number>()
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(101)
      .mockReturnValueOnce(901);
    const manager = new CommandManager(buildDocument(), { now });

    for (const [index, size] of [25, 26, 27, 28].entries()) {
      expect(manager.execute(issueGridSizeCommand(size, mergeMetadata))).toEqual({
        status: "changed",
      });
      expect(manager.getSnapshot().documentRevision).toBe(index + 1);
    }

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 5,
      canUndo: false,
      canRedo: true,
    });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(24);

    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 6,
      canUndo: true,
      canRedo: false,
    });
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(28);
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

  it("undo/redo 以 snapshot 恢复完整 canvas/nodes/datasets，并复用同一 ledger entry", () => {
    const initial = buildDocument();
    initial.nodes = [buildNode("initial")];
    initial.runtimeDatasets = [buildDataset("initial")];
    const manager = new CommandManager(initial);
    const initialSnapshot = structuredClone(manager.getSnapshot().document);
    const executor = vi.fn((draft: EditorDocument) => {
      draft.canvas.backgroundColor = "#123456";
      draft.canvas.grid.size = 48;
      draft.nodes = [buildNode("changed")];
      draft.runtimeDatasets = [buildDataset("changed")];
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

  it("breakMerge 始终可用且幂等；executor 中调用会中断旧链并建立新 anchor", () => {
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

describe("CommandManager lifecycle events and subscriptions", () => {
  it("changed execute/undo/redo 按 document 再 snapshot 的顺序发布 committed frozen state", () => {
    const manager = new CommandManager(buildDocument());
    const events: DocumentChangeEvent[] = [];
    const snapshots: CommandManagerSnapshot[] = [];
    const order: string[] = [];

    manager.subscribeDocumentChanges((event) => {
      events.push(event);
      snapshots.push(manager.getSnapshot());
      order.push(`document:${event.kind === "command" ? event.operation : event.lifecycleType}`);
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
