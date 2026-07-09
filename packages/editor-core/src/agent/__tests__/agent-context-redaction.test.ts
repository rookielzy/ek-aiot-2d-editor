import { describe, expect, it } from "vitest";

import type { EditorDocument, MaterialItem, NodeInstance } from "../../types/schema";
import { buildAgentCanvasContext } from "../index";

function buildSensitiveNode(id: string, name = "Pump Alpha"): NodeInstance {
  return {
    id,
    type: "rect",
    name,
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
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
    businessData: {
      deviceInfo: {
        isBound: true,
        deviceId: "DEVICE-42",
        deviceName: "Booster Station Pump",
      },
      dataBindings: [],
    },
  };
}

function buildDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: 1,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 1000, height: 800 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 20, color: "#e5e7eb", opacity: 0.5, strokeWidth: 1 },
    },
    nodes,
  };
}

function buildSensitiveMaterial(): MaterialItem {
  return {
    type: "pump",
    name: "Secret Pump Material",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 120, height: 80, renderType: "rect" },
  };
}

describe("agent context redaction", () => {
  it("masks node, device, material, and business identifiers by default", () => {
    const context = buildAgentCanvasContext({
      document: buildDocument([buildSensitiveNode("node-1")]),
      materials: [buildSensitiveMaterial()],
      target: { kind: "selection", nodeIds: ["node-1"] },
      extraContext: [
        {
          kind: "customer",
          label: "ACME Water",
          identifier: "ACME-CUST-1",
          description: "Customer owns site Alpha",
        },
      ],
    });
    const serialized = JSON.stringify(context);

    expect(serialized).not.toContain("Pump Alpha");
    expect(serialized).not.toContain("DEVICE-42");
    expect(serialized).not.toContain("Booster Station Pump");
    expect(serialized).not.toContain("Secret Pump Material");
    expect(serialized).not.toContain("ACME Water");
    expect(serialized).not.toContain("ACME-CUST-1");
    expect(serialized).toContain("node-1");
    expect(serialized).toContain("device-1");
    expect(serialized).toContain("material-1");
    expect(serialized).toContain("customer-1");
  });

  it("allows explicit include policy for demo-safe fields", () => {
    const context = buildAgentCanvasContext({
      document: buildDocument([buildSensitiveNode("node-1")]),
      materials: [buildSensitiveMaterial()],
      target: { kind: "selection", nodeIds: ["node-1"] },
      redactionPolicy: {
        nodeName: "include",
        deviceId: "include",
        deviceName: "include",
        materialName: "include",
        materialCategory: "include",
        extraLabel: "include",
        customerIdentifier: "include",
        extraDescription: "include",
      },
      extraContext: [
        {
          kind: "customer",
          label: "ACME Water",
          identifier: "ACME-CUST-1",
          description: "Customer owns site Alpha",
        },
      ],
    });
    const serialized = JSON.stringify(context);

    expect(serialized).toContain("Pump Alpha");
    expect(serialized).toContain("DEVICE-42");
    expect(serialized).toContain("Booster Station Pump");
    expect(serialized).toContain("Secret Pump Material");
    expect(serialized).toContain("ACME Water");
    expect(serialized).toContain("ACME-CUST-1");
  });

  it("uses stable masks for repeated sensitive values in one build", () => {
    const context = buildAgentCanvasContext({
      document: buildDocument([
        buildSensitiveNode("node-1", "Shared Name"),
        buildSensitiveNode("node-2", "Shared Name"),
      ]),
      materials: [],
      target: { kind: "selection", nodeIds: ["node-1", "node-2"] },
    });

    expect(context.writableNodes.map((node) => node.name)).toEqual(["node-1", "node-1"]);
    expect(context.writableNodes.map((node) => node.deviceInfo?.deviceId)).toEqual([
      "device-1",
      "device-1",
    ]);
  });

  it("skips nested or unknown extra context payloads instead of leaking them", () => {
    const context = buildAgentCanvasContext({
      document: buildDocument([buildSensitiveNode("node-1")]),
      materials: [],
      target: { kind: "selection", nodeIds: ["node-1"] },
      extraContext: [
        {
          kind: "site",
          label: "Site Alpha",
          nested: { secret: "NESTED_SECRET" },
        },
      ],
    });
    const serialized = JSON.stringify(context);

    expect(context.extraContext).toEqual([]);
    expect(context.warnings.map((item) => item.code)).toContain("unsupported_extra_context");
    expect(serialized).not.toContain("NESTED_SECRET");
    expect(serialized).not.toContain("Site Alpha");
  });
});
