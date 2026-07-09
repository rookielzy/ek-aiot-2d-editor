import { describe, expect, it } from "vitest";

import {
  RuntimeHttpDatasetMethod,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../../types/schema";
import {
  buildAgentCanvasContext,
  classifyAgentCanvasScope,
  matchAgentMaterialType,
  summarizeAgentMaterials,
} from "../index";

type BuildNodeParams = Omit<Partial<NodeInstance>, "visual"> &
  Pick<NodeInstance, "id"> & {
    visual?: Partial<NodeInstance["visual"]>;
  };

function buildNode(params: BuildNodeParams): NodeInstance {
  return {
    id: params.id,
    type: params.type ?? "rect",
    name: params.name ?? `node ${params.id}`,
    visual: {
      x: params.visual?.x ?? 0,
      y: params.visual?.y ?? 0,
      width: params.visual?.width ?? 100,
      height: params.visual?.height ?? 80,
      rotation: params.visual?.rotation ?? 0,
      zIndex: params.visual?.zIndex ?? 0,
      scaleX: params.visual?.scaleX ?? 1,
      scaleY: params.visual?.scaleY ?? 1,
      opacity: params.visual?.opacity ?? 1,
      visible: params.visual?.visible ?? true,
      fill: params.visual?.fill ?? "#0ea5e9",
      stroke: params.visual?.stroke ?? "#000000",
      strokeWidth: params.visual?.strokeWidth ?? 0,
    },
    geometryData: params.geometryData,
    runtimeStyle: params.runtimeStyle,
    businessData: {
      deviceInfo: params.businessData?.deviceInfo ?? { isBound: false },
      dataBindings: params.businessData?.dataBindings ?? [],
    },
  };
}

function buildPipe(id: string, points: Array<{ x: number; y: number }>): NodeInstance {
  const minX = Math.min(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxX = Math.max(...points.map((point) => point.x));
  const maxY = Math.max(...points.map((point) => point.y));
  return buildNode({
    id,
    type: "pipe_path",
    name: `pipe ${id}`,
    visual: {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      rotation: 0,
      zIndex: 0,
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
      points: points.map((point) => ({ x: point.x - minX, y: point.y - minY })),
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
  });
}

function buildMaterial(type: string, name = type): MaterialItem {
  return {
    type,
    name,
    category: "hvac",
    thumbnail: `thumbnail:${type}`,
    defaultVisual: {
      width: 120,
      height: 80,
      renderType: "rect",
      src: `secret-src:${type}`,
    },
  };
}

function buildDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: 1,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 1200, height: 800 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 20, color: "#e5e7eb", opacity: 0.5, strokeWidth: 1 },
    },
    nodes,
  };
}

describe("agent canvas context and scope", () => {
  it("classifies selected target as writable nodes with readonly outside context", () => {
    const document = buildDocument([
      buildNode({ id: "selected", visual: { x: 10, y: 10, width: 50, height: 50 } }),
      buildNode({ id: "outside", visual: { x: 200, y: 10, width: 50, height: 50 } }),
      buildPipe("pipe-1", [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
      ]),
    ]);

    const scope = classifyAgentCanvasScope(document, {
      kind: "selection",
      nodeIds: ["selected", "missing"],
    });

    expect(scope.writableNodeIds).toEqual(["selected"]);
    expect(scope.readonlyNodeIds).toEqual(["outside"]);
    expect(scope.warnings.map((item) => item.code)).toContain("node_not_found");
    expect(scope.affectedPipes[0]).toMatchObject({
      id: "pipe-1",
      riskCodes: ["unknown_endpoint_relation"],
    });
  });

  it("classifies rect target without making partial nodes writable", () => {
    const document = buildDocument([
      buildNode({ id: "inside", visual: { x: 10, y: 10, width: 40, height: 40 } }),
      buildNode({ id: "partial", visual: { x: 80, y: 80, width: 60, height: 60 } }),
      buildPipe("pipe-1", [
        { x: 20, y: 20 },
        { x: 160, y: 20 },
      ]),
    ]);

    const context = buildAgentCanvasContext({
      document,
      materials: [buildMaterial("pump")],
      target: { kind: "rect", rect: { x: 0, y: 0, width: 100, height: 100 } },
      redactionPolicy: {
        nodeName: "include",
        materialName: "include",
        materialCategory: "include",
      },
    });

    expect(context.writableNodes.map((node) => node.id)).toEqual(["inside"]);
    expect(context.readonlyNodes.map((node) => node.id)).toContain("partial");
    expect(context.affectedPipes[0]).toMatchObject({
      id: "pipe-1",
      scope: "risky_readonly",
      riskCodes: ["crosses_target_boundary", "unknown_endpoint_relation"],
    });
    expect(context.materials[0]).toMatchObject({
      type: "pump",
      name: "pump",
      category: "hvac",
      defaultVisual: { width: 120, height: 80, renderType: "rect" },
    });
    expect(JSON.stringify(context)).not.toContain("secret-src:pump");
  });

  it("does not include runtime dataset request details in safe context", () => {
    const document = buildDocument([buildNode({ id: "selected" })]);
    document.runtimeDatasets = [
      {
        id: "dataset-1",
        name: "secret dataset",
        enabled: true,
        request: {
          method: RuntimeHttpDatasetMethod.POST,
          url: "https://secret.example/internal",
          query: [{ id: "q-1", key: "token", value: "SECRET_QUERY", enabled: true }],
          headers: [{ id: "h-1", key: "authorization", value: "Bearer SECRET", enabled: true }],
          bodyJson: '{"password":"SECRET_BODY"}',
          includeRequiredKeys: true,
          requiredKeysParamName: "keys",
          intervalMs: 1000,
          timeoutMs: 5000,
        },
        mapping: { mode: "object", objectPath: "data" },
      },
    ];

    const context = buildAgentCanvasContext({
      document,
      materials: [],
      target: { kind: "selection", nodeIds: ["selected"] },
    });
    const serialized = JSON.stringify(context);

    expect(serialized).not.toContain("secret.example");
    expect(serialized).not.toContain("SECRET_QUERY");
    expect(serialized).not.toContain("Bearer SECRET");
    expect(serialized).not.toContain("SECRET_BODY");
  });

  it("matches materials only by executable material type", () => {
    const summaries = summarizeAgentMaterials([buildMaterial("pump"), buildMaterial("valve")]);

    expect(matchAgentMaterialType("pump", summaries)).toMatchObject({
      ok: true,
      materialType: "pump",
    });
    expect(matchAgentMaterialType(undefined, summaries)).toMatchObject({
      ok: false,
      unresolved: { code: "material_type_required" },
    });
    expect(matchAgentMaterialType("Pump", summaries)).toMatchObject({
      ok: false,
      unresolved: { code: "material_not_found" },
    });
  });

  it("warns for empty target instead of widening writable scope", () => {
    const context = buildAgentCanvasContext({
      document: buildDocument([buildNode({ id: "outside" })]),
      materials: [],
      target: { kind: "selection", nodeIds: [] },
    });

    expect(context.writableNodes).toEqual([]);
    expect(context.warnings.map((item) => item.code)).toContain("empty_target");
  });
});
