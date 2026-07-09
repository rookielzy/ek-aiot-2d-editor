import { describe, expect, it } from "vitest";

import type { EditorDocument, MaterialItem, NodeInstance } from "../../types/schema";
import { buildAgentCanvasContext, matchAgentMaterialType } from "../index";

function buildNode(id: string, x: number): NodeInstance {
  return {
    id,
    type: "rect",
    name: `Sensitive Node ${id}`,
    visual: {
      x,
      y: 0,
      width: 20,
      height: 20,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0ea5e9",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildDocument(): EditorDocument {
  return {
    schemaVersion: 1,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 2000, height: 1000 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 20, color: "#e5e7eb", opacity: 0.5, strokeWidth: 1 },
    },
    nodes: [buildNode("n-1", 0), buildNode("n-2", 30), buildNode("n-3", 60), buildNode("n-4", 90)],
  };
}

function buildMaterial(type: string): MaterialItem {
  return {
    type,
    name: `Sensitive Material ${type}`,
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 40, height: 40, renderType: "rect" },
  };
}

describe("agent context budget", () => {
  it("stably trims large context lists and reports skipped summaries", () => {
    const options = {
      document: buildDocument(),
      materials: [buildMaterial("m-1"), buildMaterial("m-2"), buildMaterial("m-3")],
      target: { kind: "selection" as const, nodeIds: ["n-1", "n-2", "n-3"] },
      budgetPolicy: {
        maxWritableNodes: 2,
        maxReadonlyContextNodes: 1,
        maxMaterials: 2,
        maxAffectedPipes: 0,
        maxExtraContextItems: 0,
        maxSafeContextChars: 20_000,
      },
    };

    const first = buildAgentCanvasContext(options);
    const second = buildAgentCanvasContext(options);

    expect(first.writableNodes.map((node) => node.id)).toEqual(["n-1", "n-2"]);
    expect(first.readonlyNodes.map((node) => node.id)).toEqual(["n-4"]);
    expect(first.materials.map((material) => material.type)).toEqual(["m-1", "m-2"]);
    expect(first.warnings.map((item) => item.code)).toContain("context_budget_exceeded");
    expect(first.skipped.map((item) => item.id)).toEqual(["n-3", "m-3"]);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it("returns unresolved material match when a material was omitted by budget", () => {
    const context = buildAgentCanvasContext({
      document: buildDocument(),
      materials: [buildMaterial("m-1"), buildMaterial("m-2")],
      target: { kind: "selection", nodeIds: ["n-1"] },
      budgetPolicy: {
        maxWritableNodes: 5,
        maxReadonlyContextNodes: 5,
        maxMaterials: 1,
        maxAffectedPipes: 0,
        maxExtraContextItems: 0,
        maxSafeContextChars: 20_000,
      },
    });

    expect(matchAgentMaterialType("m-2", context.materials)).toMatchObject({
      ok: false,
      unresolved: { code: "material_not_found" },
    });
    expect(context.skipped).toContainEqual(
      expect.objectContaining({ kind: "material", id: "m-2" }),
    );
  });

  it("uses total char budget to trim stable low-priority context", () => {
    const context = buildAgentCanvasContext({
      document: buildDocument(),
      materials: [buildMaterial("m-1"), buildMaterial("m-2"), buildMaterial("m-3")],
      target: { kind: "selection", nodeIds: ["n-1"] },
      budgetPolicy: {
        maxWritableNodes: 5,
        maxReadonlyContextNodes: 5,
        maxMaterials: 5,
        maxAffectedPipes: 0,
        maxExtraContextItems: 0,
        maxSafeContextChars: 900,
      },
    });

    expect(context.budget.truncatedByCharBudget).toBe(true);
    expect(context.warnings.map((item) => item.code)).toContain("context_budget_exceeded");
    expect(context.skipped.some((item) => item.kind === "safe_context_chars")).toBe(true);
  });
});
