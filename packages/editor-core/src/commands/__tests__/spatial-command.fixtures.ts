import { vi } from "vitest";

import { MaterialCategory } from "../../types/schema";
import type {
  EditorDocument,
  MaterialItem,
  NodeInstance,
  PipeGeometryData,
  RuntimeVisualRule,
} from "../../types/schema";
import { buildDocument, buildNode as buildFixtureNode } from "./command-manager.fixtures";

export const SPATIAL_COMMAND_FACTORY_NAMES = [
  "createMoveNodesCommand",
  "createTransformNodesCommand",
  "createPatchNodesAppearanceCommand",
  "createSetNodesVisibleCommand",
  "createNudgeNodesCommand",
  "createAlignNodesCommand",
  "createDistributeNodesCommand",
  "createMatchNodeSizesCommand",
  "createPatchNodeLayersCommand",
  "createReorderNodeLayersCommand",
  "createStepNodeLayersCommand",
  "createAddPipeCommand",
  "createUpdatePipeGeometryCommand",
  "createUpdatePipeStyleCommand",
  "createPasteNodesCommand",
  "createDeleteNodesCommand",
] as const;

export const SPATIAL_COMMAND_TYPES = [
  "node.visual.move",
  "node.visual.transform",
  "node.visual.appearance",
  "node.visual.set-visible",
  "node.visual.nudge",
  "node.geometry.align",
  "node.geometry.distribute",
  "node.geometry.match-size",
  "node.layer.patch",
  "node.layer.front",
  "node.layer.back",
  "node.layer.forward",
  "node.layer.backward",
  "pipe.add",
  "pipe.update-geometry",
  "pipe.update-style",
  "node.paste",
  "node.delete",
] as const;

export const SPATIAL_COMMAND_IDS = {
  pipe: "pipe-created",
  pastedNode: "node-pasted",
  pastedBinding: "binding-pasted",
  pastedRule: "rule-pasted",
} as const;

function buildRule(id: string): RuntimeVisualRule {
  return {
    id,
    propertyId: "temperature",
    target: "fill",
    mode: "threshold",
    cases: [{ when: { min: 30 }, value: "#dc2626" }],
  };
}

function buildSpatialNode(params: {
  readonly id: string;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly zIndex: number;
}): NodeInstance {
  const node = buildFixtureNode(params.id);
  return {
    ...node,
    type: params.type,
    visual: {
      ...node.visual,
      x: params.x,
      y: params.y,
      width: params.width,
      height: params.height,
      zIndex: params.zIndex,
    },
  };
}

export function buildSpatialPipeNode(id = "pipe-seed", zIndex = 15): NodeInstance {
  const node = buildSpatialNode({
    id,
    type: "pipe_path",
    x: 20,
    y: 160,
    width: 100,
    height: 8,
    zIndex,
  });
  const geometry: PipeGeometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 4 },
      { x: 100, y: 4 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
  };
  return { ...node, geometryData: geometry, visual: { ...node.visual, strokeWidth: 4 } };
}

export function buildSpatialDocument(): EditorDocument {
  const rect = buildSpatialNode({
    id: "rect-a",
    type: "rect",
    x: 20,
    y: 20,
    width: 60,
    height: 40,
    zIndex: 10,
  });
  rect.businessData = {
    deviceInfo: { isBound: true, deviceId: "device-a", deviceName: "Device A" },
    dataBindings: [
      {
        id: "binding-a",
        propertyId: "temperature",
        propertyName: "Temperature",
        relativeVisual: {
          x: 4,
          y: 6,
          fontSize: 13,
          fill: "#0f172a",
          fontFamily: "Arial",
          align: "left",
          visible: true,
        },
        format: { unit: "C", precision: 1 },
      },
    ],
  };
  rect.runtimeStyle = { visualRules: [buildRule("rule-a")] };

  const circle = buildSpatialNode({
    id: "circle-b",
    type: "circle",
    x: 120,
    y: 70,
    width: 40,
    height: 40,
    zIndex: 2,
  });
  const image = buildSpatialNode({
    id: "image-c",
    type: "image-widget",
    x: 220,
    y: 30,
    width: 40,
    height: 50,
    zIndex: 30,
  });
  return { ...buildDocument(), nodes: [rect, circle, buildSpatialPipeNode(), image] };
}

export function buildSpatialMaterials(): MaterialItem[] {
  return [
    {
      type: "image-widget",
      name: "Image",
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "image.png",
      defaultVisual: { width: 80, height: 50, renderType: "image", src: "image.png" },
    },
  ];
}

export function buildSpatialClipboardNodes(): NodeInstance[] {
  const source = structuredClone(buildSpatialDocument().nodes[0]!);
  source.id = "clipboard-source";
  source.visual = { ...source.visual, x: 320, y: 180, zIndex: 4 };
  source.businessData.dataBindings[0]!.id = "clipboard-binding";
  source.runtimeStyle!.visualRules![0]!.id = "clipboard-rule";
  return [source];
}

export function mockSpatialUuidSequence(ids: readonly string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  return vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const id = ids[index];
    index += 1;
    if (!id) throw new Error("Unexpected spatial command identity allocation");
    return id as UUID;
  });
}
