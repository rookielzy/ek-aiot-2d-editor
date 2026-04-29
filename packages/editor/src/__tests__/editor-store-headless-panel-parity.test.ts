import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  MaterialItem,
  NodeInstance,
  PipeGeometryData,
  RuntimeVisualRule,
} from "../types/schema";
import { MaterialCategory } from "../types/schema";
import { createEditorStore } from "../stores/editor.store";

function createTestEditorStore() {
  setActivePinia(createPinia());
  const storeId = `test-${crypto.randomUUID()}`;
  return createEditorStore(storeId)();
}

function mockRandomUUIDSequence(ids: string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const next = ids[index] ?? `uuid-${index}`;
    index += 1;
    return next as UUID;
  });
}

function buildMaterial(
  params: Partial<MaterialItem> & Pick<MaterialItem, "type" | "name">,
): MaterialItem {
  return {
    type: params.type,
    name: params.name,
    category: params.category ?? MaterialCategory.BASIC_SHAPE,
    thumbnail: params.thumbnail ?? "",
    defaultVisual: {
      width: params.defaultVisual?.width ?? 160,
      height: params.defaultVisual?.height ?? 96,
      renderType: params.defaultVisual?.renderType ?? "rect",
      src: params.defaultVisual?.src,
    },
  };
}

function buildNode(params: {
  id: string;
  type: string;
  name: string;
  visual?: Partial<NodeInstance["visual"]>;
  geometryData?: NodeInstance["geometryData"];
  runtimeStyle?: NodeInstance["runtimeStyle"];
  businessData?: NodeInstance["businessData"];
}): NodeInstance {
  return {
    id: params.id,
    type: params.type,
    name: params.name,
    visual: {
      x: params.visual?.x ?? 0,
      y: params.visual?.y ?? 0,
      width: params.visual?.width ?? 160,
      height: params.visual?.height ?? 96,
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

function buildPipeGeometry(overrides: Partial<PipeGeometryData> = {}): PipeGeometryData {
  return {
    kind: "pipe_path",
    points: [
      { x: 0, y: 0 },
      { x: 80, y: 0 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
    ...overrides,
  };
}

const PANEL_ACTION_INVENTORY = {
  canvasAndSnapping: [
    "setCanvasSizeMode",
    "setCanvasFixedSize",
    "setCanvasBackgroundColor",
    "setGridEnabled",
    "setGridSize",
    "setGridColor",
    "setGridOpacity",
    "setGridStrokeWidth",
    "setSnappingEnabled",
    "setSnappingThresholdPx",
  ],
  materialsAndNodeCreation: ["setMaterials", "addNodeFromMaterial"],
  nodeBusinessAndBindings: [
    "patchNodeDeviceInfo",
    "addNodeDataBinding",
    "patchNodeDataBinding",
    "removeNodeDataBinding",
    "addNodeVisualRule",
    "patchNodeVisualRule",
    "removeNodeVisualRule",
  ],
  geometryAndLayer: [
    "alignSelectedNodes",
    "distributeSelectedNodes",
    "matchSelectedSizes",
    "bringSelectedToFront",
    "sendSelectedToBack",
    "bringSelectedForward",
    "sendSelectedBackward",
  ],
  pipeStyle: ["patchPipeGeometryStyle"],
} as const;

function expectActionNamesExist(store: Record<string, unknown>, names: readonly string[]) {
  for (const name of names) {
    expect(store[name]).toBeTypeOf("function");
  }
}

describe("editor store headless panel parity (characterization)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  it("parity inventory：列出 Unit2 迁移目标 actions（作为 checklist）", () => {
    const store = createTestEditorStore();
    expectActionNamesExist(
      store as unknown as Record<string, unknown>,
      PANEL_ACTION_INVENTORY.canvasAndSnapping,
    );
    expectActionNamesExist(
      store as unknown as Record<string, unknown>,
      PANEL_ACTION_INVENTORY.materialsAndNodeCreation,
    );
    expectActionNamesExist(
      store as unknown as Record<string, unknown>,
      PANEL_ACTION_INVENTORY.nodeBusinessAndBindings,
    );
    expectActionNamesExist(
      store as unknown as Record<string, unknown>,
      PANEL_ACTION_INVENTORY.geometryAndLayer,
    );
    expectActionNamesExist(
      store as unknown as Record<string, unknown>,
      PANEL_ACTION_INVENTORY.pipeStyle,
    );
  });

  it("canvas/snapping setters：clamp + history mergeKey + no-op semantics", () => {
    const store = createTestEditorStore();

    store.setCanvasFixedSize(99999.9, 0.2);
    expect(store.canvas.fixedSize).toEqual({ width: 16384, height: 1 });
    expect(store.history.past.length).toBe(1);
    expect(store.history.lastMergeKey).toBe("canvas");

    store.setSnappingEnabled(true);
    store.setSnappingThresholdPx(999);
    expect(store.snapping).toEqual({ enabled: true, thresholdPx: 32 });
    expect(store.history.past.length).toBe(1);

    store.setSnappingThresholdPx(Number.NaN);
    expect(store.snapping.thresholdPx).toBe(32);
    expect(store.history.past.length).toBe(1);
  });

  it("materials/node creation：materials clone + addNodeFromMaterial centering/zIndex/history", () => {
    const store = createTestEditorStore();
    const inputMaterials: MaterialItem[] = [
      buildMaterial({
        type: "rect",
        name: "矩形",
        defaultVisual: { width: 160, height: 96, renderType: "rect" },
      }),
      buildMaterial({
        type: "text_multi",
        name: "多行文本",
        defaultVisual: { width: 260, height: 120, renderType: "text" },
      }),
    ];

    store.setMaterials(inputMaterials);
    inputMaterials[0]!.name = "被外部修改";
    expect(store.materials[0]!.name).toBe("矩形");

    store.nodes = [
      buildNode({
        id: "seed-1",
        type: "rect",
        name: "Seed",
        visual: { x: 0, y: 0, width: 120, height: 80, zIndex: 5 },
      }),
    ];

    mockRandomUUIDSequence(["node-1", "node-2"]);

    const rectId = store.addNodeFromMaterial({
      materialType: "rect",
      dropWorld: { x: 100, y: 200 },
    });
    expect(rectId).toBe("node-1");
    expect(store.nodes.find((n) => n.id === "node-1")?.visual).toMatchObject({
      x: 20,
      y: 152,
      width: 160,
      height: 96,
      zIndex: 6,
    });
    expect(store.history.past.length).toBe(1);

    const textId = store.addNodeFromMaterial({
      materialType: "text_multi",
      dropWorld: { x: 100, y: 200 },
      textMultiFallback: "Hello\nWorld",
    });
    expect(textId).toBe("node-2");
    expect(store.nodes.find((n) => n.id === "node-2")?.name).toBe("Hello\nWorld");
  });

  it("node/device/bindings/runtime style：normalize + checkpoint/no-op semantics", () => {
    const store = createTestEditorStore();
    store.nodes = [
      buildNode({
        id: "node-1",
        type: "rect",
        name: "设备节点",
        visual: { x: 10, y: 10, width: 160, height: 96, zIndex: 0 },
      }),
    ];

    store.patchNodeDeviceInfo({ id: "node-1", deviceId: "  dev-1  ", deviceName: "  Name  " });
    expect(store.nodes[0]!.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "dev-1",
      deviceName: "Name",
    });
    expect(store.history.past.length).toBe(1);

    mockRandomUUIDSequence(["binding-1"]);
    const bindingId = store.addNodeDataBinding({ nodeId: "node-1", propertyName: "  温度  " });
    expect(bindingId).toBe("binding-1");
    expect(store.nodes[0]!.businessData.dataBindings[0]!.propertyName).toBe("温度");
    expect(store.history.past.length).toBe(2);

    const binding = store.nodes[0]!.businessData.dataBindings[0]!;
    store.patchNodeDataBinding({
      nodeId: "node-1",
      binding: {
        ...binding,
        propertyId: "  temp_in  ",
        relativeVisual: { ...binding.relativeVisual, fontSize: 2, fill: "#GGGGGG" },
        format: { ...binding.format, precision: 999, prefix: "  In:  " },
      },
    });
    expect(store.nodes[0]!.businessData.dataBindings[0]!.propertyId).toBe("temp_in");
    expect(store.nodes[0]!.businessData.dataBindings[0]!.relativeVisual.fontSize).toBe(8);
    expect(store.nodes[0]!.businessData.dataBindings[0]!.format.precision).toBe(6);
    expect(store.nodes[0]!.businessData.dataBindings[0]!.format.prefix).toBe("In:");
    expect(store.history.past.length).toBe(3);

    const beforeNoop = store.history.past.length;
    store.patchNodeDataBinding({
      nodeId: "node-1",
      binding: { ...store.nodes[0]!.businessData.dataBindings[0]! },
    });
    expect(store.history.past.length).toBe(beforeNoop);

    const ruleId = "rule-1";
    const rule: RuntimeVisualRule = {
      id: ruleId,
      propertyId: "  p  ",
      target: "fill",
      mode: "enum",
      cases: [
        { when: "  on  ", value: "#ff0000" },
        { when: "", value: "#000000" },
      ],
    };
    mockRandomUUIDSequence([ruleId]);
    const createdRuleId = store.addNodeVisualRule({ nodeId: "node-1", target: "fill" });
    expect(createdRuleId).toBe(ruleId);
    expect(store.history.past.length).toBe(4);

    store.patchNodeVisualRule({ nodeId: "node-1", rule });
    expect(store.nodes[0]!.runtimeStyle?.visualRules?.[0]).toMatchObject({
      id: ruleId,
      propertyId: "p",
      target: "fill",
      mode: "enum",
    });
    expect(store.history.past.length).toBe(5);

    // duplicate target: returns existing id and does not checkpoint
    const historyBeforeDuplicate = store.history.past.length;
    const duplicate = store.addNodeVisualRule({ nodeId: "node-1", target: "fill" });
    expect(duplicate).toBe(ruleId);
    expect(store.history.past.length).toBe(historyBeforeDuplicate);
  });

  it("geometry/layer：selection gating + visual patches + layer reorder history", () => {
    const store = createTestEditorStore();
    store.materials = [
      buildMaterial({
        type: "rect",
        name: "矩形",
        defaultVisual: { width: 160, height: 96, renderType: "rect" },
      }),
    ];
    store.nodes = [
      buildNode({
        id: "a",
        type: "rect",
        name: "A",
        visual: { x: 50, y: 10, width: 40, height: 20, zIndex: 0 },
      }),
      buildNode({
        id: "b",
        type: "rect",
        name: "B",
        visual: { x: 10, y: 30, width: 40, height: 20, zIndex: 2 },
      }),
      buildNode({
        id: "c",
        type: "rect",
        name: "C",
        visual: { x: 90, y: 50, width: 40, height: 20, zIndex: 1 },
      }),
    ];

    store.setSelectedNodeIds(["a", "b"]);
    store.alignSelectedNodes({ kind: "left" });
    expect(store.nodes.find((n) => n.id === "a")!.visual.x).toBe(10);
    expect(store.nodes.find((n) => n.id === "b")!.visual.x).toBe(10);
    expect(store.history.past.length).toBe(1);
    expect(store.history.lastMergeKey).toBe("nodesVisual");

    store.bringSelectedToFront();
    const zById = new Map(store.nodes.map((n) => [n.id, n.visual.zIndex]));
    expect(zById.get("a")).toBe(1);
    expect(zById.get("b")).toBe(2);
    expect(zById.get("c")).toBe(0);
    expect(store.history.past.length).toBe(2);
  });

  it("pipe style：field-level normalization + no-op semantics", () => {
    const store = createTestEditorStore();
    store.nodes = [
      buildNode({
        id: "pipe-1",
        type: "pipe_path",
        name: "Pipe",
        visual: { x: 0, y: 0, width: 100, height: 40, zIndex: 0, strokeWidth: 4 },
        geometryData: buildPipeGeometry({
          flowEnabled: false,
          flowSpeedMode: "value",
          flowSpeed: 100,
          flowSpeedBindingKey: "speed",
        }),
      }),
    ];

    store.patchPipeGeometryStyle({
      id: "pipe-1",
      patch: {
        cornerRadius: 2,
        dashed: true,
        arrowStart: true,
        flowBindingKey: "   ",
        flowActiveValues: ["", "  ON  ", Number.NaN, 1],
        flowSpeedMode: "fixed",
        flowSpeed: 2500,
      },
    });

    const geometry = store.nodes[0]!.geometryData!;
    expect(geometry.cornerRadius).toBe(1);
    expect(geometry.dashed).toBe(true);
    expect(geometry.arrowStart).toBe(true);
    expect(geometry.flowBindingKey).toBeUndefined();
    expect(geometry.flowActiveValues).toEqual(["ON", 1]);
    expect(geometry.flowSpeedMode).toBeUndefined();
    expect(geometry.flowSpeed).toBe(2000);
    expect(store.history.past.length).toBe(1);

    const beforeNoop = store.history.past.length;
    store.patchPipeGeometryStyle({ id: "pipe-1", patch: { dashed: true } });
    expect(store.history.past.length).toBe(beforeNoop);
  });
});
