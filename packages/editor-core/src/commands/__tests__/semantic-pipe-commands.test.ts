import { afterEach, describe, expect, it, vi } from "vitest";

import type { EditorDocument, NodeInstance, PipeConnectionEndpoint } from "../../types/schema";
import {
  CommandManager,
  createConnectPortsCommand,
  createDisconnectPortsCommand,
  createLayoutNodesCommand,
  createMoveNodesCommand,
} from "../index";
import { buildDocument, buildNode as buildFixtureNode } from "./command-manager.fixtures";

function buildDevice(
  id: string,
  x: number,
  port: { id: string; direction: "input" | "output"; anchorX: number },
): NodeInstance {
  const node = buildFixtureNode(id);
  node.type = "pump";
  node.visual = { ...node.visual, x, y: 60, width: 40, height: 40 };
  node.ports = [
    {
      id: port.id,
      direction: port.direction,
      medium: "water",
      role: port.id,
      anchor: { x: port.anchorX, y: 0.5 },
    },
  ];
  return node;
}

function buildDocumentWithDevices(): EditorDocument {
  const document = buildDocument();
  const obstacle = buildFixtureNode("obstacle");
  document.canvas.fixedSize = { width: 400, height: 200 };
  document.nodes = [
    buildDevice("source", 20, { id: "outlet", direction: "output", anchorX: 1 }),
    buildDevice("target", 300, { id: "inlet", direction: "input", anchorX: 0 }),
    {
      ...obstacle,
      type: "rect",
      visual: {
        ...obstacle.visual,
        x: 160,
        y: 40,
        width: 40,
        height: 80,
      },
    },
  ];
  return document;
}

function buildFreePipe(): NodeInstance {
  const freePipe = buildFixtureNode("free-pipe");
  return {
    ...freePipe,
    type: "pipe_path",
    visual: {
      ...freePipe.visual,
      x: 20,
      y: 160,
      width: 80,
      height: 8,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 4 },
        { x: 80, y: 4 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
  };
}

function endpoint(nodeId: string, portId: string): PipeConnectionEndpoint {
  return { nodeId, portId };
}

function pipeWorldPoints(pipe: NodeInstance) {
  const points = pipe.geometryData?.kind === "pipe_path" ? pipe.geometryData.points : [];
  return points.map((point) => ({
    x: pipe.visual.x + point.x,
    y: pipe.visual.y + point.y,
  }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("semantic pipe commands", () => {
  it("connects valid ports with atomic semantic topology and routed geometry", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "semantic-pipe" as ReturnType<typeof crypto.randomUUID>,
    );
    const manager = new CommandManager(buildDocumentWithDevices());
    const command = createConnectPortsCommand({
      source: endpoint("source", "outlet"),
      target: endpoint("target", "inlet"),
      spacing: "compact",
      name: "Supply",
    });

    expect(command).toEqual({ type: "pipe.connect" });
    expect(manager.execute(command)).toEqual({
      status: "changed",
      output: { pipeId: "semantic-pipe" },
      selectionHint: { kind: "replace", nodeIds: ["semantic-pipe"] },
    });
    const pipe = manager
      .getSnapshot()
      .document.nodes.find((node) => node.id === "semantic-pipe") as NodeInstance;
    expect(pipe.connectionData).toEqual({
      source: endpoint("source", "outlet"),
      target: endpoint("target", "inlet"),
    });
    const points = pipeWorldPoints(pipe);
    expect(points[0]).toEqual({ x: 60, y: 80 });
    expect(points.at(-1)).toEqual({ x: 300, y: 80 });
    expect(
      points.slice(1).every((point, index) => {
        const previous = points[index];
        return previous && (previous.x === point.x || previous.y === point.y);
      }),
    ).toBe(true);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.some((node) => node.id === "semantic-pipe")).toBe(
      false,
    );
  });

  it("disconnects the matching semantic pipe and restores it with undo", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "semantic-pipe" as ReturnType<typeof crypto.randomUUID>,
    );
    const manager = new CommandManager(buildDocumentWithDevices());
    const source = endpoint("source", "outlet");
    const target = endpoint("target", "inlet");
    expect(
      manager.execute(createConnectPortsCommand({ source, target, spacing: "compact" })),
    ).toMatchObject({ status: "changed" });

    expect(manager.execute(createDisconnectPortsCommand({ source, target }))).toEqual({
      status: "changed",
    });
    expect(manager.getSnapshot().document.nodes.some((node) => node.id === "semantic-pipe")).toBe(
      false,
    );
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(
      manager.getSnapshot().document.nodes.find((node) => node.id === "semantic-pipe")
        ?.connectionData,
    ).toEqual({ source, target });
  });

  it("rejects an occupied port without changing document or history", () => {
    vi.spyOn(crypto, "randomUUID")
      .mockReturnValueOnce("first-pipe" as ReturnType<typeof crypto.randomUUID>)
      .mockReturnValueOnce("second-pipe" as ReturnType<typeof crypto.randomUUID>);
    const document = buildDocumentWithDevices();
    document.nodes.push(
      buildDevice("other-target", 300, {
        id: "inlet",
        direction: "input",
        anchorX: 0,
      }),
    );
    const manager = new CommandManager(document);
    const source = endpoint("source", "outlet");
    expect(
      manager.execute(
        createConnectPortsCommand({
          source,
          target: endpoint("target", "inlet"),
          spacing: "compact",
        }),
      ),
    ).toMatchObject({ status: "changed" });
    const before = manager.getSnapshot();

    expect(
      manager.execute(
        createConnectPortsCommand({
          source,
          target: endpoint("other-target", "inlet"),
          spacing: "compact",
        }),
      ),
    ).toMatchObject({
      status: "failed",
      reason: "execution-error",
      message: "Command executor failed",
    });
    expect(manager.getSnapshot()).toBe(before);
  });

  it("lays out devices and reroutes semantic pipes while preserving free pipes", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "semantic-pipe" as ReturnType<typeof crypto.randomUUID>,
    );
    const document = buildDocumentWithDevices();
    document.nodes.push(buildFreePipe());
    const manager = new CommandManager(document);
    expect(
      manager.execute(
        createConnectPortsCommand({
          source: endpoint("source", "outlet"),
          target: endpoint("target", "inlet"),
          spacing: "compact",
        }),
      ),
    ).toMatchObject({ status: "changed" });
    const before = manager.getSnapshot().document;
    const freeBefore = before.nodes.find((node) => node.id === "free-pipe");

    expect(
      manager.execute(
        createLayoutNodesCommand({
          targetIds: ["target", "source"],
          direction: "row",
          spacing: "compact",
          region: "top",
        }),
      ),
    ).toEqual({ status: "changed" });
    const after = manager.getSnapshot().document;
    expect(after.nodes.find((node) => node.id === "source")?.visual).toMatchObject({
      x: 16,
      y: 16,
    });
    expect(after.nodes.find((node) => node.id === "target")?.visual).toMatchObject({
      x: 72,
      y: 16,
    });
    const semanticPipe = after.nodes.find((node) => node.id === "semantic-pipe") as NodeInstance;
    expect(pipeWorldPoints(semanticPipe)).toEqual([
      { x: 56, y: 36 },
      { x: 72, y: 36 },
    ]);
    expect(after.nodes.find((node) => node.id === "free-pipe")).toEqual(freeBefore);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document).toEqual(before);
  });

  it("reroutes an attached semantic pipe when a device moves", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "semantic-pipe" as ReturnType<typeof crypto.randomUUID>,
    );
    const manager = new CommandManager(buildDocumentWithDevices());
    expect(
      manager.execute(
        createConnectPortsCommand({
          source: endpoint("source", "outlet"),
          target: endpoint("target", "inlet"),
          spacing: "compact",
        }),
      ),
    ).toMatchObject({ status: "changed" });

    expect(manager.execute(createMoveNodesCommand([{ id: "source", patch: { x: 40 } }]))).toEqual({
      status: "changed",
    });
    const pipe = manager
      .getSnapshot()
      .document.nodes.find((node) => node.id === "semantic-pipe") as NodeInstance;
    expect(pipeWorldPoints(pipe)[0]).toEqual({ x: 80, y: 80 });
  });

  it("keeps layout failure atomic and preserves redo", () => {
    const document = buildDocumentWithDevices();
    document.canvas.fixedSize = { width: 80, height: 60 };
    const manager = new CommandManager(document);
    expect(manager.execute(createMoveNodesCommand([{ id: "source", patch: { x: 24 } }]))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();

    expect(
      manager.execute(
        createLayoutNodesCommand({
          targetIds: ["source", "target"],
          direction: "row",
          spacing: "compact",
          region: "canvas",
        }),
      ),
    ).toEqual({
      status: "failed",
      reason: "execution-error",
      message: "Command executor failed",
    });
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.getSnapshot().canRedo).toBe(true);
  });
});
