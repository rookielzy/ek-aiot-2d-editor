import { describe, expect, it } from "vitest";

import type { EditorDocument, MaterialItem, NodeInstance } from "../../types/schema";
import { CanvasSizeMode, EditorSchemaVersion, MaterialCategory } from "../../types/schema";
import { buildAgentCanvasContext } from "../context";
import { checkAgentProposalStale } from "../fingerprint";
import { compileAgentProposal } from "../proposal";

function buildMaterial(type: string, width = 80): MaterialItem {
  return {
    type,
    name: type,
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: {
      width,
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

function buildPipe(id: string, x = 300): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: id,
    visual: {
      x,
      y: 300,
      width: 100,
      height: 8,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 4 },
        { x: 100, y: 4 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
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

describe("agent proposal stale fingerprint", () => {
  it("does not become stale when only live selection would have changed", () => {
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

    const result = checkAgentProposalStale({ proposal, document, materials });
    expect(result.stale).toBe(false);
  });

  it("becomes stale when target node fields change", () => {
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
    const changed = buildDocument([buildNode("node-1", 120, 100)]);

    const result = checkAgentProposalStale({ proposal, document: changed, materials });
    expect(result.stale).toBe(true);
    if (result.stale) expect(result.issue.code).toBe("proposal_stale");
  });

  it("does not fingerprint unrelated pipes under selection targets", () => {
    const document = buildDocument([buildNode("node-1"), buildPipe("pipe-1")]);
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
    const changed = buildDocument([buildNode("node-1"), buildPipe("pipe-1", 500)]);

    const result = checkAgentProposalStale({ proposal, document: changed, materials });
    expect(result.stale).toBe(false);
  });

  it("becomes stale when material defaults change for create proposals", () => {
    const document = buildDocument([]);
    const materials = [buildMaterial("pump", 80)];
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
        { kind: "create_material_node", materialType: "pump", position: { x: 100, y: 100 } },
      ],
    });

    const result = checkAgentProposalStale({
      proposal,
      document,
      materials: [buildMaterial("pump", 120)],
    });
    expect(result.stale).toBe(true);
  });
});
