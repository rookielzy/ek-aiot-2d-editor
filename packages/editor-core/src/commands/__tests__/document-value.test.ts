import { describe, expect, it } from "vitest";

import { validateEditorDocument } from "../documentValue";
import { EditorSchemaVersion } from "../../types/schema";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";

function buildDocument(): Record<string, unknown> {
  return {
    schemaVersion: EditorSchemaVersion,
    ignoredRootField: "not projected",
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [buildNode("node-1", "binding-1", "rule-1")],
    runtimeDatasets: [buildDataset("dataset-1")],
  };
}

function buildNode(id: unknown, bindingId: unknown, ruleId: unknown): Record<string, unknown> {
  return {
    id,
    type: "pipe_path",
    name: "管道",
    ignoredNodeField: true,
    visual: {
      x: 10,
      y: 20,
      width: 300,
      height: 120,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#111827",
      strokeWidth: 2,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 50 },
      ],
      cornerRadius: 4,
      dashed: false,
      arrowStart: false,
      arrowEnd: true,
      flowEnabled: true,
      flowBindingKey: "flow",
      flowActiveValues: [true, 1, "on"],
      flowReverseValues: [false],
      flowSpeedMode: "value",
      flowSpeed: 2,
      flowSpeedBindingKey: "speed",
    },
    runtimeStyle: {
      visualRules: [
        {
          id: ruleId,
          propertyId: "temperature",
          target: "fill",
          mode: "threshold",
          cases: [{ when: { min: 20, max: 40 }, value: "#ef4444" }],
        },
      ],
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [
        {
          id: bindingId,
          propertyId: "temperature",
          propertyName: "温度",
          relativeVisual: {
            x: 0,
            y: 0,
            fontSize: 14,
            fill: "#111111",
            fontFamily: "sans-serif",
            align: "left",
            visible: true,
          },
          format: { unit: "C", precision: 1 },
        },
      ],
    },
  };
}

function buildDataset(id: unknown): Record<string, unknown> {
  return {
    id,
    name: "Runtime API",
    enabled: true,
    request: {
      method: "GET",
      url: "https://example.com/runtime",
      query: [{ id: "entry-1", key: "site", value: "a", enabled: true }],
      headers: [{ id: "entry-1", key: "Authorization", value: "b", enabled: true }],
      includeRequiredKeys: false,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

function expectFailure(
  input: unknown,
  path: string,
  category?: string,
): Extract<ReturnType<typeof validateEditorDocument>, { ok: false }> {
  const result = validateEditorDocument(input);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected validation failure");
  expect(result.error.path).toBe(path);
  if (category) expect(result.error.category).toBe(category);
  expect(result.error.message).toContain(path);
  return result;
}

describe("validateEditorDocument", () => {
  it("与字符串入口共享已知字段投影并保留有序集合", () => {
    const input = buildDocument();
    const objectResult = validateEditorDocument(input);
    const stringResult = parseEditorDocumentJson(JSON.stringify(input));

    expect(objectResult.ok).toBe(true);
    expect(stringResult.ok).toBe(true);
    if (!objectResult.ok || !stringResult.ok) return;

    expect(objectResult.value).toEqual(stringResult.value);
    expect(objectResult.value).not.toHaveProperty("ignoredRootField");
    expect(objectResult.value.nodes[0]).not.toHaveProperty("ignoredNodeField");
    expect(objectResult.value.nodes[0]?.geometryData?.points).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 50 },
    ]);
    expect(objectResult.value.runtimeDatasets?.[0]?.request.query[0]?.id).toBe("entry-1");
  });

  it("合法 ID 保留原始字符串且不静默 trim", () => {
    const input = buildDocument();
    input.nodes = [buildNode(" node-1 ", " binding-1 ", " rule-1 ")];
    const dataset = buildDataset(" dataset-1 ");
    const request = dataset.request as Record<string, unknown>;
    request.query = [{ id: " query-1 ", key: "site", value: "a", enabled: true }];
    request.headers = [{ id: " header-1 ", key: "Authorization", value: "b", enabled: true }];
    input.runtimeDatasets = [dataset];

    const result = validateEditorDocument(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.nodes[0]?.id).toBe(" node-1 ");
    expect(result.value.nodes[0]?.businessData.dataBindings[0]?.id).toBe(" binding-1 ");
    expect(result.value.nodes[0]?.runtimeStyle?.visualRules?.[0]?.id).toBe(" rule-1 ");
    expect(result.value.runtimeDatasets?.[0]?.id).toBe(" dataset-1 ");
    expect(result.value.runtimeDatasets?.[0]?.request.query[0]?.id).toBe(" query-1 ");
    expect(result.value.runtimeDatasets?.[0]?.request.headers[0]?.id).toBe(" header-1 ");
  });

  it.each([
    [undefined, "missing-field"],
    [42, "invalid-type"],
    ["", "out-of-range"],
    ["   ", "out-of-range"],
  ])("拒绝非法 node id %#", (id, category) => {
    const input = buildDocument();
    input.nodes = [buildNode(id, "binding-1", "rule-1")];
    expectFailure(input, "nodes[0].id", category);
  });

  it.each([
    ["businessData.dataBindings", "binding"],
    ["runtimeStyle.visualRules", "rule"],
  ])("拒绝空白 node-local %s id", (collection, kind) => {
    const input = buildDocument();
    input.nodes = [
      buildNode("node-1", kind === "binding" ? "  " : "binding-1", kind === "rule" ? "" : "rule-1"),
    ];
    expectFailure(input, `nodes[0].${collection}[0].id`, "out-of-range");
  });

  it.each([
    ["dataset", "runtimeDatasets[0].id"],
    ["query", "runtimeDatasets[0].request.query[0].id"],
    ["headers", "runtimeDatasets[0].request.headers[0].id"],
  ])("拒绝空白 %s id", (kind, path) => {
    const input = buildDocument();
    const dataset = buildDataset(kind === "dataset" ? " " : "dataset-1");
    const request = dataset.request as Record<string, unknown>;
    if (kind === "query") {
      request.query = [{ id: "", key: "site", value: "a", enabled: true }];
    }
    if (kind === "headers") {
      request.headers = [{ id: "   ", key: "Authorization", value: "b", enabled: true }];
    }
    input.runtimeDatasets = [dataset];
    expectFailure(input, path, "out-of-range");
  });

  it("重复 node 和 dataset id 指向第二项并携带首次路径", () => {
    const nodeInput = buildDocument();
    nodeInput.nodes = [
      buildNode("same", "binding-1", "rule-1"),
      buildNode("same", "binding-2", "rule-2"),
    ];
    const duplicateNode = expectFailure(nodeInput, "nodes[1].id", "duplicate-id");
    expect(duplicateNode.error.firstPath).toBe("nodes[0].id");

    const datasetInput = buildDocument();
    datasetInput.runtimeDatasets = [buildDataset("same"), buildDataset("same")];
    const duplicateDataset = expectFailure(datasetInput, "runtimeDatasets[1].id", "duplicate-id");
    expect(duplicateDataset.error.firstPath).toBe("runtimeDatasets[0].id");
  });

  it("node-local ID 只在所属 node 的同类 collection 内唯一", () => {
    const valid = buildDocument();
    valid.nodes = [buildNode("node-1", "local", "local"), buildNode("node-2", "local", "local")];
    expect(validateEditorDocument(valid).ok).toBe(true);

    const duplicateBinding = buildDocument();
    const node = buildNode("node-1", "local", "rule-1");
    const businessData = node.businessData as Record<string, unknown>;
    businessData.dataBindings = [
      ...(businessData.dataBindings as unknown[]),
      {
        ...((businessData.dataBindings as Array<Record<string, unknown>>)[0] ?? {}),
        id: "local",
      },
    ];
    duplicateBinding.nodes = [node];
    const result = expectFailure(
      duplicateBinding,
      "nodes[0].businessData.dataBindings[1].id",
      "duplicate-id",
    );
    expect(result.error.firstPath).toBe("nodes[0].businessData.dataBindings[0].id");
  });

  it("拒绝同一 node 内重复 visual-rule ID", () => {
    const input = buildDocument();
    const node = buildNode("node-1", "binding-1", "same");
    const runtimeStyle = node.runtimeStyle as Record<string, unknown>;
    const rules = runtimeStyle.visualRules as Array<Record<string, unknown>>;
    runtimeStyle.visualRules = [rules[0], { ...(rules[0] ?? {}) }];
    input.nodes = [node];

    const result = expectFailure(input, "nodes[0].runtimeStyle.visualRules[1].id", "duplicate-id");
    expect(result.error.firstPath).toBe("nodes[0].runtimeStyle.visualRules[0].id");
  });

  it("query 和 headers 分别校验唯一性，允许跨 collection 复用 ID", () => {
    const input = buildDocument();
    expect(validateEditorDocument(input).ok).toBe(true);

    const duplicate = buildDocument();
    const dataset = buildDataset("dataset-1");
    const request = dataset.request as Record<string, unknown>;
    request.query = [
      { id: "same", key: "a", value: "1", enabled: true },
      { id: "same", key: "b", value: "2", enabled: true },
    ];
    duplicate.runtimeDatasets = [dataset];
    const result = expectFailure(
      duplicate,
      "runtimeDatasets[0].request.query[1].id",
      "duplicate-id",
    );
    expect(result.error.firstPath).toBe("runtimeDatasets[0].request.query[0].id");
  });

  it("拒绝同一 dataset 内重复 header ID", () => {
    const input = buildDocument();
    const dataset = buildDataset("dataset-1");
    const request = dataset.request as Record<string, unknown>;
    request.headers = [
      { id: "same", key: "a", value: "1", enabled: true },
      { id: "same", key: "b", value: "2", enabled: true },
    ];
    input.runtimeDatasets = [dataset];

    const result = expectFailure(input, "runtimeDatasets[0].request.headers[1].id", "duplicate-id");
    expect(result.error.firstPath).toBe("runtimeDatasets[0].request.headers[0].id");
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "对象入口拒绝非有限 schema 数字 %s",
    (value) => {
      const input = buildDocument();
      const canvas = input.canvas as Record<string, unknown>;
      canvas.grid = { ...(canvas.grid as Record<string, unknown>), opacity: value };
      expectFailure(input, "canvas.grid.opacity", "invalid-type");
    },
  );
});
