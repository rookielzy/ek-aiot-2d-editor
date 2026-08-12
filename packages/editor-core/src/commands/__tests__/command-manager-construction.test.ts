import { describe, expect, it, vi } from "vitest";

import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument } from "../../types/schema";
import { CommandManager } from "../commandManager";
import type {
  CommandManagerLifecycleResult,
  CommandManagerListenerError,
  CommandManagerNavigationResult,
  CommandManagerOptions,
  CommandManagerSnapshot,
} from "../commandManager";
import { expectAllReachableContainersFrozen } from "./testAssertions";
import { buildDocument, buildNode, buildNonCanonicalDocument } from "./command-manager.fixtures";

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
        topologicalConnections: [],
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
