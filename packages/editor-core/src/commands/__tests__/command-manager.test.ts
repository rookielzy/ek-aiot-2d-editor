import { describe, expect, it, vi } from "vitest";

import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import { CommandManager } from "../commandManager";
import type {
  CommandManagerLifecycleResult,
  CommandManagerListenerError,
  CommandManagerNavigationResult,
  CommandManagerOptions,
  CommandManagerSnapshot,
} from "../commandManager";
import { CommandHistoryLedger, HISTORY_LIMIT, HISTORY_MERGE_WINDOW_MS } from "../history";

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
