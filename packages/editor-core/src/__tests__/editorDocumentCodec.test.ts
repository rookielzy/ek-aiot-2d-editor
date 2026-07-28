import { describe, expect, it } from "vitest";

import { CommandManager, createReplaceDocumentCommand } from "../commands";
import { parseEditorDocumentJson } from "../utils/editorDocumentCodec";
import { EditorSchemaVersion } from "../types/schema";

function buildValidDocument(): Record<string, unknown> {
  return {
    schemaVersion: EditorSchemaVersion,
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
    nodes: [
      {
        id: "node-1",
        type: "text_single",
        name: "温度文本",
        visual: {
          x: 120,
          y: 80,
          width: 240,
          height: 64,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#0f172a",
          stroke: "#1e293b",
          strokeWidth: 1,
        },
        runtimeStyle: {
          visualRules: [
            {
              id: "rule-1",
              propertyId: "temp",
              target: "fill",
              mode: "threshold",
              cases: [{ when: { min: 25 }, value: "#ef4444" }],
            },
          ],
        },
        businessData: {
          deviceInfo: {
            isBound: true,
            deviceId: "device-1",
            deviceName: "温湿度传感器",
          },
          dataBindings: [
            {
              id: "binding-1",
              propertyId: "temp",
              propertyName: "温度",
              relativeVisual: {
                x: 4,
                y: 6,
                fontSize: 14,
                fill: "#111111",
                fontFamily: "Noto Sans",
                align: "left",
                visible: true,
              },
              format: {
                unit: "℃",
                precision: 1,
                prefix: "",
                suffix: "",
              },
            },
          ],
        },
      },
    ],
  };
}

function buildRuntimeDataset(): Record<string, unknown> {
  return {
    id: "dataset-1",
    name: "Runtime API",
    enabled: true,
    request: {
      method: "POST",
      url: "https://example.com/runtime/${tenant}",
      query: [{ id: "query-1", key: "site", value: "${siteId}", enabled: true }],
      headers: [{ id: "header-1", key: "Authorization", value: "Bearer ${token}", enabled: true }],
      bodyJson: '{"keys":"${keys}"}',
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: {
      mode: "array",
      arrayPath: "data.items",
      keyField: "key",
      valueField: "value",
    },
  };
}

function buildSemanticPipeDocument(): Record<string, unknown> {
  const document = buildValidDocument();
  const template = (document.nodes as Array<Record<string, unknown>>)[0];
  if (!template) throw new Error("Expected node fixture");

  const source = {
    ...template,
    id: "pump-1",
    type: "pump",
    name: "循环泵",
    ports: [
      {
        id: "outlet",
        direction: "output",
        medium: "water",
        role: "supply",
        anchor: { x: 1, y: 0.5 },
      },
    ],
    runtimeStyle: undefined,
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
  const target = {
    ...template,
    id: "tank-1",
    type: "water_tank",
    name: "水箱",
    ports: [
      {
        id: "inlet",
        direction: "input",
        medium: "water",
        role: "return",
        anchor: { x: 0, y: 0.5 },
      },
    ],
    runtimeStyle: undefined,
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
  const pipe = {
    ...template,
    id: "pipe-1",
    type: "pipe_path",
    name: "供水管",
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 120, y: 0 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: true,
    },
    connectionData: {
      source: { nodeId: "pump-1", portId: "outlet" },
      target: { nodeId: "tank-1", portId: "inlet" },
    },
    runtimeStyle: undefined,
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };

  document.nodes = [source, target, pipe];
  return document;
}

describe("parseEditorDocumentJson", () => {
  it("将 schema v1 确定性迁移为 canonical v2，且不推断纯几何管道端点", () => {
    const legacy = buildValidDocument();
    legacy.schemaVersion = 1;
    const nodes = legacy.nodes as Array<Record<string, unknown>>;
    const template = nodes[0];
    if (!template) throw new Error("Expected node fixture");

    const geometryData = {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
        { x: 80, y: 120 },
      ],
      cornerRadius: 8,
      dashed: true,
      arrowStart: false,
      arrowEnd: true,
    };
    nodes.push({
      ...template,
      id: "legacy-pipe",
      type: "pipe_path",
      name: "旧版几何管道",
      geometryData,
      runtimeStyle: undefined,
      businessData: {
        deviceInfo: {
          isBound: false,
        },
        dataBindings: [],
      },
    });

    const result = parseEditorDocumentJson(JSON.stringify(legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.schemaVersion).toBe(2);
    expect(result.value.nodes[0]?.businessData.dataBindings[0]?.status).toBe("legacy");
    const pipe = result.value.nodes.find((node) => node.id === "legacy-pipe");
    expect(pipe?.geometryData).toEqual(geometryData);
    expect(pipe).not.toHaveProperty("connectionData");
  });

  it("迁移 schema v1 时剥离仅属于 v2 的语义字段", () => {
    const legacy = buildSemanticPipeDocument();
    legacy.schemaVersion = 1;
    const firstNode = (legacy.nodes as Array<Record<string, unknown>>)[0];
    const businessData = firstNode?.businessData as Record<string, unknown>;
    businessData.pendingBindings = [
      {
        id: "pending-v2-only",
        status: "pending",
        propertyName: "温度",
        reason: "no-match",
      },
    ];

    const result = parseEditorDocumentJson(JSON.stringify(legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.nodes.every((node) => node.ports === undefined)).toBe(true);
    expect(result.value.nodes[0]?.businessData.pendingBindings).toBeUndefined();
    expect(result.value.nodes[2]).not.toHaveProperty("connectionData");
  });

  it("无损解析 schema v2 的持久化端口和语义管道端点", () => {
    const document = buildSemanticPipeDocument();
    const source = (document.nodes as Array<Record<string, unknown>>)[0];
    const sourcePort = (source?.ports as Array<Record<string, unknown>>)[0];
    const pipe = (document.nodes as Array<Record<string, unknown>>)[2];
    const connection = pipe?.connectionData as Record<string, Record<string, unknown>>;
    if (sourcePort) sourcePort.id = " outlet ";
    connection.source.portId = " outlet ";

    const result = parseEditorDocumentJson(JSON.stringify(document));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.nodes[0]?.ports).toEqual([
      {
        id: "outlet",
        direction: "output",
        medium: "water",
        role: "supply",
        anchor: { x: 1, y: 0.5 },
      },
    ]);
    expect(result.value.nodes[2]?.connectionData).toEqual({
      source: { nodeId: "pump-1", portId: "outlet" },
      target: { nodeId: "tank-1", portId: "inlet" },
    });
  });

  it("在 canonical v2 中区分 resolved、legacy 和 pending binding state", () => {
    const document = buildValidDocument();
    const node = (document.nodes as Array<Record<string, unknown>>)[0];
    const businessData = node?.businessData as Record<string, unknown>;
    const bindings = businessData.dataBindings as Array<Record<string, unknown>>;
    const resolved = bindings[0];
    if (!resolved) throw new Error("Expected binding fixture");
    resolved.status = "resolved";
    bindings.push({ ...resolved, id: "binding-legacy", status: undefined });
    businessData.pendingBindings = [
      {
        id: "binding-pending",
        status: "pending",
        propertyName: "回水温度",
        propertyIdHint: "return-temperature",
        reason: "ambiguous-match",
      },
    ];

    const result = parseEditorDocumentJson(JSON.stringify(document));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(
      result.value.nodes[0]?.businessData.dataBindings.map((binding) => binding.status),
    ).toEqual(["resolved", "legacy"]);
    expect(result.value.nodes[0]?.businessData.pendingBindings).toEqual([
      {
        id: "binding-pending",
        status: "pending",
        propertyName: "回水温度",
        propertyIdHint: "return-temperature",
        reason: "ambiguous-match",
      },
    ]);
  });

  it("拒绝伪装为 pending 的 resolved binding state", () => {
    const document = buildValidDocument();
    const node = (document.nodes as Array<Record<string, unknown>>)[0];
    const businessData = node?.businessData as Record<string, unknown>;
    businessData.pendingBindings = [
      {
        id: "binding-pending",
        status: "resolved",
        propertyName: "温度",
        reason: "no-match",
      },
    ];

    const result = parseEditorDocumentJson(JSON.stringify(document));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("nodes[0].businessData.pendingBindings[0].status");
  });

  it.each([
    [
      "重复端口",
      "nodes[0].ports[1].id",
      (document: Record<string, unknown>) => {
        const source = (document.nodes as Array<Record<string, unknown>>)[0];
        const ports = source?.ports as unknown[];
        ports.push({ ...(ports[0] as Record<string, unknown>) });
      },
    ],
    [
      "越界 anchor",
      "nodes[0].ports[0].anchor.x",
      (document: Record<string, unknown>) => {
        const source = (document.nodes as Array<Record<string, unknown>>)[0];
        const port = (source?.ports as Array<Record<string, unknown>>)[0];
        (port?.anchor as Record<string, unknown>).x = 1.1;
      },
    ],
    [
      "空介质",
      "nodes[0].ports[0].medium",
      (document: Record<string, unknown>) => {
        const source = (document.nodes as Array<Record<string, unknown>>)[0];
        const port = (source?.ports as Array<Record<string, unknown>>)[0];
        if (port) port.medium = "   ";
      },
    ],
  ])("拒绝%s", (_label, expectedPath, mutate) => {
    const document = buildSemanticPipeDocument();
    mutate(document);

    const result = parseEditorDocumentJson(JSON.stringify(document));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain(expectedPath);
  });

  it.each([
    [
      "悬空节点",
      "nodes[2].connectionData.target.nodeId",
      (document: Record<string, unknown>) => {
        const pipe = (document.nodes as Array<Record<string, unknown>>)[2];
        const connection = pipe?.connectionData as Record<string, Record<string, unknown>>;
        connection.target.nodeId = "missing-node";
      },
    ],
    [
      "不存在的端口",
      "nodes[2].connectionData.target.portId",
      (document: Record<string, unknown>) => {
        const pipe = (document.nodes as Array<Record<string, unknown>>)[2];
        const connection = pipe?.connectionData as Record<string, Record<string, unknown>>;
        connection.target.portId = "missing-port";
      },
    ],
    [
      "方向冲突",
      "nodes[2].connectionData.source.portId",
      (document: Record<string, unknown>) => {
        const source = (document.nodes as Array<Record<string, unknown>>)[0];
        const port = (source?.ports as Array<Record<string, unknown>>)[0];
        if (port) port.direction = "input";
      },
    ],
    [
      "介质冲突",
      "nodes[2].connectionData.target.portId",
      (document: Record<string, unknown>) => {
        const target = (document.nodes as Array<Record<string, unknown>>)[1];
        const port = (target?.ports as Array<Record<string, unknown>>)[0];
        if (port) port.medium = "air";
      },
    ],
    [
      "同端口自连接",
      "nodes[2].connectionData.target.portId",
      (document: Record<string, unknown>) => {
        const pipe = (document.nodes as Array<Record<string, unknown>>)[2];
        const connection = pipe?.connectionData as Record<string, Record<string, unknown>>;
        connection.target = { ...connection.source };
      },
    ],
  ])("拒绝%s语义连接", (_label, expectedPath, mutate) => {
    const document = buildSemanticPipeDocument();
    mutate(document);

    const result = parseEditorDocumentJson(JSON.stringify(document));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain(expectedPath);
  });

  it("保留 BOM、首尾空白、未知字段和缺失 optional datasets 的兼容语义", () => {
    const doc = buildValidDocument();
    doc.ignored = { nested: true };

    const result = parseEditorDocumentJson(`\uFEFF  ${JSON.stringify(doc)}  `);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.runtimeDatasets).toBeUndefined();
    expect(result.value).not.toHaveProperty("ignored");
  });

  it("能解析合法文档并保留关键字段", () => {
    const input = JSON.stringify(buildValidDocument());
    const result = parseEditorDocumentJson(input);
    expect(result.ok).toBe(true);

    if (!result.ok) return;

    expect(result.value.schemaVersion).toBe(EditorSchemaVersion);
    expect(result.value.canvas.fixedSize).toEqual({ width: 1280, height: 720 });
    expect(result.value.nodes).toHaveLength(1);

    const node = result.value.nodes[0];
    expect(node?.runtimeStyle?.visualRules?.[0]?.target).toBe("fill");
    expect(node?.businessData.dataBindings[0]?.propertyId).toBe("temp");
    expect(result.value.runtimeDatasets).toBeUndefined();
  });

  it("解析后的合法文档可直接创建可撤销 replacement command", () => {
    const initialResult = parseEditorDocumentJson(JSON.stringify(buildValidDocument()));
    const replacementInput = buildValidDocument();
    (replacementInput.canvas as Record<string, unknown>).backgroundColor = "#112233";
    const replacementResult = parseEditorDocumentJson(JSON.stringify(replacementInput));
    expect(initialResult.ok).toBe(true);
    expect(replacementResult.ok).toBe(true);
    if (!initialResult.ok || !replacementResult.ok) return;

    const manager = new CommandManager(initialResult.value);
    const command = createReplaceDocumentCommand(replacementResult.value);
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.backgroundColor).toBe("#112233");
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas.backgroundColor).toBe("#ffffff");
  });

  it("严格 decode 后返回 normalized canonical shape", () => {
    const input = buildValidDocument();
    const node = (input.nodes as Array<Record<string, unknown>>)[0];
    if (!node) throw new Error("Expected node fixture");
    const businessData = node.businessData as Record<string, unknown>;
    const binding = (businessData.dataBindings as Array<Record<string, unknown>>)[0];
    const runtimeStyle = node.runtimeStyle as Record<string, unknown>;
    const rule = (runtimeStyle.visualRules as Array<Record<string, unknown>>)[0];
    if (!binding || !rule) throw new Error("Expected runtime fixture");

    binding.propertyId = " temp ";
    binding.propertyName = " Temperature ";
    binding.format = { unit: " C ", precision: 1, prefix: "", suffix: " suffix " };
    rule.propertyId = " temp ";

    const result = parseEditorDocumentJson(JSON.stringify(input));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parsedNode = result.value.nodes[0];
    const parsedBinding = parsedNode?.businessData.dataBindings[0];
    const parsedRule = parsedNode?.runtimeStyle?.visualRules?.[0];
    expect(parsedBinding?.propertyId).toBe("temp");
    expect(parsedBinding?.propertyName).toBe("Temperature");
    expect(parsedBinding?.format.unit).toBe("C");
    expect(parsedBinding?.format).not.toHaveProperty("prefix");
    expect(parsedBinding?.format.suffix).toBe("suffix");
    expect(parsedRule?.propertyId).toBe("temp");
  });

  it("能解析 runtimeDatasets 并保留请求与映射配置", () => {
    const doc = buildValidDocument();
    doc.runtimeDatasets = [buildRuntimeDataset()];

    const result = parseEditorDocumentJson(JSON.stringify(doc));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.runtimeDatasets).toHaveLength(1);
    expect(result.value.runtimeDatasets?.[0]).toMatchObject({
      id: "dataset-1",
      name: "Runtime API",
      enabled: true,
      request: {
        method: "POST",
        url: "https://example.com/runtime/${tenant}",
        includeRequiredKeys: true,
        requiredKeysParamName: "keys",
        intervalMs: 5000,
        timeoutMs: 3000,
      },
      mapping: {
        mode: "array",
        arrayPath: "data.items",
        keyField: "key",
        valueField: "value",
      },
    });
    expect(result.value.runtimeDatasets?.[0]?.request.headers[0]?.value).toBe("Bearer ${token}");
  });

  it("缺失必填字段时返回 Missing field 错误", () => {
    const invalid = buildValidDocument();
    delete invalid.canvas;

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toBe("Missing field: canvas");
  });

  it("非法 schemaVersion 时返回 Unsupported schemaVersion 错误", () => {
    const invalid = buildValidDocument();
    invalid.schemaVersion = 999;

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toBe("Unsupported schemaVersion: 999");
  });

  it("非法 runtimeDatasets 配置返回可诊断错误", () => {
    const invalid = buildValidDocument();
    const dataset = buildRuntimeDataset();
    invalid.runtimeDatasets = [
      {
        ...dataset,
        request: {
          ...(dataset.request as Record<string, unknown>),
          method: "PUT",
        },
      },
    ];

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toContain("runtimeDatasets[0].request.method");
  });

  it("字符串入口适配重复 ID 的路径化诊断", () => {
    const invalid = buildValidDocument();
    invalid.nodes = [
      ...(invalid.nodes as unknown[]),
      { ...((invalid.nodes as Array<Record<string, unknown>>)[0] ?? {}) },
    ];

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toContain("nodes[1].id");
    expect(result.error).toContain("nodes[0].id");
  });
});
