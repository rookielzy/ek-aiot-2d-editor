import { describe, expect, it } from "vitest";

import { parsePipeFlowValues } from "@ek-aiot/2d-editor-core";
import { MaterialMergeStrategy, resolveReactEditorMaterials } from "../materials/resolve";
import { createBuiltinMaterials } from "../materials";

describe("panel draft helpers", () => {
  it("parsePipeFlowValues 支持英文/中文逗号，并转换 boolean/number/string", () => {
    expect(parsePipeFlowValues("001, 1")).toEqual(["001", 1]);
    expect(parsePipeFlowValues("true, false，1, open")).toEqual([true, false, 1, "open"]);
  });

  it("resolveReactEditorMaterials 支持 append 覆盖、replace 只保留宿主物料且 clone 输入", () => {
    const builtin = createBuiltinMaterials();
    const host = {
      ...builtin[0],
      name: "Host Rect",
      defaultVisual: { width: 10, height: 20, renderType: "rect" as const },
      connectionPorts: [
        {
          id: "outlet",
          name: " Outlet ",
          role: "outlet" as const,
          category: " process-pipe ",
          position: { x: 1, y: 0.5 },
          outward: { x: 3, y: 4 },
        },
      ],
    };

    const appended = resolveReactEditorMaterials({
      builtinMaterials: builtin,
      runtimeMaterials: [host],
      strategy: MaterialMergeStrategy.APPEND,
    });
    expect(appended[0]?.name).toBe("Host Rect");
    expect(appended.length).toBe(builtin.length);

    const replaced = resolveReactEditorMaterials({
      builtinMaterials: builtin,
      runtimeMaterials: [host],
      strategy: MaterialMergeStrategy.REPLACE,
    });
    expect(replaced).toHaveLength(1);
    host.name = "Mutated";
    expect(replaced[0]?.name).toBe("Host Rect");
    expect(replaced[0]?.connectionPorts?.[0]).toMatchObject({
      name: "Outlet",
      category: "process-pipe",
      outward: { x: 0.6, y: 0.8 },
    });
  });
});
