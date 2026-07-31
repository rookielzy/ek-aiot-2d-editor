import { describe, expect, it } from "vitest";

import {
  areResolvedHistoryTargetsEqual,
  CommandHistoryLedger,
  HISTORY_LIMIT,
  HISTORY_MERGE_WINDOW_MS,
} from "../history";
import { commitEditorDocument } from "../documentValue";
import { buildDocument } from "./command-manager.fixtures";

function buildCommittedDocument(gridSize: number) {
  return commitEditorDocument(buildDocument(gridSize));
}

function assertHistoryOwnershipTypes(): void {
  const ledger = new CommandHistoryLedger();
  const mutable = buildDocument(1);
  ledger.appendOrMerge({
    // @ts-expect-error Mutable documents have not transferred immutable ownership.
    before: mutable,
    // @ts-expect-error Mutable documents have not transferred immutable ownership.
    after: mutable,
    commandType: "test.mutable",
    committedAt: 0,
  });
}

void assertHistoryOwnershipTypes;

describe("CommandHistoryLedger", () => {
  it("compares resolved targets by their complete stable identity", () => {
    const target = { kind: "entry", id: "history-1", commandType: "node.move" } as const;

    expect(areResolvedHistoryTargetsEqual(target, { ...target })).toBe(true);
    expect(areResolvedHistoryTargetsEqual(null, target)).toBe(false);
    expect(areResolvedHistoryTargetsEqual(target, { ...target, kind: "batch" })).toBe(false);
    expect(areResolvedHistoryTargetsEqual(target, { ...target, id: "history-2" })).toBe(false);
    expect(areResolvedHistoryTargetsEqual(target, { ...target, commandType: "node.resize" })).toBe(
      false,
    );
  });

  it("只接收显式取得所有权的冻结文档，复用 navigation 引用并对 past 应用 50 条上限", () => {
    const ledger = new CommandHistoryLedger();
    const shallowFrozen = buildDocument(2);
    Object.freeze(shallowFrozen);
    const committedShallowFrozen = commitEditorDocument(shallowFrozen);
    expect(Object.isFrozen(committedShallowFrozen.canvas.grid)).toBe(true);
    expect(Reflect.set(committedShallowFrozen.canvas.grid, "size", 9999)).toBe(false);

    for (let index = 0; index < HISTORY_LIMIT + 5; index += 1) {
      const before = buildCommittedDocument(index + 1);
      const after = buildCommittedDocument(index + 2);
      expect(
        ledger.appendOrMerge({
          before,
          after,
          commandType: `test.change-${index}`,
          committedAt: index,
        }),
      ).toBe("appended");
      expect(Object.isFrozen(before.canvas.grid)).toBe(true);
      expect(Reflect.set(before.canvas.grid, "size", 5000 + index)).toBe(false);
      expect(Reflect.set(after.canvas.grid, "size", 6000 + index)).toBe(false);
    }

    const latest = ledger.peekUndo();
    expect(latest?.document.canvas.grid.size).toBe(HISTORY_LIMIT + 5);
    if (!latest) throw new Error("Expected undo candidate");
    expect(Object.isFrozen(latest.document)).toBe(true);
    expect(Reflect.set(latest.document.canvas.grid, "size", 9999)).toBe(false);
    expect(ledger.peekUndo()?.document).toBe(latest.document);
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
        before: buildCommittedDocument(1),
        after: buildCommittedDocument(2),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("appended");
    expect(
      ledger.appendOrMerge({
        before: buildCommittedDocument(2),
        after: buildCommittedDocument(3),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("merged");
    expect(
      ledger.appendOrMerge({
        before: buildCommittedDocument(3),
        after: buildCommittedDocument(4),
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
        before: buildCommittedDocument(1),
        after: buildCommittedDocument(2),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("appended");
    expect(
      outsideWindowLedger.appendOrMerge({
        before: buildCommittedDocument(2),
        after: buildCommittedDocument(3),
        commandType: "node.move",
        merge,
        committedAt: 101 + HISTORY_MERGE_WINDOW_MS,
      }),
    ).toBe("appended");
    expect(
      outsideWindowLedger.appendOrMerge({
        before: buildCommittedDocument(3),
        after: buildCommittedDocument(4),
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
      before: buildCommittedDocument(1),
      after: buildCommittedDocument(2),
      commandType: "node.move",
      merge: mutableMerge,
      committedAt: 100,
    });
    mutableMerge.group = "mutated-after-append";
    expect(
      isolatedMetadataLedger.appendOrMerge({
        before: buildCommittedDocument(2),
        after: buildCommittedDocument(3),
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
        before: buildCommittedDocument(1),
        after: buildCommittedDocument(2),
        commandType: "node.move",
        merge: { group: "node-transform", targetKey: "node-1" },
        committedAt: 100,
      });
      expect(
        ledger.appendOrMerge({
          before: buildCommittedDocument(2),
          after: buildCommittedDocument(3),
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
      before: buildCommittedDocument(1),
      after: buildCommittedDocument(2),
      commandType: "node.move",
      merge,
      committedAt: 100,
    });
    ledger.breakMerge();
    expect(
      ledger.appendOrMerge({
        before: buildCommittedDocument(2),
        after: buildCommittedDocument(3),
        commandType: "node.move",
        merge,
        committedAt: 100,
      }),
    ).toBe("appended");

    expect(ledger.commitUndo()).toBe(true);
    expect(ledger.canRedo).toBe(true);
    expect(() =>
      ledger.appendOrMerge({
        before: buildCommittedDocument(2),
        after: buildCommittedDocument(4),
        commandType: "node.resize",
        committedAt: Number.NaN,
      }),
    ).toThrow("History committedAt must be a finite number");
    expect(ledger.canRedo).toBe(true);
    ledger.appendOrMerge({
      before: buildCommittedDocument(2),
      after: buildCommittedDocument(4),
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
