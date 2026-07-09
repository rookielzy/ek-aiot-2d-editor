import { describe, expect, it } from "vitest";

import type { EditorDocument, MaterialItem, NodeInstance } from "../../types/schema";
import { CanvasSizeMode, EditorSchemaVersion, MaterialCategory } from "../../types/schema";
import { buildAgentCanvasContext } from "../context";
import { validateAgentDeviceInfo } from "../deviceInfoValidation";
import { compileAgentProposal } from "../proposal";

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

function buildNode(params: Partial<NodeInstance> & { id: string }): NodeInstance {
  return {
    id: params.id,
    type: params.type ?? "rect",
    name: params.name ?? params.id,
    visual: {
      x: params.visual?.x ?? 100,
      y: params.visual?.y ?? 100,
      width: params.visual?.width ?? 80,
      height: params.visual?.height ?? 40,
      rotation: params.visual?.rotation ?? 0,
      zIndex: params.visual?.zIndex ?? 0,
      scaleX: params.visual?.scaleX ?? 1,
      scaleY: params.visual?.scaleY ?? 1,
      opacity: params.visual?.opacity ?? 1,
      visible: params.visual?.visible ?? true,
      fill: params.visual?.fill ?? "#0f172a",
      stroke: params.visual?.stroke ?? "#000000",
      strokeWidth: params.visual?.strokeWidth ?? 0,
    },
    geometryData: params.geometryData,
    runtimeStyle: params.runtimeStyle,
    businessData: params.businessData ?? {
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

describe("agent proposal compiler", () => {
  it("compiles created node refs into proposal steps and domain diff without mutating document", () => {
    const document = buildDocument([]);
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
          position: { x: 120, y: 120 },
          clientRef: "created:pump-1",
        },
        { kind: "set_node_name", nodeId: "created:pump-1", name: "  1#泵  " },
        {
          kind: "set_device_info",
          nodeId: "created:pump-1",
          deviceId: "pump-001",
          deviceName: "1#泵设备",
        },
      ],
    });

    expect(proposal.validationIssues).toEqual([]);
    expect(proposal.steps.map((step) => step.kind)).toEqual([
      "create_material_node",
      "set_node_name",
      "set_device_info",
    ]);
    expect(proposal.domainDiff.createdNodes).toHaveLength(1);
    expect(proposal.domainDiff.nameChanges[0]?.after).toBe("1#泵");
    expect(proposal.domainDiff.deviceInfoChanges[0]?.after).toBe("pump-001:1#泵设备");
    expect(document.nodes).toEqual([]);
  });

  it("reports duplicate, conflicting, and missing generated node refs", () => {
    const document = buildDocument([buildNode({ id: "node-1" })]);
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
          clientRef: "created:dup",
        },
        {
          kind: "create_material_node",
          materialType: "pump",
          position: { x: 200, y: 100 },
          clientRef: "created:dup",
        },
        {
          kind: "create_material_node",
          materialType: "pump",
          position: { x: 300, y: 100 },
          clientRef: "node-1",
        },
        { kind: "set_node_name", nodeId: "created:missing", name: "Missing" },
      ],
    });

    expect(proposal.steps).toEqual([]);
    expect(proposal.validationIssues.map((item) => item.code)).toEqual(
      expect.arrayContaining([
        "generated_node_ref_duplicate",
        "generated_node_ref_conflict",
        "generated_node_ref_missing",
      ]),
    );
  });

  it("keeps budget-omitted materials unresolved instead of creating placeholders", () => {
    const document = buildDocument([]);
    const materials = [buildMaterial("pump")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
      budgetPolicy: { maxMaterials: 0 },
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

    expect(proposal.steps).toEqual([]);
    expect(proposal.unresolved[0]?.code).toBe("material_budget_omitted");
  });

  it("protects scope, text-node semantics, forbidden intents, and selection pipe endpoints", () => {
    const document = buildDocument([
      buildNode({ id: "selected", type: "rect" }),
      buildNode({ id: "outside", visual: { x: 400, y: 400 } as NodeInstance["visual"] }),
    ]);
    const materials = [buildMaterial("pump")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "selection", nodeIds: ["selected"] },
    });

    const proposal = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [
        { kind: "move_node", nodeId: "outside", position: { x: 120, y: 120 } },
        { kind: "set_node_text", nodeId: "selected", text: "not text" },
        {
          kind: "create_pipe",
          points: [
            { x: 100, y: 100 },
            { x: 120, y: 120 },
          ],
        },
        { kind: "delete_node", nodeId: "selected" },
      ],
    });

    expect(proposal.steps).toEqual([]);
    expect(proposal.validationIssues.map((item) => item.code)).toEqual(
      expect.arrayContaining([
        "node_not_writable",
        "node_type_not_text",
        "unknown_endpoint_relation",
        "intent_not_allowed",
      ]),
    );
  });

  it("rejects pipe intents that collapse to fewer than two executable points", () => {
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
          kind: "create_pipe",
          points: [
            { x: 100, y: 100 },
            { x: 100, y: 100 },
          ],
        },
      ],
    });

    expect(proposal.steps).toEqual([]);
    expect(proposal.validationIssues[0]?.code).toBe("pipe_points_required");
  });

  it("rejects invalid or duplicate device info before it reaches headless actions", () => {
    const document = buildDocument([
      buildNode({
        id: "node-1",
        businessData: {
          deviceInfo: { isBound: true, deviceId: "dev-1", deviceName: "已有设备" },
          dataBindings: [],
        },
      }),
      buildNode({ id: "node-2" }),
      buildNode({ id: "node-3", visual: { x: 220, y: 100 } as NodeInstance["visual"] }),
    ]);
    const materials = [buildMaterial("pump")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "selection", nodeIds: ["node-2", "node-3"] },
    });

    const proposal = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [
        {
          kind: "set_device_info",
          nodeId: "node-2",
          deviceId: "dev-1",
          deviceName: "重复设备",
        },
        {
          kind: "set_device_info",
          nodeId: "node-3",
          deviceId: "中文非法",
          deviceName: "非法设备",
        },
      ],
    });

    expect(proposal.steps).toEqual([]);
    expect(proposal.validationIssues.map((item) => item.code)).toEqual(
      expect.arrayContaining(["device_id_duplicate", "device_info_invalid"]),
    );

    const direct = validateAgentDeviceInfo({
      document,
      deviceId: "  dev-2  ",
      deviceName: "  新设备  ",
    });
    expect(direct).toEqual({
      ok: true,
      value: { deviceId: "dev-2", deviceName: "新设备" },
    });
  });

  it("uses move top-left semantics and detects conflicting writes to one property", () => {
    const document = buildDocument([buildNode({ id: "node-1" })]);
    const materials = [buildMaterial("pump")];
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
    });

    const moved = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [{ kind: "move_node", nodeId: "node-1", position: { x: 110, y: 110 } }],
    });
    expect(moved.steps[0]).toMatchObject({
      kind: "move_node",
      from: { x: 100, y: 100 },
      toVisualTopLeft: { x: 110, y: 110 },
    });

    const conflicting = compileAgentProposal({
      document,
      materials,
      context,
      candidateIntents: [
        { kind: "set_node_name", nodeId: "node-1", name: "A" },
        { kind: "set_node_name", nodeId: "node-1", name: "B" },
      ],
    });
    expect(conflicting.steps).toEqual([]);
    expect(conflicting.validationIssues[0]?.code).toBe("intent_conflict");
  });
});
