import { afterEach, describe, expect, it, vi } from "vitest";

import type { EditorDocument, MaterialItem, NodeInstance } from "../../types/schema";
import { CanvasSizeMode, EditorSchemaVersion, MaterialCategory } from "../../types/schema";
import { applyAgentProposalToDocument } from "../apply";
import { buildAgentCanvasContext } from "../context";
import { compileAgentProposal, type AgentProposal } from "../proposal";

function buildMaterial(type: string, name = type): MaterialItem {
  return {
    type,
    name,
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: {
      width: 80,
      height: 40,
      renderType: "rect",
    },
  };
}

function buildNode(id: string, x = 100, y = 100): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x,
      y,
      width: 80,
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

function buildDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: CanvasSizeMode.FIT,
      fixedSize: { width: 1920, height: 1080 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes,
    runtimeDatasets: [],
  };
}

function mockRandomUUIDSequence(ids: string[]): void {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const next = ids[index] ?? `uuid-${index}`;
    index += 1;
    return next as UUID;
  });
}

describe("agent proposal apply", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("applies proposal steps through a draft and leaves the original document unchanged", () => {
    const document = buildDocument([buildNode("tank-1", 40, 80)]);
    const materials = [buildMaterial("pump", "水泵")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
    });
    const proposal = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [
        {
          kind: "create_material_node",
          materialType: "pump",
          position: { x: 180, y: 100 },
          clientRef: "created:pump-1",
        },
        { kind: "set_node_name", nodeId: "created:pump-1", name: "1#泵" },
        {
          kind: "set_device_info",
          nodeId: "created:pump-1",
          deviceId: "pump-001",
          deviceName: "1#泵设备",
        },
        {
          kind: "create_pipe",
          points: [
            { x: 120, y: 100 },
            { x: 180, y: 100 },
          ],
          endpointNodeIds: { from: "tank-1", to: "created:pump-1" },
        },
      ],
    });
    expect(proposal.validationIssues).toEqual([]);

    mockRandomUUIDSequence(["created-node-id", "created-pipe-id"]);
    const result = applyAgentProposalToDocument({ proposal, document, materials });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.appliedStepCount).toBe(4);
    expect(result.summary.createdNodeIds).toEqual(["created-node-id"]);
    expect(result.summary.createdPipeIds).toEqual(["created-pipe-id"]);
    expect(document.nodes).toHaveLength(1);

    const created = result.nextDocument.nodes.find((node) => node.id === "created-node-id");
    expect(created).toMatchObject({
      type: "pump",
      name: "1#泵",
      businessData: {
        deviceInfo: {
          isBound: true,
          deviceId: "pump-001",
          deviceName: "1#泵设备",
        },
      },
    });
    expect(result.nextDocument.nodes.find((node) => node.id === "created-pipe-id")).toBeDefined();
  });

  it("returns stale without a nextDocument when target fingerprint changed", () => {
    const document = buildDocument([buildNode("node-1")]);
    const materials = [buildMaterial("pump")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "selection", nodeIds: ["node-1"] },
    });
    const proposal = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "Renamed" }],
    });
    const changed = buildDocument([buildNode("node-1", 140, 100)]);

    const result = applyAgentProposalToDocument({ proposal, document: changed, materials });
    expect(result).toMatchObject({
      ok: false,
      reason: "stale",
    });
    if (!result.ok) expect(result.issues[0]?.code).toBe("proposal_stale");
  });

  it("succeeds with a zero-step proposal and returns an equivalent draft document", () => {
    const document = buildDocument([]);
    const materials = [buildMaterial("pump")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
    });
    const proposal = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [
        { kind: "create_material_node", materialType: "missing", position: { x: 100, y: 100 } },
      ],
    });

    const result = applyAgentProposalToDocument({ proposal, document, materials });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.summary.appliedStepCount).toBe(0);
      expect(result.nextDocument.schemaVersion).toBe(document.schemaVersion);
      expect(result.nextDocument.canvas).toEqual(document.canvas);
      expect(result.nextDocument.nodes).toEqual(document.nodes);
    }
  });

  it("returns apply_failed without partial nextDocument when a draft action cannot satisfy a step", () => {
    const document = buildDocument([]);
    const materials = [buildMaterial("pump")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
    });
    const proposal = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [
        {
          kind: "create_material_node",
          materialType: "pump",
          position: { x: 100, y: 100 },
        },
      ],
    });
    const tampered: AgentProposal = {
      ...proposal,
      steps: proposal.steps.map((step) =>
        step.kind === "create_material_node" ? { ...step, materialType: "missing" } : step,
      ),
    };

    const result = applyAgentProposalToDocument({ proposal: tampered, document, materials });
    expect(result).toMatchObject({
      ok: false,
      reason: "apply_failed",
    });
    if (!result.ok) expect(result.issues[0]?.code).toBe("proposal_apply_failed");
  });
});
