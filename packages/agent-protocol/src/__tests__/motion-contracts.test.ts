import { describe, expect, it } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  MOTION_AUDIT_AGENT_TOOL_CATALOG_VERSION,
  MOTION_BATCH_AGENT_TOOL_CATALOG_VERSION,
  MOTION_EDIT_AGENT_TOOL_CATALOG_VERSION,
  MOTION_INSPECT_AGENT_TOOL_CATALOG_VERSION,
  MOTION_SCENARIO_AGENT_TOOL_CATALOG_VERSION,
  MOTION_PERSISTENT_CANVAS_TOOL_NAMES,
  MOTION_READ_ONLY_EDITOR_TOOL_NAMES,
  PERSISTENT_CANVAS_TOOL_NAMES,
  READ_ONLY_EDITOR_TOOL_NAMES,
  TOPOLOGY_AGENT_TOOL_CATALOG_VERSION,
  agentEditorToolCallSchema,
  agentEditorToolCallV5Schema,
  agentEditorToolCallV6Schema,
  agentEditorToolCallV7Schema,
  agentEditorToolCallV8Schema,
  agentEditorToolCallV9Schema,
  agentEditorToolResultSchema,
  agentEditorToolResultV5Schema,
  agentEditorToolResultV6Schema,
  agentEditorToolResultV7Schema,
  agentEditorToolResultV8Schema,
  agentEditorToolResultV9Schema,
  agentToolAffectedObjectCount,
  isPersistentCanvasToolCall,
  isReadOnlyEditorToolCall,
  parseAgentEditorToolCall,
  parseAgentEditorToolCallV5,
  parseAgentEditorToolCallV6,
  parseAgentEditorToolCallV7,
  parseAgentEditorToolCallV8,
  parseAgentEditorToolCallV9,
  parseAgentEditorToolResult,
  parseAgentEditorToolResultV5,
  parseAgentEditorToolResultV6,
  parseAgentEditorToolResultV7,
  parseAgentEditorToolResultV8,
  parseAgentEditorToolResultV9,
  persistentCanvasToolTargetIds,
} from "../index";

const motionCalls = [
  {
    toolCallId: "motion-inspect-1",
    name: "motion.inspect",
    arguments: {
      query: { name: "循环泵", nameMatch: "contains" },
    },
  },
  {
    toolCallId: "motion-inspect-2",
    name: "motion.inspect",
    arguments: {
      targetId: "pump-1",
    },
  },
  {
    toolCallId: "motion-rules-find-1",
    name: "motion.rules.find",
    arguments: {
      query: {
        nodeIds: ["pump-1"],
        kinds: ["rotation", "styles"],
        connectionId: "conn-1",
        deviceId: "dev-1",
        propertyId: "rpm",
        statuses: ["error", "active"],
        templateId: "tpl-pump",
      },
      cursor: "0",
      limit: 20,
    },
  },
  {
    toolCallId: "motion-fields-list-1",
    name: "motion.fields.list",
    arguments: {
      targetId: "pump-1",
      includeConnections: true,
      limit: 20,
    },
  },
  {
    toolCallId: "motion-templates-list-1",
    name: "motion.templates.list",
    arguments: {
      kind: "template",
      name: "Pump",
      limit: 20,
    },
  },
  {
    toolCallId: "motion-batch-preview-1",
    name: "motion.batch.preview",
    arguments: {
      source: { kind: "library", entryId: "preset-pump" },
      targetIds: ["pump-1", "pump-2"],
      mode: "adapt",
      merge: "append",
      fieldMapping: [{ from: "rpm", to: "speed" }],
    },
  },
] as const;

describe("active Agent tool catalog v8 motion inspection, edit, batch & scenario contracts", () => {
  it("activates catalog v8 with read-only + persistent motion scenario tools and preserves v4/v5/v6/v7 constants", () => {
    expect(AGENT_PROTOCOL_VERSION).toBe(1);
    expect(TOPOLOGY_AGENT_TOOL_CATALOG_VERSION).toBe(4);
    expect(MOTION_INSPECT_AGENT_TOOL_CATALOG_VERSION).toBe(5);
    expect(MOTION_EDIT_AGENT_TOOL_CATALOG_VERSION).toBe(6);
    expect(MOTION_BATCH_AGENT_TOOL_CATALOG_VERSION).toBe(7);
    expect(MOTION_SCENARIO_AGENT_TOOL_CATALOG_VERSION).toBe(8);
    expect(MOTION_AUDIT_AGENT_TOOL_CATALOG_VERSION).toBe(9);
    expect(AGENT_TOOL_CATALOG_VERSION).toBe(9);

    expect(agentEditorToolCallV5Schema).toBe(agentEditorToolCallSchema);
    expect(agentEditorToolResultV5Schema).toBe(agentEditorToolResultSchema);
    expect(agentEditorToolCallV6Schema).toBe(agentEditorToolCallSchema);
    expect(agentEditorToolResultV6Schema).toBe(agentEditorToolResultSchema);
    expect(agentEditorToolCallV7Schema).toBe(agentEditorToolCallSchema);
    expect(agentEditorToolResultV7Schema).toBe(agentEditorToolResultSchema);
    expect(agentEditorToolCallV8Schema).toBe(agentEditorToolCallSchema);
    expect(agentEditorToolResultV8Schema).toBe(agentEditorToolResultSchema);
    expect(agentEditorToolCallV9Schema).toBe(agentEditorToolCallSchema);
    expect(agentEditorToolResultV9Schema).toBe(agentEditorToolResultSchema);
    expect(READ_ONLY_EDITOR_TOOL_NAMES).toContain("motion.audit");
    expect(PERSISTENT_CANVAS_TOOL_NAMES).not.toContain("motion.audit");

    for (const toolName of MOTION_READ_ONLY_EDITOR_TOOL_NAMES) {
      expect(READ_ONLY_EDITOR_TOOL_NAMES).toContain(toolName);
      expect(PERSISTENT_CANVAS_TOOL_NAMES).not.toContain(toolName);
    }
    for (const toolName of MOTION_PERSISTENT_CANVAS_TOOL_NAMES) {
      expect(PERSISTENT_CANVAS_TOOL_NAMES).toContain(toolName);
      expect(READ_ONLY_EDITOR_TOOL_NAMES).not.toContain(toolName);
    }
  });

  it.each(motionCalls)(
    "parses $name as a read-only non-persistent tool call without fencing or revision",
    (toolCall) => {
      const parsed = parseAgentEditorToolCall(toolCall);
      expect(parsed).toEqual(toolCall);
      expect(parseAgentEditorToolCallV5(toolCall)).toEqual(toolCall);
      expect(isReadOnlyEditorToolCall(parsed)).toBe(true);
      expect(isPersistentCanvasToolCall(parsed)).toBe(false);
    },
  );

  it("rejects write metadata or credential fields on motion tool calls", () => {
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-1",
        name: "motion.inspect",
        arguments: { targetId: "pump-1", expectedRevision: 1 },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-2",
        name: "motion.inspect",
        arguments: { targetId: "pump-1", fencingToken: 1 },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-3",
        name: "motion.fields.list",
        arguments: { targetId: "pump-1", credentialRef: "secret-ref" },
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it("accepts redacted motion.inspect result, clarification, and resolved targetIds", () => {
    const inspectResult = {
      toolCallId: "motion-inspect-2",
      name: "motion.inspect",
      status: "noop",
      summary: "已解析目标 循环泵 1 (pump-1)：缺转速、故障覆盖高温、原值未授权。",
      data: {
        documentRevision: 3,
        resolvedTarget: {
          id: "pump-1",
          name: "循环泵 1",
          type: "pump",
          visible: true,
          materialType: "pump",
          templateRef: {
            id: "tpl-pump",
            version: "1",
            name: "水泵模板",
            kind: "template",
            libraryVersion: "2",
            versionMismatch: true,
          },
        },
        parts: [
          { kind: "body", available: true, source: "builtin" },
          { kind: "marker", available: true, source: "builtin" },
          {
            kind: "impeller",
            partId: "impeller-1",
            version: "1",
            available: true,
            pivotX: 50,
            pivotY: 50,
            source: "material",
          },
        ],
        effectiveSources: {
          ownerDevice: {
            connectionId: "conn-1",
            connectionName: "机房接口",
            deviceId: "dev-1",
            deviceName: "1号循环泵",
          },
          inputs: [
            {
              slot: "parameter",
              ruleKind: "rotation",
              propertyId: "rpm",
              device: {
                connectionId: "conn-1",
                connectionName: "机房接口",
                deviceId: "dev-1",
                deviceName: "1号循环泵",
              },
              inheritedFromOwner: true,
              origin: "live",
              sampledAt: 1000,
              receivedAt: 1100,
              quality: "empty",
              valueVisible: false,
              authorizedSummary: "质量：空值（原值未授权，不可见）",
            },
          ],
        },
        rules: [
          {
            key: '["pump-1","rotation",""]',
            kind: "rotation",
            detail: "impeller",
            enabled: true,
            status: "error",
            playback: "degraded",
            target: "impeller",
            templateRef: { id: "tpl-pump", version: "1" },
          },
        ],
        diagnostics: {
          available: true,
          source: "live",
          mode: "full",
          paused: false,
          activeEffects: [],
          redactedInputCount: 1,
          rotation: {
            status: "degraded",
            playback: "stopped",
            target: "impeller",
            feedback: "running",
            parameterIssue: "empty",
            fallback: "stop",
            parameter: { source: "linear", target: "rpm" },
          },
          styles: [
            {
              id: "high",
              name: "高温",
              priority: 80,
              status: "overridden",
              decisions: [
                {
                  property: "fill",
                  id: "high",
                  winner: "fault",
                  reason: "priority",
                  final: "#dc2626",
                },
              ],
            },
          ],
          reasons: [
            {
              code: "missing_speed",
              severity: "warning",
              message: "运行条件已命中，但转速输入为空或缺失。",
              ruleKind: "rotation",
              slot: "parameter",
              propertyId: "rpm",
              issue: "empty",
              fallback: "stop",
            },
            {
              code: "rule_overridden",
              severity: "info",
              message: "样式规则「高温」的 fill 属性被更高优先级规则「故障」覆盖。",
              ruleKind: "styles",
              ruleId: "high",
              ruleName: "高温",
              property: "fill",
              overriddenBy: "priority",
              winnerRuleId: "fault",
              winnerRuleName: "故障",
            },
          ],
          suggestions: [
            {
              code: "check_speed_binding",
              message: "请检查转速字段绑定与数据来源，或确认空值时的失效策略。",
              targetSlot: "parameter",
              propertyId: "rpm",
            },
          ],
        },
      },
    } as const;

    expect(parseAgentEditorToolResult(inspectResult)).toEqual(inspectResult);
    expect(parseAgentEditorToolResultV5(inspectResult)).toEqual(inspectResult);

    const clarificationResult = {
      toolCallId: "motion-inspect-1",
      name: "motion.inspect",
      status: "needs_clarification",
      summary: "找到 2 个符合条件的节点，需要选择目标。",
      data: {
        documentRevision: 3,
        candidates: [
          { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵 (pump-1)" },
          { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵 (pump-2)" },
        ],
      },
    } as const;
    expect(parseAgentEditorToolResult(clarificationResult)).toEqual(clarificationResult);

    const resolvedResult = {
      toolCallId: "motion-inspect-1",
      name: "motion.inspect",
      status: "noop",
      summary: "用户选择了 1. 循环泵 (pump-1)。",
      data: {
        documentRevision: 3,
        targetIds: ["pump-1"],
      },
    } as const;
    expect(parseAgentEditorToolResult(resolvedResult)).toEqual(resolvedResult);
  });

  it("rejects credential fields in motion.fields.list connection summaries and ownerDevice", () => {
    expect(() =>
      parseAgentEditorToolResult({
        toolCallId: "motion-fields-list-1",
        name: "motion.fields.list",
        status: "noop",
        summary: "ok",
        data: {
          documentRevision: 0,
          effectiveSources: [],
          fields: [],
          connections: [{ id: "conn-1", name: "机房", enabled: true, credentialRef: "tok" }],
          total: 0,
        },
      }),
    ).toThrowError(/Agent editor tool result/);

    expect(() =>
      parseAgentEditorToolResult({
        toolCallId: "motion-fields-list-1",
        name: "motion.fields.list",
        status: "noop",
        summary: "ok",
        data: {
          documentRevision: 0,
          ownerDevice: {
            connectionId: "conn-1",
            deviceId: "dev-1",
            auth: { type: "bearer" },
          },
          effectiveSources: [],
          fields: [],
          total: 0,
        },
      }),
    ).toThrowError(/Agent editor tool result/);
  });

  it("accepts motion.rules.find and motion.templates.list results", () => {
    const rulesResult = {
      toolCallId: "motion-rules-find-1",
      name: "motion.rules.find",
      status: "noop",
      summary: "找到 1 条动效规则。",
      data: {
        documentRevision: 2,
        items: [
          {
            key: '["pump-1","rotation",""]',
            nodeId: "pump-1",
            nodeName: "循环泵",
            nodeType: "pump",
            layer: "1",
            kind: "rotation",
            detail: "impeller",
            enabled: true,
            status: "active",
            playback: "playing",
            sources: [{ connectionId: "conn-1", deviceId: "dev-1", propertyId: "rpm" }],
            devices: [{ connectionId: "conn-1", deviceId: "dev-1" }],
          },
        ],
        total: 1,
      },
    } as const;
    expect(parseAgentEditorToolResult(rulesResult)).toEqual(rulesResult);

    const templatesResult = {
      toolCallId: "motion-templates-list-1",
      name: "motion.templates.list",
      status: "noop",
      summary: "找到 1 个动效模板。",
      data: {
        documentRevision: 2,
        items: [
          {
            id: "tpl-pump",
            version: "2",
            name: "水泵运行模板",
            kind: "template",
            materialType: "pump",
            ruleKinds: ["rotation"],
            referenceCount: 2,
            referencedBy: [
              { nodeId: "pump-1", nodeName: "循环泵 1", version: "2", versionMismatch: false },
              { nodeId: "pump-2", nodeName: "循环泵 2", version: "1", versionMismatch: true },
            ],
          },
        ],
        missingReferences: [
          { nodeId: "pump-3", nodeName: "备用泵", templateId: "tpl-gone", version: "1" },
        ],
        total: 1,
      },
    } as const;
    expect(parseAgentEditorToolResult(templatesResult)).toEqual(templatesResult);
  });

  it("parses all 4 persistent motion edit tools with fencing, revision, and single-target impact", () => {
    const persistentCalls = [
      {
        toolCallId: "motion-rot-1",
        name: "motion.rotation.set",
        arguments: {
          targetId: "pump-1",
          operation: "create",
          rule: {
            enabled: true,
            direction: "clockwise",
            rpm: 30,
            pivotX: 50,
            pivotY: 50,
            target: { kind: "impeller", partId: "impeller-1", version: "1" },
            conditions: {
              op: "all",
              children: [
                {
                  device: { connectionId: "conn-1", deviceId: "dev-1" },
                  propertyId: "actualPower",
                  type: "number",
                  op: "gt",
                  values: [0.5],
                  calculation: {
                    expression: "A / B",
                    unit: "kW",
                    inputs: [
                      {
                        device: { connectionId: "conn-1", deviceId: "dev-1" },
                        propertyId: "ratedPower",
                        unit: "kW",
                      },
                    ],
                  },
                },
              ],
            },
            parameter: {
              source: "piecewise",
              target: "rpm",
              propertyId: "freq",
              followMs: 200,
              points: "0,20,0;20,50,30;50,100,60",
            },
            directionInput: {
              device: { connectionId: "conn-1", deviceId: "dev-1" },
              propertyId: "dir",
              source: "direct",
              points: "",
            },
          },
          expectedRevision: 3,
          fencingToken: 7,
        },
      },
      {
        toolCallId: "motion-style-1",
        name: "motion.style.upsert",
        arguments: {
          targetId: "pump-1",
          rule: {
            id: "fault-red",
            name: "故障红",
            priority: 100,
            enabled: true,
            propertyId: "fault",
            equals: true,
            fill: "#dc2626",
          },
          expectedRevision: 3,
          fencingToken: 7,
        },
      },
      {
        toolCallId: "motion-preset-1",
        name: "motion.preset.apply",
        arguments: {
          targetId: "pump-1",
          source: {
            kind: "library",
            entryId: "tpl-pump",
            mode: "adapt",
            merge: "overwrite",
            fieldMapping: [{ from: "speed", to: "rpm" }],
          },
          expectedRevision: 3,
          fencingToken: 7,
        },
      },
      {
        toolCallId: "motion-delete-1",
        name: "motion.rule.delete",
        arguments: {
          targetId: "pump-1",
          ruleKind: "styles",
          ruleId: "fault-red",
          expectedRevision: 3,
          fencingToken: 7,
        },
      },
    ] as const;

    for (const toolCall of persistentCalls) {
      const parsed = parseAgentEditorToolCall(toolCall);
      expect(parseAgentEditorToolCallV6(toolCall)).toEqual(parsed);
      expect(isPersistentCanvasToolCall(parsed)).toBe(true);
      expect(isReadOnlyEditorToolCall(parsed)).toBe(false);
      expect(persistentCanvasToolTargetIds(parsed)).toEqual(["pump-1"]);
      expect(agentToolAffectedObjectCount(parsed)).toBe(1);
    }

    const changedResult = {
      toolCallId: "motion-rot-1",
      name: "motion.rotation.set",
      status: "changed",
      summary: "已创建泵旋转规则。",
      data: {
        previousDocumentRevision: 3,
        documentRevision: 4,
        targetId: "pump-1",
        ruleKind: "rotation",
        templateRef: null,
      },
    } as const;
    expect(parseAgentEditorToolResult(changedResult)).toEqual(changedResult);
    expect(parseAgentEditorToolResultV6(changedResult)).toEqual(changedResult);

    const errorWithDetails = {
      toolCallId: "motion-rot-1",
      name: "motion.rotation.set",
      status: "failed",
      summary: "单位不兼容。",
      data: {
        documentRevision: 3,
        error: {
          code: "incompatible_motion_unit",
          message: "kW cannot be divided by °C",
          details: { field: "ratedPower", expectedUnit: "kW", actualUnit: "°C" },
        },
      },
    } as const;
    expect(parseAgentEditorToolResult(errorWithDetails)).toEqual(errorWithDetails);
  });

  it("rejects persistent motion edit calls missing fencingToken or expectedRevision or containing extra properties", () => {
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-rot-1",
        name: "motion.rotation.set",
        arguments: {
          targetId: "pump-1",
          operation: "create",
          rule: { enabled: true, direction: "clockwise", rpm: 30, pivotX: 50, pivotY: 50 },
          expectedRevision: 1,
        },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-rot-2",
        name: "motion.rule.delete",
        arguments: {
          targetId: "pump-1",
          ruleKind: "rotation",
          fencingToken: 1,
        },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-preset-1",
        name: "motion.preset.apply",
        arguments: {
          targetId: "pump-1",
          source: { kind: "detach_template", extra: true },
          expectedRevision: 1,
          fencingToken: 1,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it("parses Catalog v7 motion.preset.save, motion.batch.preview, and motion.batch.apply with exact target impact", () => {
    const saveCall = {
      toolCallId: "motion-preset-save-1",
      name: "motion.preset.save",
      arguments: {
        sourceNodeId: "pump-src",
        name: "标准循环泵预设",
        kind: "preset",
        expectedRevision: 4,
        fencingToken: 9,
      },
    } as const;
    const parsedSave = parseAgentEditorToolCallV7(saveCall);
    expect(parsedSave).toEqual(saveCall);
    expect(isPersistentCanvasToolCall(parsedSave)).toBe(true);
    expect(persistentCanvasToolTargetIds(parsedSave)).toEqual(["pump-src"]);
    expect(agentToolAffectedObjectCount(parsedSave)).toBe(1);

    const batchApplyCall = {
      toolCallId: "motion-batch-apply-1",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "library", entryId: "preset-1" },
        targetIds: ["pump-3", "pump-1", "pump-2"],
        mode: "adapt",
        merge: "append",
        fieldMapping: [{ from: "rpm", to: "speed" }],
        expectedRevision: 5,
        fencingToken: 9,
      },
    } as const;
    const parsedBatch = parseAgentEditorToolCallV7(batchApplyCall);
    expect(parsedBatch).toEqual(batchApplyCall);
    expect(isPersistentCanvasToolCall(parsedBatch)).toBe(true);
    expect(persistentCanvasToolTargetIds(parsedBatch)).toEqual(["pump-1", "pump-2", "pump-3"]);
    expect(agentToolAffectedObjectCount(parsedBatch)).toBe(3);

    const publishCall = {
      toolCallId: "motion-batch-publish-1",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "template_publish", entryId: "tpl-1", sourceNodeId: "pump-1" },
        targetIds: ["pump-1", "pump-2"],
        skippedSubscribers: "keep_previous",
        expectedRevision: 5,
        fencingToken: 9,
      },
    } as const;
    expect(parseAgentEditorToolCallV7(publishCall)).toEqual(publishCall);

    const previewResult = {
      toolCallId: "motion-batch-preview-1",
      name: "motion.batch.preview",
      status: "noop",
      summary: "预检 20 台：18 台兼容，2 台待修复。",
      data: {
        documentRevision: 5,
        source: {
          kind: "library",
          entryId: "preset-1",
          entryName: "标准循环泵预设",
          entryKind: "preset",
          version: "v1",
          mode: "adapt",
          merge: "append",
        },
        compatible: [
          {
            targetId: "pump-1",
            targetName: "泵 1",
            nodeType: "pump",
            device: { connectionId: "conn-1", deviceId: "dev-1" },
            adaptedInputs: [
              {
                slot: "parameter",
                propertyId: "rpm",
                device: { connectionId: "conn-1", deviceId: "dev-1" },
                inheritedFromOwner: true,
              },
            ],
            referenceChange: { before: null, after: null, change: "none" },
          },
        ],
        needsRepair: [
          {
            targetId: "pump-19",
            targetName: "泵 19",
            nodeType: "pump",
            device: { connectionId: "conn-1", deviceId: "dev-19" },
            issues: [{ code: "missing", detail: "rpm", message: "目标设备缺少字段 rpm。" }],
            repairHint: "可通过 fieldMapping 重映射字段或在目标设备上补齐 rpm 字段。",
            referenceChange: { before: null, after: null, change: "none" },
          },
        ],
        compatibleTargetIds: ["pump-1"],
        needsRepairTargetIds: ["pump-19"],
        counts: { requested: 2, compatible: 1, needsRepair: 1 },
        referenceChanges: {
          attached: 0,
          updated: 0,
          detached: 0,
          replaced: 0,
          unchanged: 2,
          skippedConflict: 0,
          localFields: ["runningStatus", "rpm"],
          externalReferences: [],
          connectionIds: ["conn-1"],
        },
        impact: {
          affectedObjectCount: 1,
          documentObjectCount: 20,
          documentFraction: 0.05,
          requiresApproval: false,
          approvalReasons: [],
        },
      },
    } as const;
    expect(parseAgentEditorToolResultV7(previewResult)).toEqual(previewResult);

    const saveResult = {
      toolCallId: "motion-preset-save-1",
      name: "motion.preset.save",
      status: "changed",
      summary: "已保存自定义预设。",
      data: {
        previousDocumentRevision: 4,
        documentRevision: 5,
        sourceNodeId: "pump-src",
        entryId: "preset-1",
        version: "v1",
        name: "标准循环泵预设",
        kind: "preset",
        templateRef: null,
      },
    } as const;
    expect(parseAgentEditorToolResultV7(saveResult)).toEqual(saveResult);

    const applyResult = {
      toolCallId: "motion-batch-apply-1",
      name: "motion.batch.apply",
      status: "changed",
      summary: "已批量应用至 3 台泵。",
      data: {
        previousDocumentRevision: 5,
        documentRevision: 6,
        appliedTargetIds: ["pump-1", "pump-2", "pump-3"],
        appliedCount: 3,
        sourceKind: "library",
        entryId: "preset-1",
        referenceChanges: {
          attached: 0,
          updated: 0,
          detached: 0,
          replaced: 0,
          unchanged: 3,
          skippedConflict: 0,
        },
      },
    } as const;
    expect(parseAgentEditorToolResultV7(applyResult)).toEqual(applyResult);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-batch-empty",
        name: "motion.batch.apply",
        arguments: {
          source: { kind: "node", nodeId: "pump-src" },
          targetIds: [],
          expectedRevision: 5,
          fencingToken: 9,
        },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-save-blank",
        name: "motion.preset.save",
        arguments: {
          sourceNodeId: "pump-src",
          name: "   ",
          kind: "preset",
          expectedRevision: 4,
          fencingToken: 9,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it("parses Catalog v8 motion.scenario.preview, motion.sequence.apply, and motion.scenario.save with exact target impact", () => {
    const previewSequenceCall = {
      toolCallId: "motion-scenario-preview-seq-1",
      name: "motion.scenario.preview",
      arguments: {
        plan: {
          kind: "sequence",
          steps: [
            {
              targetId: "pump-1",
              duration: 800,
              cycles: 2,
              groups: ["process", "pump-line"],
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "running",
                  kind: "number",
                  value: 1,
                },
              ],
            },
            {
              targetId: "pipe-1",
              duration: 500,
              after: "pump-1",
              relation: "start",
              delay: 500,
              groups: ["process", "pump-line"],
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "speed",
                  kind: "number",
                  value: 0,
                  keyframes: [
                    { at: 250, value: 40, easing: { x1: 0.2, y1: 0, x2: 0.8, y2: 1 } },
                    { at: 500, value: 80, easing: "easeOut" },
                  ],
                },
              ],
            },
            {
              targetId: "valve-1",
              duration: 800,
              after: "pipe-1",
              relation: "event",
              signal: "open",
              timeoutMs: 2000,
              onTimeout: "continue",
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "valve",
                  propertyId: "opening",
                  kind: "number",
                  value: 80,
                },
              ],
            },
          ],
          clearTargetIds: ["legacy-1"],
        },
      },
    } as const;
    const parsedPreviewSeq = parseAgentEditorToolCallV8(previewSequenceCall);
    expect(parsedPreviewSeq).toEqual(previewSequenceCall);
    expect(isReadOnlyEditorToolCall(parsedPreviewSeq)).toBe(true);
    expect(isPersistentCanvasToolCall(parsedPreviewSeq)).toBe(false);

    const previewScenarioCall = {
      toolCallId: "motion-scenario-preview-scn-1",
      name: "motion.scenario.preview",
      arguments: {
        plan: {
          kind: "scenario",
          name: "故障恢复演示",
          overwriteExisting: false,
          frames: [
            {
              at: 0,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "running",
                  kind: "number",
                  value: 1,
                },
              ],
            },
            {
              at: 1000,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "running",
                  kind: "offline",
                  value: null,
                },
                {
                  connectionId: "station",
                  deviceId: "pipe",
                  propertyId: "speed",
                  kind: "expired",
                  value: null,
                },
                {
                  connectionId: "station",
                  deviceId: "valve",
                  propertyId: "alarm",
                  kind: "bad",
                  value: null,
                },
              ],
            },
            {
              at: 2500,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "running",
                  kind: "number",
                  value: 1,
                },
              ],
            },
          ],
        },
      },
    } as const;
    expect(parseAgentEditorToolCallV8(previewScenarioCall)).toEqual(previewScenarioCall);

    const applySequenceCall = {
      toolCallId: "motion-sequence-apply-1",
      name: "motion.sequence.apply",
      arguments: {
        steps: previewSequenceCall.arguments.plan.steps,
        clearTargetIds: ["legacy-1", "pump-1"],
        expectedRevision: 6,
        fencingToken: 12,
      },
    } as const;
    const parsedApplySeq = parseAgentEditorToolCallV8(applySequenceCall);
    expect(parsedApplySeq).toEqual(applySequenceCall);
    expect(isPersistentCanvasToolCall(parsedApplySeq)).toBe(true);
    expect(persistentCanvasToolTargetIds(parsedApplySeq)).toEqual([
      "legacy-1",
      "pipe-1",
      "pump-1",
      "valve-1",
    ]);
    expect(agentToolAffectedObjectCount(parsedApplySeq)).toBe(4);

    const saveScenarioCall = {
      toolCallId: "motion-scenario-save-1",
      name: "motion.scenario.save",
      arguments: {
        name: "故障恢复演示",
        frames: previewScenarioCall.arguments.plan.frames,
        overwriteExisting: true,
        expectedRevision: 7,
        fencingToken: 12,
      },
    } as const;
    const parsedSaveScn = parseAgentEditorToolCallV8(saveScenarioCall);
    expect(parsedSaveScn).toEqual(saveScenarioCall);
    expect(isPersistentCanvasToolCall(parsedSaveScn)).toBe(true);
    expect(persistentCanvasToolTargetIds(parsedSaveScn)).toEqual([]);
    expect(agentToolAffectedObjectCount(parsedSaveScn)).toBe(1);

    const marker = {
      isSimulated: true,
      source: "artificial_inputs",
      canvasPurpose: "training",
      liveSnapshotIncluded: false,
      deviceControlAllowed: false,
      label: "模拟演示（仅人工输入，不保存现场快照、不控制设备）",
    } as const;

    const previewSeqResult = {
      toolCallId: "motion-scenario-preview-seq-1",
      name: "motion.scenario.preview",
      status: "noop",
      summary: "序列预检通过：3 个步骤，总时长 1300 ms。",
      data: {
        documentRevision: 6,
        kind: "sequence",
        valid: true,
        simulationMarker: marker,
        issues: [],
        durationMs: 1300,
        openEnded: false,
        affectedNodeIds: ["legacy-1", "pipe-1", "pump-1", "valve-1"],
        sequenceTimeline: [
          {
            targetId: "pump-1",
            targetName: "循环泵",
            startAt: 0,
            endAt: 1600,
            duration: 800,
            cycles: 2,
            groups: ["process", "pump-line"],
            waiting: false,
          },
        ],
        waitingSignals: { conditions: [], events: ["open"] },
        impact: {
          affectedObjectCount: 4,
          documentObjectCount: 4,
          documentFraction: 1,
          requiresApproval: true,
          approvalReasons: ["at_least_3_and_quarter_document", "clears_existing_sequence_steps"],
        },
      },
    } as const;
    expect(parseAgentEditorToolResultV8(previewSeqResult)).toEqual(previewSeqResult);

    const applySeqResult = {
      toolCallId: "motion-sequence-apply-1",
      name: "motion.sequence.apply",
      status: "changed",
      summary: "已应用 3 个模拟序列步骤。",
      data: {
        previousDocumentRevision: 6,
        documentRevision: 7,
        simulationMarker: marker,
        appliedTargetIds: ["pump-1", "pipe-1", "valve-1"],
        clearedTargetIds: ["legacy-1"],
        stepCount: 3,
        durationMs: 1300,
        openEnded: false,
        timeline: previewSeqResult.data.sequenceTimeline,
        waitingSignals: { conditions: [], events: ["open"] },
        warnings: [],
      },
    } as const;
    expect(parseAgentEditorToolResultV8(applySeqResult)).toEqual(applySeqResult);

    const saveScnResult = {
      toolCallId: "motion-scenario-save-1",
      name: "motion.scenario.save",
      status: "changed",
      summary: "已保存模拟场景「故障恢复演示」。",
      data: {
        previousDocumentRevision: 7,
        documentRevision: 8,
        simulationMarker: marker,
        name: "故障恢复演示",
        overwroteExisting: true,
        frameCount: 3,
        durationMs: 2500,
        affectedNodeIds: ["pipe-1", "pump-1", "valve-1"],
        timeline: [
          {
            frameIndex: 0,
            at: 0,
            inputCount: 1,
            faultKinds: [],
            targetNodeIds: ["pump-1"],
          },
          {
            frameIndex: 1,
            at: 1000,
            inputCount: 3,
            faultKinds: ["offline", "expired", "bad"],
            targetNodeIds: ["pipe-1", "pump-1", "valve-1"],
          },
        ],
      },
    } as const;
    expect(parseAgentEditorToolResultV8(saveScnResult)).toEqual(saveScnResult);

    // Reject extra live-snapshot / device-control / sampled fields.
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-scn-sampled",
        name: "motion.scenario.save",
        arguments: {
          name: "bad",
          frames: [
            {
              at: 0,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "running",
                  kind: "number",
                  value: 1,
                  sampled: true,
                },
              ],
            },
          ],
          expectedRevision: 1,
          fencingToken: 1,
        },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-scn-live",
        name: "motion.scenario.save",
        arguments: {
          name: "bad",
          liveSnapshot: true,
          frames: [
            {
              at: 0,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "running",
                  kind: "number",
                  value: 1,
                },
              ],
            },
          ],
          expectedRevision: 1,
          fencingToken: 1,
        },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-seq-command",
        name: "motion.sequence.apply",
        arguments: {
          deviceCommand: "start_pump",
          steps: [],
          expectedRevision: 1,
          fencingToken: 1,
        },
      }),
    ).toThrowError(/Agent editor tool call/);

    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "bad-bezier",
        name: "motion.sequence.apply",
        arguments: {
          steps: [
            {
              targetId: "pipe-1",
              duration: 500,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "speed",
                  kind: "number",
                  value: 0,
                  keyframes: [{ at: 500, value: 80, easing: { x1: 1.5, y1: 0, x2: 0.5, y2: 1 } }],
                },
              ],
            },
          ],
          expectedRevision: 1,
          fencingToken: 1,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it("validates motion.audit v9 read-only calls and results (measured & estimated) and rejects policy overrides", () => {
    const validCall = {
      toolCallId: "audit-1",
      name: "motion.audit" as const,
      arguments: {
        targetIds: ["pump-1", "rect-1"],
        categories: ["conflict", "binding", "package_resource", "performance"],
        severities: ["error", "warning"],
        limit: 50,
      },
    };
    const parsedCall = parseAgentEditorToolCallV9(validCall);
    expect(parsedCall).toEqual(validCall);
    expect(isReadOnlyEditorToolCall(parsedCall)).toBe(true);
    expect(isPersistentCanvasToolCall(parsedCall)).toBe(false);
    expect(
      parseAgentEditorToolCall({ toolCallId: "audit-empty", name: "motion.audit", arguments: {} }),
    ).toEqual({
      toolCallId: "audit-empty",
      name: "motion.audit",
      arguments: {},
    });

    const baseCounts = {
      conflict: 1,
      binding: 0,
      static_alternative: 0,
      package_resource: 1,
      performance: 1,
      safety: 0,
      sequence: 0,
      target: 0,
      illustration: 0,
      fallback: 0,
    };
    const baseData = {
      documentRevision: 4,
      scope: { limit: 100, totalFindings: 1, truncated: false },
      summaryCounts: {
        total: 1,
        error: 1,
        warning: 0,
        affectedNodeCount: 1,
        byCategory: baseCounts,
      },
      affectedNodes: [
        {
          nodeId: "pump-1",
          nodeName: "循环泵A",
          nodeType: "pump",
          errorCount: 1,
          warningCount: 0,
          categories: ["package_resource"],
          ruleKeys: [],
        },
      ],
      findings: [
        {
          id: "package-1-missing_material_resource",
          source: "project_package",
          category: "package_resource",
          severity: "error",
          code: "missing_material_resource",
          scope: "node",
          nodeId: "pump-1",
          nodeName: "循环泵A",
          nodeType: "pump",
          affectedNodeIds: ["pump-1"],
          detail: "missing_mat",
          explanation: "缺少物料。",
          repairHint: { message: "补齐物料。", actionKind: "manual_repair" },
        },
      ],
      manager: {
        totalRules: 1,
        enabledRules: 1,
        activeRules: 0,
        disabledRules: 0,
        pendingRules: 0,
        errorRules: 0,
        byKind: {
          rotation: 1,
          styles: 0,
          rangeFill: 0,
          mechanical: 0,
          transform: 0,
          emphasis: 0,
          travel: 0,
          trace: 0,
          events: 0,
          custom: 0,
          flow: 0,
        },
        flaggedRows: [],
      },
      publishCheck: {
        canPublish: false,
        policyModified: false,
        activeRuleBudget: 100,
        errorCount: 1,
        warningCount: 0,
        countsByCode: {
          sequence: 0,
          invalid: 0,
          calculation: 0,
          target: 1,
          binding: 0,
          unverified: 0,
          unit: 0,
          fallback: 0,
          staticAlternative: 0,
          illustration: 0,
          performance: 0,
          flash: 0,
          conflict: 0,
        },
      },
      projectPackage: {
        readyForExport: false,
        missingResourceCount: 1,
        missingPartCount: 0,
        missingExtensionCount: 0,
        safetyIssueCount: 0,
        estimatedPayloadBytes: 1024,
        packageLimitBytes: 33554432,
        sizeIsEstimate: true,
        preflightItems: [],
      },
      performance: {
        evidenceBasis: "estimated",
        isEstimate: true,
        hasMeasuredFrameTime: false,
        complianceStatus: "unverified_estimate",
        disclaimer: "无帧耗时实测数据：估计结果。",
        measuredMetrics: null,
        staticLoad: {
          nodeCount: 1,
          totalRuleCount: 1,
          enabledRuleCount: 1,
          activeRuleBudget: 100,
          estimatedActiveMotionCount: 1,
          blinkCount: 0,
          heavyEffectCount: 0,
          budgetExceeded: false,
        },
        hotspotNodeIds: [],
      },
      bindingDiagnostics: [
        {
          nodeId: "pump-1",
          nodeName: "循环泵A",
          ruleKey: "k",
          ruleKind: "rotation",
          propertyId: "rpm",
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          quality: "authPaused",
          valueVisible: false,
          authorizedSummary: "授权暂停（原值不可见）",
        },
      ],
      privacy: {
        credentialsIncluded: false,
        rawValuesRedacted: true,
        redactedInputCount: 1,
        authorizedInputCount: 0,
      },
      readOnlyAudit: {
        mutatedDocument: false,
        modifiedPublishPolicy: false,
        repairRequiresWriteTool: true,
      },
    };

    const estimatedResult = {
      toolCallId: "audit-1",
      name: "motion.audit",
      status: "noop",
      summary: "审计完成（估计）。",
      data: baseData,
    };
    expect(parseAgentEditorToolResultV9(estimatedResult)).toEqual(estimatedResult);

    const measuredResult = {
      ...estimatedResult,
      data: {
        ...baseData,
        performance: {
          ...baseData.performance,
          evidenceBasis: "measured",
          isEstimate: false,
          hasMeasuredFrameTime: true,
          complianceStatus: "risk_detected",
          measuredMetrics: {
            level: "performance",
            reason: "slow",
            activeCount: 10,
            frameIntervalMs: 42.5,
            updateLatencyMs: 120,
            degradations: 1,
          },
        },
        bindingDiagnostics: [
          {
            ...baseData.bindingDiagnostics[0]!,
            quality: "ok",
            valueVisible: true,
            value: 1200,
            authorizedSummary: "质量：正常",
          },
        ],
      },
    };
    expect(parseAgentEditorToolResult(measuredResult)).toEqual(measuredResult);

    for (const badArgs of [
      { blockWarnings: false },
      { allowUnsafeResources: true },
      { activeRuleBudget: 999 },
      { autoFix: true },
      { categories: ["unknown_category"] },
      { limit: 0 },
    ]) {
      expect(() =>
        parseAgentEditorToolCall({
          toolCallId: "bad-audit",
          name: "motion.audit",
          arguments: badArgs,
        }),
      ).toThrowError(/Agent editor tool call/);
    }

    expect(() =>
      parseAgentEditorToolResult({
        ...estimatedResult,
        data: {
          ...baseData,
          readOnlyAudit: { ...baseData.readOnlyAudit, mutatedDocument: true },
        },
      }),
    ).toThrowError(/Agent editor tool result/);
    expect(() =>
      parseAgentEditorToolResult({
        ...estimatedResult,
        data: {
          ...baseData,
          readOnlyAudit: { ...baseData.readOnlyAudit, modifiedPublishPolicy: true },
        },
      }),
    ).toThrowError(/Agent editor tool result/);
    expect(() =>
      parseAgentEditorToolResult({
        ...estimatedResult,
        data: {
          ...baseData,
          privacy: { ...baseData.privacy, credentialsIncluded: true },
        },
      }),
    ).toThrowError(/Agent editor tool result/);
  });
});
