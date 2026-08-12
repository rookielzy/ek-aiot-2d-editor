import { describe, expect, it } from "vitest";

import { parsePipeFlowValueList } from "../hooks/usePipeStyleDraft";
import { stringifyRuleCaseValue, valueKindForTarget } from "../hooks/useRuntimeRuleDrafts";
import { MaterialMergeStrategy, resolveReactEditorMaterials } from "../materials/resolve";
import { createBuiltinMaterials } from "../materials";

describe("panel draft helpers", () => {
  it("parsePipeFlowValueList 支持英文/中文逗号，并转换 boolean/number/string", () => {
    expect(parsePipeFlowValueList("true, false，1, open")).toEqual([true, false, 1, "open"]);
  });

  it("runtime rule helper 保留 target value kind 与 visible draft 映射", () => {
    expect(valueKindForTarget("fill")).toBe("color");
    expect(valueKindForTarget("opacity")).toBe("number01");
    expect(valueKindForTarget("visible")).toBe("visible");
    expect(stringifyRuleCaseValue(true)).toBe("show");
    expect(stringifyRuleCaseValue(false)).toBe("hide");
    expect(stringifyRuleCaseValue(0.5)).toBe("0.5");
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
