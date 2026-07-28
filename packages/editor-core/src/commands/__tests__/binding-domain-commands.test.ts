import { describe, expect, it } from "vitest";

import type { DataBindingItem, PendingDataBindingItem } from "../../types/schema";
import {
  CommandManager,
  createRemoveNodePendingDataBindingCommand,
  createResolveNodePendingDataBindingCommand,
  createUpsertNodeDataBindingCommand,
  createUpsertNodePendingDataBindingCommand,
} from "../index";
import { buildDocument, buildNode } from "./command-manager.fixtures";

function resolvedBinding(id: string, propertyId: string): DataBindingItem {
  return {
    id,
    status: "resolved",
    propertyId,
    propertyName: `Property ${propertyId}`,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: 13,
      fill: "#0f172a",
      fontFamily: "Arial",
      align: "left",
      visible: true,
    },
    format: { unit: "", precision: 1 },
  };
}

function pendingBinding(id: string): PendingDataBindingItem {
  return {
    id,
    status: "pending",
    propertyName: "Supply temperature",
    propertyIdHint: " supply-temp ",
    reason: "no-match",
  };
}

function managerWithNode() {
  const document = buildDocument();
  document.nodes = [buildNode("device")];
  return new CommandManager(document);
}

describe("binding domain commands", () => {
  it("upserts a resolved binding by stable ID without creating duplicates", () => {
    const manager = managerWithNode();
    expect(
      manager.execute(
        createUpsertNodeDataBindingCommand({
          nodeId: "device",
          binding: resolvedBinding("binding-1", "point-a"),
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(
      manager.execute(
        createUpsertNodeDataBindingCommand({
          nodeId: "device",
          binding: resolvedBinding("binding-1", "point-b"),
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.dataBindings).toEqual([
      resolvedBinding("binding-1", "point-b"),
    ]);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.dataBindings).toEqual([
      resolvedBinding("binding-1", "point-a"),
    ]);
  });

  it("upserts, resolves, and removes pending bindings atomically", () => {
    const manager = managerWithNode();
    const pending = pendingBinding("pending-1");
    expect(
      manager.execute(
        createUpsertNodePendingDataBindingCommand({ nodeId: "device", binding: pending }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.pendingBindings).toEqual([
      { ...pending, propertyIdHint: "supply-temp" },
    ]);

    const resolved = resolvedBinding("binding-1", "safe-point-1");
    expect(
      manager.execute(
        createResolveNodePendingDataBindingCommand({
          nodeId: "device",
          pendingBindingId: "pending-1",
          binding: resolved,
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData).toMatchObject({
      dataBindings: [resolved],
    });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.pendingBindings).toBeUndefined();
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.pendingBindings).toHaveLength(1);

    expect(
      manager.execute(
        createRemoveNodePendingDataBindingCommand({
          nodeId: "device",
          bindingId: "pending-1",
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.pendingBindings).toBeUndefined();
  });

  it("keeps an unknown pending binding resolution as an exact no-op", () => {
    const manager = managerWithNode();
    const before = manager.getSnapshot();
    expect(
      manager.execute(
        createResolveNodePendingDataBindingCommand({
          nodeId: "device",
          pendingBindingId: "missing",
          binding: resolvedBinding("binding-1", "safe-point-1"),
        }),
      ),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(before);
  });
});
