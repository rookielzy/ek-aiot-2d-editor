import { describe, expect, it } from "vitest";

import { CommandManager, createReplaceDocumentCommand, validateEditorDocument } from "../commands";
import { parseEditorDocumentJson } from "../utils/editorDocumentCodec";
import { EditorSchemaVersion } from "../types/schema";

function buildValidDocument(): Record<string, unknown> {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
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

function buildDataSources(): Record<string, unknown> {
  return {
    connections: {
      "conn-1": {
        id: "conn-1",
        name: "Plant API",
        baseUrl: "https://example.com/iot",
        auth: { kind: "bearer", credentialRef: "plant-token" },
        headers: { "X-Tenant": "plant-a" },
        timeoutMs: 8000,
        deviceEndpoints: {
          deviceList: {
            method: "GET",
            readOnly: true,
            path: "/api/devices",
            parameters: [],
          },
          deviceRealtime: {
            method: "GET",
            readOnly: true,
            path: "/api/devices/realtime",
            parameters: [],
          },
        },
      },
    },
    bindings: {
      "node-1": {
        nodeId: "node-1",
        connectionId: "conn-1",
        deviceId: "device-1",
      },
    },
  };
}

describe("parseEditorDocumentJson", () => {
  it("将 v1 文档迁移为无端口快照、空拓扑集合与空 dataSources 的 v6 文档", () => {
    const legacy = buildValidDocument();
    legacy.schemaVersion = 1;
    delete legacy.topologicalConnections;
    legacy.runtimeDatasets = [{ id: "legacy-ds" }];

    const result = parseEditorDocumentJson(JSON.stringify(legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.schemaVersion).toBe(6);
    expect(result.value.topologicalConnections).toEqual([]);
    expect(result.value.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(result.value).not.toHaveProperty("runtimeDatasets");
    expect(result.value.nodes[0]).not.toHaveProperty("connectionPorts");
  });

  it("不会按几何位置批量升级 v1 视觉管道", () => {
    const legacy = buildValidDocument();
    legacy.schemaVersion = 1;
    delete legacy.topologicalConnections;
    const nodes = legacy.nodes as Array<Record<string, unknown>>;
    nodes.push(
      {
        id: "visual-pipe-a",
        type: "pipe_path",
        name: "Visual pipe A",
        visual: {
          x: 120,
          y: 80,
          width: 240,
          height: 8,
          rotation: 0,
          zIndex: 2,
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
          points: [
            { x: 0, y: 4 },
            { x: 240, y: 4 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: false,
        },
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
      {
        id: "visual-pipe-b",
        type: "pipe_path",
        name: "Visual pipe B",
        visual: {
          x: 120,
          y: 80,
          width: 240,
          height: 8,
          rotation: 0,
          zIndex: 3,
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
          points: [
            { x: 0, y: 4 },
            { x: 240, y: 4 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: false,
        },
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
    );

    const result = parseEditorDocumentJson(JSON.stringify(legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.topologicalConnections).toEqual([]);
    expect(
      result.value.nodes.filter((node) => node.type === "pipe_path").map((node) => node.id),
    ).toEqual(["visual-pipe-a", "visual-pipe-b"]);
    expect(result.value.nodes.some((node) => node.type === "connection_route")).toBe(false);
    expect(parseEditorDocumentJson(JSON.stringify(result.value))).toEqual(result);
  });

  it("round-trip 保留并规范化 v2 实例端口快照", () => {
    const input = buildValidDocument();
    const node = (input.nodes as Array<Record<string, unknown>>)[0];
    if (!node) throw new Error("Expected node fixture");
    node.connectionPorts = [
      {
        id: "outlet",
        name: " Outlet ",
        description: " Main discharge ",
        role: "outlet",
        category: " process-pipe ",
        medium: " water ",
        position: { x: 1, y: 0.5 },
        outward: { x: 3, y: 4 },
      },
    ];

    const parsed = parseEditorDocumentJson(JSON.stringify(input));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.nodes[0]?.connectionPorts).toEqual([
      {
        id: "outlet",
        name: "Outlet",
        description: "Main discharge",
        role: "outlet",
        category: "process-pipe",
        medium: "water",
        position: { x: 1, y: 0.5 },
        outward: { x: 0.6, y: 0.8 },
      },
    ]);
    expect(parseEditorDocumentJson(JSON.stringify(parsed.value))).toEqual(parsed);
  });

  it.each([
    ["重复端口 ID", "nodes[0].connectionPorts[1].id", (ports: unknown[]) => ports.push(ports[0])],
    [
      "越界位置",
      "nodes[0].connectionPorts[0].position.x",
      (ports: unknown[]) =>
        (((ports[0] as Record<string, unknown>).position as Record<string, unknown>).x = 1.1),
    ],
    [
      "零向外向量",
      "nodes[0].connectionPorts[0].outward",
      (ports: unknown[]) => ((ports[0] as Record<string, unknown>).outward = { x: 0, y: 0 }),
    ],
  ])("拒绝%s并返回路径化错误", (_label, expectedPath, mutate) => {
    const input = buildValidDocument();
    const node = (input.nodes as Array<Record<string, unknown>>)[0];
    if (!node) throw new Error("Expected node fixture");
    const ports: unknown[] = [
      {
        id: "outlet",
        name: "Outlet",
        role: "outlet",
        category: "process-pipe",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ];
    node.connectionPorts = ports;
    mutate(ports);

    const result = parseEditorDocumentJson(JSON.stringify(input));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain(expectedPath);
  });

  it.each([
    ["空名称", "nodes[0].connectionPorts[0].name", { name: " " }],
    ["空类别", "nodes[0].connectionPorts[0].category", { category: " " }],
    ["非法角色", "nodes[0].connectionPorts[0].role", { role: "source" }],
    [
      "非有限向量",
      "nodes[0].connectionPorts[0].outward.x",
      { outward: { x: Number.POSITIVE_INFINITY, y: 0 } },
    ],
  ])("结构化校验拒绝%s", (_label, expectedPath, patch) => {
    const input = buildValidDocument();
    const node = (input.nodes as Array<Record<string, unknown>>)[0];
    if (!node) throw new Error("Expected node fixture");
    node.connectionPorts = [
      {
        id: "outlet",
        name: "Outlet",
        role: "outlet",
        category: "process-pipe",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
        ...patch,
      },
    ];

    const result = validateEditorDocument(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.path).toBe(expectedPath);
  });

  it("重复端口 ID 提供当前与首次定义路径", () => {
    const input = buildValidDocument();
    const node = (input.nodes as Array<Record<string, unknown>>)[0];
    if (!node) throw new Error("Expected node fixture");
    const port = {
      id: "outlet",
      name: "Outlet",
      role: "outlet",
      category: "process-pipe",
      position: { x: 1, y: 0.5 },
      outward: { x: 1, y: 0 },
    };
    node.connectionPorts = [port, { ...port }];

    const result = validateEditorDocument(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({
      category: "duplicate-id",
      path: "nodes[0].connectionPorts[1].id",
      firstPath: "nodes[0].connectionPorts[0].id",
    });
  });

  it("v2 文档必须声明空拓扑集合", () => {
    const input = buildValidDocument();
    delete input.topologicalConnections;

    const result = parseEditorDocumentJson(JSON.stringify(input));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("topologicalConnections");
  });

  it("接受 BOM 和首尾空白，忽略普通扩展字段并初始化 dataSources", () => {
    const doc = buildValidDocument();
    doc.ignored = { nested: true };

    const result = parseEditorDocumentJson(`\uFEFF  ${JSON.stringify(doc)}  `);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(result.value).not.toHaveProperty("ignored");
  });

  it("v5 升至 v6 时保留未关联设备的测点，重开时不再执行 v4 的清理", () => {
    const result = parseEditorDocumentJson(
      JSON.stringify({ ...buildValidDocument(), schemaVersion: 5 }),
    );
    expect(result.ok).toBe(true);

    if (!result.ok) return;

    expect(result.value.schemaVersion).toBe(6);
    expect(result.value.canvas.fixedSize).toEqual({ width: 1280, height: 720 });
    expect(result.value.nodes).toHaveLength(1);

    const node = result.value.nodes[0];
    expect(node).not.toHaveProperty("runtimeStyle");
    expect(node?.businessData).not.toHaveProperty("deviceInfo");
    expect(node?.businessData.dataBindings[0]?.propertyId).toBe("temp");
    expect(result.value.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(parseEditorDocumentJson(JSON.stringify(result.value))).toEqual(result);
  });

  it("按 v5 规则将 v4 文档迁移到 v6：保留已绑定节点测点并静默剥离历史规则、deviceInfo、孤立测点与旧管道键", () => {
    const v4Doc = buildValidDocument();
    v4Doc.schemaVersion = 4;
    v4Doc.dataSources = buildDataSources();
    const nodes = v4Doc.nodes as Array<Record<string, unknown>>;
    // Add an unbound node with orphan dataBindings and a pipe with legacy flowBindingKey
    nodes.push(
      {
        id: "orphan-node",
        type: "rect",
        name: "Orphan",
        visual: {
          x: 0,
          y: 0,
          width: 40,
          height: 40,
          rotation: 0,
          zIndex: 2,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#000000",
          strokeWidth: 1,
        },
        businessData: {
          deviceInfo: { isBound: true, deviceId: "legacy-manual" },
          dataBindings: [
            {
              id: "orphan-b1",
              propertyId: "p1",
              propertyName: "P1",
              relativeVisual: {
                x: 0,
                y: 0,
                fontSize: 12,
                fill: "#000000",
                fontFamily: "Arial",
                align: "left",
                visible: true,
              },
              format: { unit: "", precision: 0 },
            },
          ],
        },
      },
      {
        id: "legacy-pipe",
        type: "pipe_path",
        name: "Legacy Pipe",
        visual: {
          x: 0,
          y: 0,
          width: 100,
          height: 10,
          rotation: 0,
          zIndex: 3,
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
          points: [
            { x: 0, y: 5 },
            { x: 100, y: 5 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: false,
          flowEnabled: true,
          flowBindingKey: "dev-1:status",
          flowActiveValues: [1],
          flowSpeedMode: "value",
          flowSpeed: 100,
          flowSpeedBindingKey: "dev-1:speed",
        },
        businessData: { dataBindings: [] },
      },
    );

    const result = parseEditorDocumentJson(JSON.stringify(v4Doc));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.schemaVersion).toBe(6);
    expect(result.value.dataSources.connections["conn-1"]).toBeDefined();
    expect(result.value.dataSources.bindings["node-1"]?.deviceId).toBe("device-1");
    // Bound node keeps its dataBindings, runtimeStyle and deviceInfo are stripped
    const boundNode = result.value.nodes.find((n) => n.id === "node-1");
    expect(boundNode?.businessData.dataBindings).toHaveLength(1);
    expect(boundNode).not.toHaveProperty("runtimeStyle");
    expect(boundNode?.businessData).not.toHaveProperty("deviceInfo");
    // Unbound node's orphan dataBindings are silently stripped
    const orphanNode = result.value.nodes.find((n) => n.id === "orphan-node");
    expect(orphanNode?.businessData.dataBindings).toEqual([]);
    // Pipe legacy string keys are silently stripped while flowEnabled/flowActiveValues/flowSpeed are preserved
    const pipeNode = result.value.nodes.find((n) => n.id === "legacy-pipe");
    expect(pipeNode?.geometryData).toMatchObject({
      kind: "pipe_path",
      flowEnabled: true,
      flowActiveValues: [1],
      flowSpeedMode: "value",
      flowSpeed: 100,
    });
    expect(pipeNode?.geometryData).not.toHaveProperty("flowBindingKey");
    expect(pipeNode?.geometryData).not.toHaveProperty("flowSpeedBindingKey");
    expect(parseEditorDocumentJson(JSON.stringify(result.value))).toEqual(result);
  });

  it("v5 严格校验管道 flowBinding / flowSpeedBinding 引用连接存在及标识合法性", () => {
    const doc = buildValidDocument();
    doc.schemaVersion = 5;
    doc.dataSources = buildDataSources();
    const pipe: Record<string, unknown> = {
      id: "pipe-v5",
      type: "pipe_path",
      name: "Pipe V5",
      visual: {
        x: 0,
        y: 0,
        width: 100,
        height: 10,
        rotation: 0,
        zIndex: 2,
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
        points: [
          { x: 0, y: 5 },
          { x: 100, y: 5 },
        ],
        cornerRadius: 0,
        dashed: false,
        arrowStart: false,
        arrowEnd: false,
        flowEnabled: true,
        flowBinding: { connectionId: "missing-conn", deviceId: "dev-1", propertyId: "status" },
      },
      businessData: { dataBindings: [] },
    };
    (doc.nodes as Array<Record<string, unknown>>).push(pipe);

    const missingConnRes = parseEditorDocumentJson(JSON.stringify(doc));
    expect(missingConnRes.ok).toBe(false);

    (pipe.geometryData as Record<string, unknown>).flowBinding = {
      connectionId: "conn-1",
      deviceId: "bad:device",
      propertyId: "status",
    };
    const colonRes = parseEditorDocumentJson(JSON.stringify(doc));
    expect(colonRes.ok).toBe(false);

    (pipe.geometryData as Record<string, unknown>).flowBinding = {
      connectionId: "conn-1",
      deviceId: "dev-1",
      propertyId: "status",
    };
    const validRes = parseEditorDocumentJson(JSON.stringify(doc));
    expect(validRes.ok).toBe(true);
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
    input.dataSources = buildDataSources();
    const node = (input.nodes as Array<Record<string, unknown>>)[0];
    if (!node) throw new Error("Expected node fixture");
    const businessData = node.businessData as Record<string, unknown>;
    const binding = (businessData.dataBindings as Array<Record<string, unknown>>)[0];
    if (!binding) throw new Error("Expected runtime fixture");

    binding.propertyId = " temp ";
    binding.propertyName = " Temperature ";
    binding.format = {
      unit: " C ",
      precision: 1,
      prefix: "",
      suffix: " suffix ",
      showLabel: false,
    };

    const result = parseEditorDocumentJson(JSON.stringify(input));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parsedNode = result.value.nodes[0];
    const parsedBinding = parsedNode?.businessData.dataBindings[0];
    expect(parsedBinding?.propertyId).toBe("temp");
    expect(parsedBinding?.propertyName).toBe("Temperature");
    expect(parsedBinding?.format.unit).toBe("C");
    expect(parsedBinding?.format).not.toHaveProperty("prefix");
    expect(parsedBinding?.format.suffix).toBe("suffix");
    expect(parsedBinding?.format.showLabel).toBe(false);
    expect(parsedNode).not.toHaveProperty("runtimeStyle");
  });

  it("能解析 dataSources 并保留节点绑定（不含历史 deviceInfo）", () => {
    const doc = buildValidDocument();
    doc.dataSources = buildDataSources();

    const result = parseEditorDocumentJson(JSON.stringify(doc));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.dataSources.connections["conn-1"]).toMatchObject({
      id: "conn-1",
      name: "Plant API",
      baseUrl: "https://example.com/iot",
      auth: { kind: "bearer", credentialRef: "plant-token" },
      headers: { "X-Tenant": "plant-a" },
      timeoutMs: 8000,
    });
    expect(result.value.dataSources.bindings["node-1"]).toEqual({
      nodeId: "node-1",
      connectionId: "conn-1",
      deviceId: "device-1",
    });
    expect(result.value.nodes[0]?.businessData).not.toHaveProperty("deviceInfo");
  });

  it("允许悬空 connectionId 引用以便由 config-problems 提示修复", () => {
    const doc = buildValidDocument();
    doc.dataSources = {
      connections: {},
      bindings: {
        "node-1": {
          nodeId: "node-1",
          connectionId: "missing-conn",
          deviceId: "device-1",
        },
      },
    };

    const result = parseEditorDocumentJson(JSON.stringify(doc));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.dataSources.bindings["node-1"]?.connectionId).toBe("missing-conn");
  });

  it("缺失必填字段时返回 Missing field 错误", () => {
    const invalid = buildValidDocument();
    delete invalid.canvas;

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toBe("Missing field: canvas");
  });

  it.each(["motion", "canvas.motion", "nodes[0].motion"])(
    "拒绝无法无损保存的 v6 配置 %s",
    (path) => {
      const input = buildValidDocument();
      const node = (input.nodes as Record<string, unknown>[])[0]!;
      const target = path === "motion" ? input : path === "canvas.motion" ? input.canvas : node;
      Object.assign(target as object, { motion: { rules: [{ id: "future" }] } });

      expect(validateEditorDocument(input)).toMatchObject({
        ok: false,
        error: { category: "unsupported-schema", path },
      });
      expect(parseEditorDocumentJson(JSON.stringify(input))).toEqual({
        ok: false,
        error: `Unsupported field: ${path}`,
      });
    },
  );

  it("非法 schemaVersion 时返回 Unsupported schemaVersion 错误", () => {
    const invalid = buildValidDocument();
    invalid.schemaVersion = 999;

    const result = parseEditorDocumentJson(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error).toBe("Unsupported schemaVersion: 999");
  });

  it("非法 dataSources 配置返回可诊断错误（含保留认证头与绑定多余字段）", () => {
    const invalidHeader = buildValidDocument();
    invalidHeader.dataSources = {
      connections: {
        "conn-1": {
          id: "conn-1",
          name: "Bad Header",
          baseUrl: "https://example.com/iot",
          auth: { kind: "none" },
          headers: { Authorization: "Bearer secret" },
          timeoutMs: 5000,
        },
      },
      bindings: {},
    };
    const headerResult = parseEditorDocumentJson(JSON.stringify(invalidHeader));
    expect(headerResult.ok).toBe(false);
    if (!headerResult.ok) {
      expect(headerResult.error).toContain("dataSources.connections.conn-1.headers");
    }

    const extraBindingKey = buildValidDocument();
    extraBindingKey.dataSources = {
      connections: {},
      bindings: {
        "node-1": {
          nodeId: "node-1",
          connectionId: "conn-1",
          deviceId: "device-1",
          deviceName: "Should not persist",
        },
      },
    };
    const bindingResult = parseEditorDocumentJson(JSON.stringify(extraBindingKey));
    expect(bindingResult.ok).toBe(false);
    if (!bindingResult.ok) {
      expect(bindingResult.error).toContain("dataSources.bindings.node-1.deviceName");
    }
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
