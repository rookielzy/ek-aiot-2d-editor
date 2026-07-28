import { describe, expect, it } from "vitest";

import type { EditorDocument, MaterialItem } from "../../types/schema";
import {
  CommandManager,
  createAddNodeFromMaterialCommand,
  createConnectPortsCommand,
  createSetNodeNameCommand,
} from "../index";
import { buildDocument } from "./command-manager.fixtures";

const pump: MaterialItem = {
  type: "pump",
  name: "Pump",
  category: "hvac",
  thumbnail: "",
  ports: [
    {
      id: "inlet",
      direction: "input",
      medium: "water",
      role: "inlet",
      anchor: { x: 0, y: 0.5 },
    },
    {
      id: "outlet",
      direction: "output",
      medium: "water",
      role: "outlet",
      anchor: { x: 1, y: 0.5 },
    },
  ],
  defaultVisual: { width: 40, height: 40, renderType: "svg" },
};

function documentFixture(): EditorDocument {
  const document = buildDocument();
  document.canvas.fixedSize = { width: 400, height: 200 };
  return document;
}

describe("agent command support", () => {
  it("uses caller-allocated stable IDs for device and semantic pipe commands", () => {
    const manager = new CommandManager(documentFixture());
    expect(
      manager.execute(
        createAddNodeFromMaterialCommand({
          nodeId: "node-a",
          material: pump,
          dropWorld: { x: 60, y: 80 },
        }),
      ),
    ).toMatchObject({ status: "changed", output: { nodeId: "node-a" } });
    expect(
      manager.execute(
        createAddNodeFromMaterialCommand({
          nodeId: "node-b",
          material: pump,
          dropWorld: { x: 300, y: 80 },
        }),
      ),
    ).toMatchObject({ status: "changed", output: { nodeId: "node-b" } });
    expect(
      manager.execute(
        createConnectPortsCommand({
          pipeId: "pipe-a-b",
          source: { nodeId: "node-a", portId: "outlet" },
          target: { nodeId: "node-b", portId: "inlet" },
          spacing: "compact",
        }),
      ),
    ).toMatchObject({ status: "changed", output: { pipeId: "pipe-a-b" } });
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual([
      "node-a",
      "node-b",
      "pipe-a-b",
    ]);
  });

  it("renames any existing node through a document command", () => {
    const manager = new CommandManager(documentFixture());
    manager.execute(
      createAddNodeFromMaterialCommand({
        nodeId: "node-a",
        material: pump,
        dropWorld: { x: 60, y: 80 },
      }),
    );

    expect(manager.execute(createSetNodeNameCommand("node-a", "Primary pump"))).toEqual({
      status: "changed",
    });
    expect(manager.getSnapshot().document.nodes[0]?.name).toBe("Primary pump");
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.name).toBe("Pump");
  });
});
