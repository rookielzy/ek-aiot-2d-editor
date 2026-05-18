import { describe, expect, it } from "vitest";

import { buildEditorAgentContext } from "../context/buildEditorAgentContext";
import { createDocument, createNode } from "./test-fixtures";

describe("buildEditorAgentContext", () => {
  it("从文档、选中态、dataset 和 required keys 构建紧凑上下文", () => {
    const document = createDocument();

    const context = buildEditorAgentContext({
      document,
      selectedNodeIds: ["node-pipe", "missing-node"],
      runtimeDatasetVariableNames: ["tenant", "token", "tenant"],
    });

    expect(context.document.nodeCount).toBe(2);
    expect(context.document.nodeCountsByType).toEqual({ pipe_path: 1, rect: 1 });
    expect(context.selectedNodes.map((node) => node.id)).toEqual(["node-pipe"]);
    expect(context.missingSelectedNodeIds).toEqual(["missing-node"]);
    expect(context.datasets).toMatchObject([
      {
        id: "dataset-1",
        enabled: true,
        urlConfigured: true,
        includeRequiredKeys: true,
        requiredKeysParamNameConfigured: true,
      },
    ]);
    expect(new Set(context.document.requiredBindingKeys.keys)).toEqual(
      new Set(["dev-1:temp", "dev-1:alarm", "dev-2:flow", "dev-2:speed"]),
    );
    expect(context.runtimeDatasetVariables.names).toEqual(["tenant", "token"]);
  });

  it("汇总管道 flow key 和 value-mode speed key", () => {
    const context = buildEditorAgentContext({ document: createDocument() });
    const pipe = context.nodes.find((node) => node.id === "node-pipe");

    expect(pipe?.pipeFlow).toMatchObject({
      enabled: true,
      flowBindingKey: "dev-2:flow",
      flowSpeedMode: "value",
      flowSpeedBindingKey: "dev-2:speed",
    });
    expect(pipe?.dataBindings).toEqual([]);
  });

  it("没有传入 materials 时内置图形为 built-in，自定义物料为 unknown", () => {
    const document = createDocument({
      nodes: [createNode(), createNode({ id: "node-pump", type: "pump", name: "水泵" })],
    });

    const context = buildEditorAgentContext({ document });

    expect(context.materials.supplied).toBe(false);
    expect(context.nodes.find((node) => node.id === "node-boiler")?.materialResolution).toBe(
      "built-in",
    );
    expect(context.nodes.find((node) => node.id === "node-pump")?.materialResolution).toBe(
      "unknown",
    );
  });

  it("传入 materials 时报告无法解析的自定义物料类型", () => {
    const document = createDocument({
      nodes: [createNode({ id: "node-pump", type: "pump", name: "水泵" })],
    });

    const context = buildEditorAgentContext({
      document,
      materials: [
        {
          type: "fan",
          name: "风机",
          category: "hvac",
          thumbnail: "",
          defaultVisual: { width: 80, height: 80, renderType: "svg" },
        },
      ],
    });

    expect(context.materials.supplied).toBe(true);
    expect(context.materials.unresolvedTypes).toEqual(["pump"]);
    expect(context.nodes[0]?.materialResolution).toBe("missing");
  });

  it("上下文不输出 runtime dataset secret/header/body values", () => {
    const context = buildEditorAgentContext({
      document: createDocument(),
      runtimeDatasetVariableNames: ["tenant", "token"],
    });

    expect(JSON.stringify(context)).not.toContain("secret-token");
    expect(JSON.stringify(context)).not.toContain("Bearer");
    expect(context.runtimeDatasetVariables.names).toEqual(["tenant", "token"]);
  });
});
