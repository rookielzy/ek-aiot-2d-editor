import { describe, expect, it, vi } from "vitest";

import type { MaterialItem } from "../../types/schema";
import { MaterialCategory } from "../../types/schema";
import { addNodeFromMaterial, createHeadlessState, setMaterials } from "../index";

function buildMaterial(
  params: Pick<MaterialItem, "type" | "name"> & Partial<MaterialItem>,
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

function mockRandomUUIDSequence(ids: string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const next = ids[index] ?? `uuid-${index}`;
    index += 1;
    return next as UUID;
  });
}

describe("headless material/node actions", () => {
  it("setMaterials clones input array", () => {
    const state = createHeadlessState();
    const input: MaterialItem[] = [buildMaterial({ type: "rect", name: "矩形" })];
    setMaterials(state, input);

    input[0]!.name = "mutated";
    expect(state.materials[0]!.name).toBe("矩形");
  });

  it("addNodeFromMaterial centers around drop point + increments zIndex + checkpoints history", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          {
            id: "seed-1",
            type: "rect",
            name: "seed",
            visual: {
              x: 0,
              y: 0,
              width: 120,
              height: 80,
              rotation: 0,
              zIndex: 5,
              scaleX: 1,
              scaleY: 1,
              opacity: 1,
              visible: true,
              fill: "#0f172a",
              stroke: "#000000",
              strokeWidth: 0,
            },
            businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
          },
        ],
      },
    });

    setMaterials(state, [buildMaterial({ type: "rect", name: "矩形" })]);
    mockRandomUUIDSequence(["node-1"]);

    const id = addNodeFromMaterial(state, { materialType: "rect", dropWorld: { x: 100, y: 200 } });
    expect(id).toBe("node-1");
    expect(state.nodes.find((n) => n.id === "node-1")?.visual).toMatchObject({
      x: 20,
      y: 152,
      width: 160,
      height: 96,
      zIndex: 6,
    });
    expect(state.history.past.length).toBe(1);
  });

  it("addNodeFromMaterial uses supplied multi-line fallback for text_multi", () => {
    const state = createHeadlessState();
    setMaterials(state, [buildMaterial({ type: "text_multi", name: "多行文本" })]);
    mockRandomUUIDSequence(["node-1"]);

    const id = addNodeFromMaterial(state, {
      materialType: "text_multi",
      dropWorld: { x: 100, y: 200 },
      textMultiFallback: "Hello\nWorld",
    });
    expect(id).toBe("node-1");
    expect(state.nodes.find((n) => n.id === "node-1")?.name).toBe("Hello\nWorld");
  });

  it("edge cases: unknown material/non-finite drop/empty catalog returns null and does not checkpoint history", () => {
    const state = createHeadlessState();

    const unknown = addNodeFromMaterial(state, {
      materialType: "missing",
      dropWorld: { x: 100, y: 200 },
    });
    expect(unknown).toBeNull();
    expect(state.history.past.length).toBe(0);

    setMaterials(state, [buildMaterial({ type: "rect", name: "矩形" })]);
    const nonFinite = addNodeFromMaterial(state, {
      materialType: "rect",
      dropWorld: { x: Number.NaN, y: 200 },
    });
    expect(nonFinite).toBeNull();
    expect(state.history.past.length).toBe(0);

    state.materials = [];
    const emptyCatalog = addNodeFromMaterial(state, {
      materialType: "rect",
      dropWorld: { x: 100, y: 200 },
    });
    expect(emptyCatalog).toBeNull();
    expect(state.history.past.length).toBe(0);
  });
});
