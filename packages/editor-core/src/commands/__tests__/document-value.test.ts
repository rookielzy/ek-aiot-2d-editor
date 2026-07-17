import { describe, expect, it, vi } from "vitest";

import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument } from "../../types/schema";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import {
  areEditorDocumentsEqual,
  cloneAndFreezeJsonValue,
  cloneEditorDocument,
  createReadonlyEditorDocumentSnapshot,
  normalizeEditorDocument,
  validateEditorDocument,
} from "../documentValue";
import type { ReadonlyEditorDocument, ReadonlyJsonValue, ReadonlyNodeIdList } from "../types";

function assertReadonlyValueContracts(
  document: ReadonlyEditorDocument,
  output: ReadonlyJsonValue<{ nested: { ids: string[] } }>,
  nodeIds: ReadonlyNodeIdList,
): void {
  // @ts-expect-error readonly document fields cannot be assigned
  document.canvas.grid.size = 48;
  // @ts-expect-error readonly document collections cannot be mutated
  document.nodes.push(document.nodes[0]);
  // @ts-expect-error nested JSON output is readonly
  output.nested.ids.splice(0, 1);
  // @ts-expect-error selection node ID lists are readonly
  nodeIds.push("node-2");
}

void assertReadonlyValueContracts;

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

function buildTypedDocument(): EditorDocument {
  const result = validateEditorDocument(buildDocument());
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function expectAllReachableContainersFrozen(value: unknown, visited = new Set<object>()): void {
  if (typeof value !== "object" || value === null || visited.has(value)) return;
  visited.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value)) {
    expectAllReachableContainersFrozen(child, visited);
  }
}

function attemptFrozenMutation(mutation: () => void): void {
  try {
    mutation();
  } catch {
    // Strict mode may throw while other engines report a failed write.
  }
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

  it.each([
    [
      "root nodes hole",
      (input: Record<string, unknown>) => {
        input.nodes = new Array(1);
      },
      "nodes[0]",
    ],
    [
      "root nodes undefined",
      (input: Record<string, unknown>) => {
        input.nodes = [undefined];
      },
      "nodes[0]",
    ],
    [
      "root nodes accessor",
      (input: Record<string, unknown>) => {
        const nodes: unknown[] = [];
        Object.defineProperty(nodes, "0", {
          enumerable: true,
          configurable: true,
          get: () => buildNode("node-1", "binding-1", "rule-1"),
        });
        nodes.length = 1;
        input.nodes = nodes;
      },
      "nodes[0]",
    ],
    [
      "nested dataBindings hole",
      (input: Record<string, unknown>) => {
        const node = (input.nodes as Array<Record<string, unknown>>)[0];
        if (!node) throw new Error("Expected node fixture");
        const businessData = node.businessData as Record<string, unknown>;
        businessData.dataBindings = new Array(1);
      },
      "nodes[0].businessData.dataBindings[0]",
    ],
  ])("拒绝 schema 数组的 %s 并保留 index path", (_label, mutate, path) => {
    const input = buildDocument();
    mutate(input);
    expectFailure(input, path, "invalid-type");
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

describe("canonical EditorDocument operations", () => {
  it("normalize 幂等、保留数组顺序且不调用随机 ID 生成器", () => {
    const randomUuid = vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(() => {
      throw new Error("normalization must not allocate IDs");
    });

    try {
      const input = buildTypedDocument();
      const first = normalizeEditorDocument(input);
      const second = normalizeEditorDocument(first);

      expect(second).toEqual(first);
      expect(cloneEditorDocument(second)).toEqual(first);
      expect(second.nodes.map((node) => node.id)).toEqual(["node-1"]);
      expect(second.nodes[0]?.geometryData?.points).toEqual([
        { x: 0, y: 0 },
        { x: 100, y: 50 },
      ]);
      expect(second.runtimeDatasets?.[0]?.request.query.map((entry) => entry.id)).toEqual([
        "entry-1",
      ]);
      expect(validateEditorDocument(second).ok).toBe(true);
      expect(randomUuid).not.toHaveBeenCalled();
    } finally {
      randomUuid.mockRestore();
    }
  });

  it("normalize 逐字保留各身份命名空间的合法 ID", () => {
    const input = buildDocument();
    input.nodes = [buildNode(" node-1 ", " binding-1 ", " rule-1 ")];
    const dataset = buildDataset(" dataset-1 ");
    const request = dataset.request as Record<string, unknown>;
    request.query = [{ id: " query-1 ", key: "site", value: "a", enabled: true }];
    request.headers = [{ id: " header-1 ", key: "Authorization", value: "b", enabled: true }];
    input.runtimeDatasets = [dataset];

    const validated = validateEditorDocument(input);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    const normalized = normalizeEditorDocument(validated.value);
    expect(normalized.nodes[0]?.id).toBe(" node-1 ");
    expect(normalized.nodes[0]?.businessData.dataBindings[0]?.id).toBe(" binding-1 ");
    expect(normalized.nodes[0]?.runtimeStyle?.visualRules?.[0]?.id).toBe(" rule-1 ");
    expect(normalized.runtimeDatasets?.[0]?.id).toBe(" dataset-1 ");
    expect(normalized.runtimeDatasets?.[0]?.request.query[0]?.id).toBe(" query-1 ");
    expect(normalized.runtimeDatasets?.[0]?.request.headers[0]?.id).toBe(" header-1 ");
  });

  it("省略空 collection 和 undefined optional keys", () => {
    const input = buildTypedDocument();
    const node = input.nodes[0];
    const dataset = input.runtimeDatasets?.[0];
    if (!node || !node.geometryData || !dataset) throw new Error("Expected complete fixture");

    node.runtimeStyle = { visualRules: [] };
    node.geometryData.flowEnabled = undefined;
    node.geometryData.flowBindingKey = undefined;
    node.geometryData.flowSpeedMode = undefined;
    node.geometryData.flowSpeed = undefined;
    node.geometryData.flowSpeedBindingKey = undefined;
    node.businessData.deviceInfo.deviceId = undefined;
    node.businessData.deviceInfo.deviceName = undefined;
    const binding = node.businessData.dataBindings[0];
    if (!binding) throw new Error("Expected binding fixture");
    binding.format.prefix = undefined;
    binding.format.suffix = undefined;
    dataset.request.bodyJson = undefined;

    const normalized = normalizeEditorDocument(input);
    const normalizedNode = normalized.nodes[0];
    const normalizedGeometry = normalizedNode?.geometryData;
    const normalizedBinding = normalizedNode?.businessData.dataBindings[0];
    const normalizedDataset = normalized.runtimeDatasets?.[0];

    expect(normalizedNode).not.toHaveProperty("runtimeStyle");
    expect(normalizedGeometry).not.toHaveProperty("flowEnabled");
    expect(normalizedGeometry).not.toHaveProperty("flowBindingKey");
    expect(normalizedGeometry).not.toHaveProperty("flowSpeedMode");
    expect(normalizedGeometry).not.toHaveProperty("flowSpeed");
    expect(normalizedGeometry).not.toHaveProperty("flowSpeedBindingKey");
    expect(normalizedNode?.businessData.deviceInfo).not.toHaveProperty("deviceId");
    expect(normalizedNode?.businessData.deviceInfo).not.toHaveProperty("deviceName");
    expect(normalizedBinding?.format).not.toHaveProperty("prefix");
    expect(normalizedBinding?.format).not.toHaveProperty("suffix");
    expect(normalizedDataset?.request).not.toHaveProperty("bodyJson");

    const withoutDatasets = normalizeEditorDocument({ ...input, runtimeDatasets: [] });
    expect(withoutDatasets).not.toHaveProperty("runtimeDatasets");
    expect(normalizeEditorDocument(normalized)).toEqual(normalized);
  });

  it("文档 equality 忽略对象键插入顺序但保留数组顺序语义", () => {
    const document = normalizeEditorDocument(buildTypedDocument());
    const clone = cloneEditorDocument(document);
    const reorderedKeys: EditorDocument = {
      nodes: clone.nodes,
      canvas: clone.canvas,
      schemaVersion: clone.schemaVersion,
      ...(clone.runtimeDatasets ? { runtimeDatasets: clone.runtimeDatasets } : {}),
    };

    expect(areEditorDocumentsEqual(document, clone)).toBe(true);
    expect(areEditorDocumentsEqual(document, reorderedKeys)).toBe(true);

    const changedDocuments: EditorDocument[] = [];

    const canvasChanged = cloneEditorDocument(document);
    canvasChanged.canvas.grid.size += 1;
    changedDocuments.push(canvasChanged);

    const nodeChanged = cloneEditorDocument(document);
    const changedNode = nodeChanged.nodes[0];
    if (!changedNode) throw new Error("Expected node fixture");
    changedNode.visual.x += 1;
    changedDocuments.push(nodeChanged);

    const bindingChanged = cloneEditorDocument(document);
    const changedBinding = bindingChanged.nodes[0]?.businessData.dataBindings[0];
    if (!changedBinding) throw new Error("Expected binding fixture");
    changedBinding.format.precision += 1;
    changedDocuments.push(bindingChanged);

    const ruleChanged = cloneEditorDocument(document);
    const changedRule = ruleChanged.nodes[0]?.runtimeStyle?.visualRules?.[0];
    if (!changedRule || changedRule.mode !== "threshold") throw new Error("Expected rule fixture");
    const changedCase = changedRule.cases[0];
    if (!changedCase) throw new Error("Expected rule case fixture");
    changedCase.value = "#00ff00";
    changedDocuments.push(ruleChanged);

    const pipeChanged = cloneEditorDocument(document);
    const changedPoint = pipeChanged.nodes[0]?.geometryData?.points[0];
    if (!changedPoint) throw new Error("Expected pipe point fixture");
    changedPoint.x += 1;
    changedDocuments.push(pipeChanged);

    const datasetChanged = cloneEditorDocument(document);
    const changedDataset = datasetChanged.runtimeDatasets?.[0];
    if (!changedDataset) throw new Error("Expected dataset fixture");
    changedDataset.mapping = { mode: "object", objectPath: "other" };
    changedDocuments.push(datasetChanged);

    const pointsReordered = cloneEditorDocument(document);
    const geometry = pointsReordered.nodes[0]?.geometryData;
    if (!geometry) throw new Error("Expected pipe fixture");
    geometry.points.reverse();
    changedDocuments.push(pointsReordered);

    const requestEntriesReordered = cloneEditorDocument(document);
    const query = requestEntriesReordered.runtimeDatasets?.[0]?.request.query;
    if (!query) throw new Error("Expected dataset fixture");
    query.push({ id: "entry-2", key: "other", value: "b", enabled: true });
    const baselineWithEntries = cloneEditorDocument(requestEntriesReordered);
    baselineWithEntries.runtimeDatasets?.[0]?.request.query.reverse();
    expect(areEditorDocumentsEqual(requestEntriesReordered, baselineWithEntries)).toBe(false);

    for (const changed of changedDocuments) {
      expect(areEditorDocumentsEqual(document, changed)).toBe(false);
    }
  });

  it("文档 equality 遵循 JSON number roundtrip 语义", () => {
    const withNegativeZero = normalizeEditorDocument(buildTypedDocument());
    const point = withNegativeZero.nodes[0]?.geometryData?.points[0];
    if (!point) throw new Error("Expected pipe fixture");
    point.x = -0;

    const roundTripped = JSON.parse(JSON.stringify(withNegativeZero)) as EditorDocument;
    expect(Object.is(roundTripped.nodes[0]?.geometryData?.points[0]?.x, 0)).toBe(true);
    expect(areEditorDocumentsEqual(withNegativeZero, roundTripped)).toBe(true);

    const withNaN = cloneEditorDocument(withNegativeZero);
    const otherNaN = cloneEditorDocument(withNegativeZero);
    const nanPoint = withNaN.nodes[0]?.geometryData?.points[0];
    const otherNanPoint = otherNaN.nodes[0]?.geometryData?.points[0];
    if (!nanPoint || !otherNanPoint) throw new Error("Expected pipe fixture");
    nanPoint.x = Number.NaN;
    otherNanPoint.x = Number.NaN;
    expect(areEditorDocumentsEqual(withNaN, otherNaN)).toBe(false);
  });

  it("normalize 不替换非法身份，validator 拒绝 canonical candidate", () => {
    const invalidId = buildTypedDocument();
    const binding = invalidId.nodes[0]?.businessData.dataBindings[0];
    if (!binding) throw new Error("Expected binding fixture");
    binding.id = "";
    const normalizedInvalidId = normalizeEditorDocument(invalidId);
    expect(normalizedInvalidId.nodes[0]?.businessData.dataBindings[0]?.id).toBe("");
    expectFailure(normalizedInvalidId, "nodes[0].businessData.dataBindings[0].id", "out-of-range");

    const invalidNumber = buildTypedDocument();
    const point = invalidNumber.nodes[0]?.geometryData?.points[0];
    if (!point) throw new Error("Expected pipe point fixture");
    point.x = Number.NaN;
    expectFailure(
      normalizeEditorDocument(invalidNumber),
      "nodes[0].geometryData.points[0].x",
      "invalid-type",
    );
  });
});

describe("readonly document snapshots", () => {
  it("先按 schema clone，再冻结完整文档对象图", () => {
    const source = normalizeEditorDocument(buildTypedDocument());
    const sourceNode = source.nodes[0];
    const sourceGeometry = sourceNode?.geometryData;
    const sourceRule = sourceNode?.runtimeStyle?.visualRules?.[0];
    const sourceBinding = sourceNode?.businessData.dataBindings[0];
    const sourceDataset = source.runtimeDatasets?.[0];
    if (!sourceNode || !sourceGeometry || !sourceRule || !sourceBinding || !sourceDataset) {
      throw new Error("Expected complete fixture");
    }

    const snapshot = createReadonlyEditorDocumentSnapshot(source);
    const snapshotNode = snapshot.nodes[0];
    const snapshotGeometry = snapshotNode?.geometryData;
    const snapshotRule = snapshotNode?.runtimeStyle?.visualRules?.[0];
    const snapshotBinding = snapshotNode?.businessData.dataBindings[0];
    const snapshotDataset = snapshot.runtimeDatasets?.[0];
    if (
      !snapshotNode ||
      !snapshotGeometry ||
      !snapshotRule ||
      !snapshotBinding ||
      !snapshotDataset
    ) {
      throw new Error("Expected complete snapshot");
    }

    expect(snapshot).not.toBe(source);
    expect(snapshot.canvas).not.toBe(source.canvas);
    expect(snapshot.canvas.fixedSize).not.toBe(source.canvas.fixedSize);
    expect(snapshot.canvas.grid).not.toBe(source.canvas.grid);
    expect(snapshot.nodes).not.toBe(source.nodes);
    expect(snapshotNode).not.toBe(sourceNode);
    expect(snapshotNode.visual).not.toBe(sourceNode.visual);
    expect(snapshotNode.businessData).not.toBe(sourceNode.businessData);
    expect(snapshotNode.businessData.deviceInfo).not.toBe(sourceNode.businessData.deviceInfo);
    expect(snapshotNode.businessData.dataBindings).not.toBe(sourceNode.businessData.dataBindings);
    expect(snapshotBinding).not.toBe(sourceBinding);
    expect(snapshotBinding.relativeVisual).not.toBe(sourceBinding.relativeVisual);
    expect(snapshotBinding.format).not.toBe(sourceBinding.format);
    expect(snapshotGeometry).not.toBe(sourceGeometry);
    expect(snapshotGeometry.points).not.toBe(sourceGeometry.points);
    expect(snapshotGeometry.points[0]).not.toBe(sourceGeometry.points[0]);
    expect(snapshotGeometry.flowActiveValues).not.toBe(sourceGeometry.flowActiveValues);
    expect(snapshotGeometry.flowReverseValues).not.toBe(sourceGeometry.flowReverseValues);
    expect(snapshotNode.runtimeStyle).not.toBe(sourceNode.runtimeStyle);
    expect(snapshotNode.runtimeStyle?.visualRules).not.toBe(sourceNode.runtimeStyle?.visualRules);
    expect(snapshotRule).not.toBe(sourceRule);
    expect(snapshotRule.cases).not.toBe(sourceRule.cases);
    expect(snapshotRule.cases[0]).not.toBe(sourceRule.cases[0]);
    if (snapshotRule.mode !== "threshold" || sourceRule.mode !== "threshold") {
      throw new Error("Expected threshold fixture");
    }
    expect(snapshotRule.cases[0]?.when).not.toBe(sourceRule.cases[0]?.when);
    expect(snapshot.runtimeDatasets).not.toBe(source.runtimeDatasets);
    expect(snapshotDataset).not.toBe(sourceDataset);
    expect(snapshotDataset.request).not.toBe(sourceDataset.request);
    expect(snapshotDataset.request.query).not.toBe(sourceDataset.request.query);
    expect(snapshotDataset.request.query[0]).not.toBe(sourceDataset.request.query[0]);
    expect(snapshotDataset.request.headers).not.toBe(sourceDataset.request.headers);
    expect(snapshotDataset.request.headers[0]).not.toBe(sourceDataset.request.headers[0]);
    expect(snapshotDataset.mapping).not.toBe(sourceDataset.mapping);
    expectAllReachableContainersFrozen(snapshot);

    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(source.canvas)).toBe(false);
    expect(Object.isFrozen(source.nodes)).toBe(false);
  });

  it("源值和返回值的后续 mutation 都不会改变 snapshot", () => {
    const source = normalizeEditorDocument(buildTypedDocument());
    const expected = cloneEditorDocument(source);
    const snapshot = createReadonlyEditorDocumentSnapshot(source);
    const sourceNode = source.nodes[0];
    const sourcePoint = sourceNode?.geometryData?.points[0];
    const sourceBinding = sourceNode?.businessData.dataBindings[0];
    const sourceRule = sourceNode?.runtimeStyle?.visualRules?.[0];
    const sourceDataset = source.runtimeDatasets?.[0];
    if (!sourceNode || !sourcePoint || !sourceBinding || !sourceRule || !sourceDataset) {
      throw new Error("Expected complete fixture");
    }

    source.canvas.grid.size = 99;
    sourceNode.visual.x = 999;
    sourcePoint.x = 999;
    sourceBinding.format.unit = "changed";
    sourceDataset.request.query[0]!.value = "changed";
    sourceDataset.mapping = { mode: "object", objectPath: "changed" };
    if (sourceRule.mode === "threshold") sourceRule.cases[0]!.when.min = 999;
    expect(snapshot).toEqual(expected);

    const frozenNode = snapshot.nodes[0];
    const frozenBinding = frozenNode?.businessData.dataBindings[0];
    if (!frozenNode || !frozenBinding) throw new Error("Expected complete snapshot");
    attemptFrozenMutation(() => {
      Reflect.set(snapshot.canvas.grid, "size", 777);
    });
    attemptFrozenMutation(() => {
      Reflect.set(frozenBinding.format, "unit", "mutated");
    });
    attemptFrozenMutation(() => {
      Reflect.apply(Array.prototype.push, snapshot.nodes, [frozenNode]);
    });
    attemptFrozenMutation(() => {
      Reflect.apply(Array.prototype.splice, frozenNode.businessData.dataBindings, [0, 1]);
    });
    attemptFrozenMutation(() => {
      const rules = frozenNode.runtimeStyle?.visualRules;
      if (rules) Reflect.set(rules, 0, undefined);
    });

    expect(snapshot).toEqual(expected);
    expect(source.canvas.grid.size).toBe(99);
    expect(sourceNode.businessData.dataBindings).toHaveLength(1);
  });
});

describe("JSON value isolation", () => {
  it.each([null, true, false, "value", 0, 12.5])("保留并冻结安全 primitive %#", (input) => {
    const result = cloneAndFreezeJsonValue(input);
    expect(result).toEqual({ ok: true, value: input });
  });

  it("克隆并冻结 nested object/array，且与输入引用隔离", () => {
    const input = {
      name: "result",
      nested: { values: [1, { active: true }, null] },
      empty: [] as string[],
    };
    const result = cloneAndFreezeJsonValue(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value).toEqual(input);
    expect(result.value).not.toBe(input);
    expect(result.value.nested).not.toBe(input.nested);
    expect(result.value.nested.values).not.toBe(input.nested.values);
    expect(result.value.nested.values[1]).not.toBe(input.nested.values[1]);
    expect(result.value.empty).not.toBe(input.empty);
    expect(result.value.empty).toEqual([]);
    expectAllReachableContainersFrozen(result.value);

    input.name = "changed";
    input.nested.values[1] = { active: false };
    input.empty.push("node-1");
    expect(result.value).toEqual({
      name: "result",
      nested: { values: [1, { active: true }, null] },
      empty: [],
    });

    attemptFrozenMutation(() => {
      Reflect.set(result.value.nested, "values", []);
    });
    attemptFrozenMutation(() => {
      Reflect.apply(Array.prototype.push, result.value.empty, ["node-2"]);
    });
    expect(result.value).toEqual({
      name: "result",
      nested: { values: [1, { active: true }, null] },
      empty: [],
    });
  });

  it("保留 absent 与 frozen empty list 的区别", () => {
    const absent = cloneAndFreezeJsonValue({});
    const empty = cloneAndFreezeJsonValue({ nodeIds: [] });
    expect(absent.ok).toBe(true);
    expect(empty.ok).toBe(true);
    if (!absent.ok || !empty.ok) return;

    expect(Object.prototype.hasOwnProperty.call(absent.value, "nodeIds")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(empty.value, "nodeIds")).toBe(true);
    expect(empty.value.nodeIds).toEqual([]);
    expect(Object.isFrozen(empty.value.nodeIds)).toBe(true);
  });

  it.each([
    ["function", () => undefined, "invalid-type", "$"],
    ["Date", new Date("2026-07-17T00:00:00.000Z"), "non-plain-object", "$"],
    ["Map", new Map([["key", "value"]]), "non-plain-object", "$"],
    ["DOM node", document.createElement("div"), "non-plain-object", "$"],
    ["undefined array item", ["valid", undefined], "undefined-array-item", "$[1]"],
  ])("拒绝 %s 且返回结构化错误", (_label, input, category, path) => {
    const result = cloneAndFreezeJsonValue(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.category).toBe(category);
    expect(result.error.path).toBe(path);
    expect(result.error.message).toContain(path);
    expect(result).not.toHaveProperty("value");
  });

  it.each([
    ["NaN", { value: Number.NaN }, "non-finite-number", "$.value"],
    ["positive Infinity", { value: Number.POSITIVE_INFINITY }, "non-finite-number", "$.value"],
    ["negative Infinity", { value: Number.NEGATIVE_INFINITY }, "non-finite-number", "$.value"],
  ])("拒绝 %s JSON number 并返回字段路径", (_label, input, category, path) => {
    const result = cloneAndFreezeJsonValue(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.category).toBe(category);
    expect(result.error.path).toBe(path);
  });

  it.each([
    ["sparse array", (() => new Array(1))(), "undefined-array-item", "$[0]"],
    [
      "accessor array",
      (() => {
        const value: unknown[] = [];
        Object.defineProperty(value, "0", { enumerable: true, get: () => "hidden" });
        value.length = 1;
        return value;
      })(),
      "undefined-array-item",
      "$[0]",
    ],
    ["named array property", Object.assign(["value"], { label: "named" }), "invalid-property", "$"],
    [
      "symbol array property",
      (() => {
        const value = ["value"];
        Object.defineProperty(value, Symbol("metadata"), { value: true });
        return value;
      })(),
      "invalid-property",
      "$",
    ],
    [
      "non-enumerable object property",
      (() => {
        const value: Record<string, unknown> = {};
        Object.defineProperty(value, "hidden", { value: true });
        return value;
      })(),
      "invalid-property",
      "$.hidden",
    ],
    [
      "accessor object property",
      (() => {
        const value: Record<string, unknown> = {};
        Object.defineProperty(value, "hidden", { enumerable: true, get: () => true });
        return value;
      })(),
      "invalid-property",
      "$.hidden",
    ],
  ])("拒绝 %s 的非 JSON property shape", (_label, input, category, path) => {
    const result = cloneAndFreezeJsonValue(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.category).toBe(category);
    expect(result.error.path).toBe(path);
  });

  it("将 throwing Proxy 折叠为稳定的 property-access-error", () => {
    const input = new Proxy(
      {},
      {
        getPrototypeOf: () => {
          throw new Error("blocked");
        },
      },
    );

    const result = cloneAndFreezeJsonValue(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.category).toBe("property-access-error");
    expect(result.error.path).toBe("$");
  });

  it("接受 null-prototype JSON object 并返回隔离冻结副本", () => {
    const input = Object.create(null) as Record<string, unknown>;
    input.nested = { value: 1 };

    const result = cloneAndFreezeJsonValue(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({ nested: { value: 1 } });
    expect(result.value).not.toBe(input);
    expectAllReachableContainersFrozen(result.value);
  });

  it("拒绝 cyclic object 并报告回边路径", () => {
    const input: Record<string, unknown> = { nested: {} };
    (input.nested as Record<string, unknown>).parent = input;

    const result = cloneAndFreezeJsonValue(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.category).toBe("cyclic-reference");
    expect(result.error.path).toBe("$.nested.parent");
    expect(result.error.firstPath).toBe("$");
    expect(result).not.toHaveProperty("value");
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(input.nested)).toBe(false);
  });
});
