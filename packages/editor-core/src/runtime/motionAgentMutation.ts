import {
  createManageMotionCommand,
  createSetCustomEffectCommand,
  createSetRotationRuleCommand,
  createSetStyleRulesCommand,
} from "../commands/motionCommands";
import {
  detachMotionTemplate,
  planMotionEntry,
  type CopyOptions,
  type DeviceLookup,
} from "../commands/motionCopy";
import { cloneEditorDocument, validateEditorDocument } from "../commands/documentValue";
import type { DeepReadonly, DocumentCommand, ReadonlyEditorDocument } from "../commands/types";
import type { DataDeviceRealtimeItem } from "../data-sources/device-response";
import {
  discoverDeviceRealtimeProperties,
  type DiscoveredDeviceRealtimeProperty,
} from "../data-sources/runtime-bridge";
import type { DataParameterValue } from "../data-sources/types";
import { hasMotionPart, resolveImpeller } from "../materials/svgImport";
import {
  supportsBodyTransform,
  supportsStyleRules,
  type MaterialItem,
  type MotionDevice,
  type NodeInstance,
  type RotationRule,
  type StyleRule,
} from "../types/schema";
import { calculate } from "./calculation";
import {
  operatorList,
  validOperands,
  type ConditionLeaf,
  type MotionCondition,
} from "./conditions";
import { motionKey, type MotionRow } from "./motionManager";
import { pumpPreset } from "./motionPicker";
import { parseMappingTable } from "./parameterMapping";
import { validTrigger } from "./temporal";

export interface MotionAgentMutationContext {
  document: ReadonlyEditorDocument;
  materials: readonly DeepReadonly<MaterialItem>[];
  lookupDevice?: (connectionId: string, deviceId: string) => DataDeviceRealtimeItem | null;
}

export interface MotionAgentMutationError {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

export interface MotionAgentMutationOutput {
  targetId: string;
  ruleKind?: MotionRow["kind"];
  ruleId?: string;
  appliedSource?: string;
  templateRef?: { id: string; version: string } | null;
}

export type MotionAgentMutationResult =
  | {
      ok: true;
      noop?: true;
      command?: DocumentCommand;
      summary: string;
      output: MotionAgentMutationOutput;
    }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: MotionAgentMutationError;
    };

export type MotionRotationClearField =
  | "target"
  | "feedback"
  | "conditions"
  | "trigger"
  | "parameter"
  | "parameterPending"
  | "directionInput"
  | "timing"
  | "fallback";

export interface MotionRotationSetInput {
  targetId: string;
  operation: "create" | "replace" | "update";
  rule: Partial<RotationRule>;
  clearFields?: readonly MotionRotationClearField[];
}

export interface MotionStyleUpsertInput {
  targetId: string;
  rule: StyleRule;
}

export type MotionPresetApplyInputSource =
  | {
      kind: "builtin";
      preset: "pump" | "tower" | "marker" | "valve_percent" | "valve_limits";
      enabled?: boolean;
      direction?: RotationRule["direction"];
      rpm?: number;
      pivotX?: number;
      pivotY?: number;
      feedback?: RotationRule["feedback"];
      parameter?: RotationRule["parameter"];
    }
  | {
      kind: "library";
      entryId: string;
      mode?: CopyOptions["mode"];
      merge?: CopyOptions["merge"];
      fieldMapping?: readonly { from: string; to: string }[];
    }
  | {
      kind: "detach_template";
    };

export interface MotionPresetApplyInput {
  targetId: string;
  source: MotionPresetApplyInputSource;
}

export interface MotionRuleDeleteInput {
  targetId: string;
  ruleKind: MotionRow["kind"];
  ruleId?: string;
}

function fail(
  code: string,
  message: string,
  details: Record<string, unknown> = {},
  status: "failed" | "rejected" = "failed",
): MotionAgentMutationResult {
  return { ok: false, status, error: { code, message, details } };
}

function ownerDeviceFor(
  document: ReadonlyEditorDocument,
  nodeId: string,
): MotionDevice | undefined {
  const bindings = document.dataSources.bindings;
  if (!Object.prototype.hasOwnProperty.call(bindings, nodeId)) return undefined;
  const binding = bindings[nodeId];
  return binding ? { connectionId: binding.connectionId, deviceId: binding.deviceId } : undefined;
}

function resolveRealField(
  context: MotionAgentMutationContext,
  nodeId: string,
  slot: string,
  propertyId: string | undefined,
  explicitDevice: MotionDevice | undefined,
):
  | {
      ok: true;
      device: MotionDevice;
      field: DiscoveredDeviceRealtimeProperty;
    }
  | { ok: false; error: MotionAgentMutationError } {
  const owner = ownerDeviceFor(context.document, nodeId);
  const device = explicitDevice ?? owner;
  if (!device) {
    return {
      ok: false,
      error: {
        code: "missing_motion_device",
        message: `输入槽位 ${slot} 缺少有效的设备绑定或显式设备来源。`,
        details: { targetId: nodeId, slot, ...(propertyId ? { propertyId } : {}) },
      },
    };
  }
  if (
    !Object.prototype.hasOwnProperty.call(
      context.document.dataSources.connections,
      device.connectionId,
    )
  ) {
    return {
      ok: false,
      error: {
        code: "missing_motion_connection",
        message: `数据源连接 ${device.connectionId} 不存在。`,
        details: {
          targetId: nodeId,
          slot,
          connectionId: device.connectionId,
          deviceId: device.deviceId,
        },
      },
    };
  }
  if (!propertyId) {
    return {
      ok: false,
      error: {
        code: "missing_motion_field",
        message: `输入槽位 ${slot} 缺少字段标识。`,
        details: {
          targetId: nodeId,
          slot,
          connectionId: device.connectionId,
          deviceId: device.deviceId,
        },
      },
    };
  }
  const record = context.lookupDevice?.(device.connectionId, device.deviceId) ?? null;
  if (!record || record.deviceId !== device.deviceId) {
    return {
      ok: false,
      error: {
        code: "missing_motion_device",
        message: `未找到真实设备 ${device.connectionId} / ${device.deviceId} 的字段定义。`,
        details: {
          targetId: nodeId,
          slot,
          connectionId: device.connectionId,
          deviceId: device.deviceId,
          propertyId,
        },
      },
    };
  }
  const field = discoverDeviceRealtimeProperties(record).find((item) => item.key === propertyId);
  if (!field) {
    return {
      ok: false,
      error: {
        code: "missing_motion_field",
        message: `设备 ${device.deviceId} 不存在字段 ${propertyId}。`,
        details: {
          targetId: nodeId,
          slot,
          connectionId: device.connectionId,
          deviceId: device.deviceId,
          propertyId,
        },
      },
    };
  }
  return { ok: true, device, field };
}

function validateScalarAgainstField(
  slot: string,
  field: DiscoveredDeviceRealtimeProperty,
  value: DataParameterValue,
  device: MotionDevice,
): MotionAgentMutationError | null {
  if (typeof value !== field.valueType || (typeof value === "number" && !Number.isFinite(value))) {
    return {
      code: "incompatible_motion_field_type",
      message: `字段 ${field.key} 类型为 ${field.valueType}，但传入值为 ${typeof value}。`,
      details: {
        slot,
        connectionId: device.connectionId,
        deviceId: device.deviceId,
        propertyId: field.key,
        expectedType: field.valueType,
        actualType: typeof value,
      },
    };
  }
  if (field.enumEntries.length > 0 && !field.enumEntries.some((entry) => entry.value === value)) {
    return {
      code: "invalid_motion_enum_value",
      message: `字段 ${field.key} 的枚举定义不包含值 ${String(value)}。`,
      details: {
        slot,
        connectionId: device.connectionId,
        deviceId: device.deviceId,
        propertyId: field.key,
        value,
        allowedValues: field.enumEntries.map((entry) => entry.value),
      },
    };
  }
  return null;
}

function validateConditionTree(
  context: MotionAgentMutationContext,
  nodeId: string,
  condition: MotionCondition,
  path: string,
): MotionAgentMutationError | null {
  if ("children" in condition) {
    for (let i = 0; i < condition.children.length; i++) {
      const error = validateConditionTree(
        context,
        nodeId,
        condition.children[i]!,
        `${path}.children[${i}]`,
      );
      if (error) return error;
    }
    return null;
  }

  const leaf: ConditionLeaf = condition;
  if (!operatorList(leaf.type).includes(leaf.op)) {
    return {
      code: "invalid_motion_condition",
      message: `条件 ${path} 的操作符 ${leaf.op} 不适用于类型 ${leaf.type}。`,
      details: { path, op: leaf.op, type: leaf.type },
    };
  }
  if (!validOperands(leaf)) {
    return {
      code: "invalid_motion_condition",
      message: `条件 ${path} 的比较值与操作符 ${leaf.op} 或类型 ${leaf.type} 不匹配。`,
      details: { path, op: leaf.op, type: leaf.type, values: [...leaf.values] },
    };
  }

  if (leaf.calculation) {
    if (leaf.type !== "number") {
      return {
        code: "incompatible_motion_field_type",
        message: `受控计算条件 ${path} 必须声明为 number 类型。`,
        details: { path, expectedType: "number", actualType: leaf.type },
      };
    }
    const calcInputs = [
      {
        symbol: "A",
        device: leaf.device,
        propertyId: leaf.propertyId,
        declaredUnit: leaf.calculation.unit,
      },
      ...leaf.calculation.inputs.map((input, idx) => ({
        symbol: "BCDEFGH"[idx] ?? String(idx + 1),
        device: input.device,
        propertyId: input.propertyId,
        declaredUnit: input.unit,
      })),
    ];
    for (const calcInput of calcInputs) {
      const resolved = resolveRealField(
        context,
        nodeId,
        `${path}.calculation.${calcInput.symbol}`,
        calcInput.propertyId,
        calcInput.device,
      );
      if (!resolved.ok) return resolved.error;
      if (resolved.field.valueType !== "number") {
        return {
          code: "incompatible_motion_field_type",
          message: `计算输入 ${calcInput.symbol} (${calcInput.propertyId}) 必须为 number 类型，实际为 ${resolved.field.valueType}。`,
          details: {
            path,
            symbol: calcInput.symbol,
            propertyId: calcInput.propertyId,
            connectionId: resolved.device.connectionId,
            deviceId: resolved.device.deviceId,
            expectedType: "number",
            actualType: resolved.field.valueType,
          },
        };
      }
      const actualUnit = resolved.field.unit ?? "";
      if (actualUnit !== calcInput.declaredUnit) {
        return {
          code: "incompatible_motion_unit",
          message: `计算输入 ${calcInput.symbol} (${calcInput.propertyId}) 声明单位为 "${calcInput.declaredUnit}"，但真实字段单位为 "${actualUnit}"。`,
          details: {
            path,
            symbol: calcInput.symbol,
            propertyId: calcInput.propertyId,
            connectionId: resolved.device.connectionId,
            deviceId: resolved.device.deviceId,
            declaredUnit: calcInput.declaredUnit,
            actualUnit,
          },
        };
      }
    }
    const checked = calculate(leaf.calculation);
    if (checked.error) {
      return {
        code:
          checked.failure === "unit" ? "incompatible_motion_unit" : "invalid_motion_calculation",
        message: `计算表达式校验失败：${checked.error}`,
        details: {
          path,
          expression: leaf.calculation.expression,
          failure: checked.failure ?? "calculation",
          error: checked.error,
          steps: checked.steps,
        },
      };
    }
    return null;
  }

  const resolved = resolveRealField(context, nodeId, path, leaf.propertyId, leaf.device);
  if (!resolved.ok) return resolved.error;
  if (resolved.field.valueType !== leaf.type) {
    return {
      code: "incompatible_motion_field_type",
      message: `条件字段 ${leaf.propertyId} 真实类型为 ${resolved.field.valueType}，但条件声明为 ${leaf.type}。`,
      details: {
        path,
        propertyId: leaf.propertyId,
        connectionId: resolved.device.connectionId,
        deviceId: resolved.device.deviceId,
        expectedType: resolved.field.valueType,
        actualType: leaf.type,
      },
    };
  }
  if (["eq", "ne", "oneOf", "noneOf"].includes(leaf.op)) {
    for (const value of leaf.values) {
      const enumError = validateScalarAgainstField(path, resolved.field, value, resolved.device);
      if (enumError) return enumError;
    }
  }
  return null;
}

function dryRunValidateNode(
  document: ReadonlyEditorDocument,
  candidateNode: NodeInstance,
  nodeId: string,
): MotionAgentMutationError | null {
  const cloned = cloneEditorDocument(document);
  const originalBinding = Object.prototype.hasOwnProperty.call(cloned.dataSources.bindings, nodeId)
    ? cloned.dataSources.bindings[nodeId]
    : undefined;
  const checked = validateEditorDocument({
    ...cloned,
    nodes: [candidateNode],
    topologicalConnections: [],
    dataSources: {
      ...cloned.dataSources,
      bindings: originalBinding ? { [nodeId]: originalBinding } : {},
    },
  });
  if (!checked.ok) {
    return {
      code: "invalid_motion_rule",
      message: `动效配置不符合 Schema v6 约束：${checked.error.message}`,
      details: {
        targetId: nodeId,
        path: checked.error.path,
        reason: checked.error.message,
      },
    };
  }
  return null;
}

function cloneNodeWithMotion(node: DeepReadonly<NodeInstance>): NodeInstance {
  return structuredClone(node) as NodeInstance;
}

function findMaterial(
  materials: readonly DeepReadonly<MaterialItem>[],
  type: string,
): MaterialItem | undefined {
  const item = materials.find((candidate) => candidate.type === type);
  return item ? (item as MaterialItem) : undefined;
}

function isRuleEqual<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function validateNumericMapping(
  context: MotionAgentMutationContext,
  nodeId: string,
  slot: "parameter" | "directionInput",
  label: string,
  input: {
    device?: MotionDevice;
    propertyId: string;
    source: "direct" | "linear" | "piecewise" | "curve";
    points?: string;
    inputStart?: number;
    inputEnd?: number;
  },
): MotionAgentMutationError | null {
  const resolved = resolveRealField(context, nodeId, slot, input.propertyId, input.device);
  if (!resolved.ok) return resolved.error;
  if (resolved.field.valueType !== "number") {
    return {
      code: "incompatible_motion_field_type",
      message: `${label}字段 ${input.propertyId} 必须为 number 类型，实际为 ${resolved.field.valueType}。`,
      details: {
        targetId: nodeId,
        slot,
        propertyId: input.propertyId,
        expectedType: "number",
        actualType: resolved.field.valueType,
      },
    };
  }
  if (slot === "parameter" && input.source === "linear" && input.inputStart === input.inputEnd) {
    return {
      code: "invalid_motion_mapping",
      message: "线性映射的 inputStart 与 inputEnd 不能相等。",
      details: { targetId: nodeId, slot, source: "linear" },
    };
  }
  if (
    input.source === "piecewise" ||
    input.source === "curve" ||
    (slot === "directionInput" && input.source === "linear")
  ) {
    const tableError = parseMappingTable({ source: input.source, points: input.points ?? "" });
    if (typeof tableError === "string") {
      return {
        code: "invalid_motion_mapping",
        message: `${label}表（${input.source}）不合法：${tableError}。`,
        details: { targetId: nodeId, slot, source: input.source, tableError },
      };
    }
  }
  return null;
}

export function prepareMotionRotationSetForAgent(
  context: MotionAgentMutationContext,
  input: MotionRotationSetInput,
): MotionAgentMutationResult {
  const node = context.document.nodes.find((item) => item.id === input.targetId);
  if (!node) {
    return fail("target_not_found", `未找到目标对象 ${input.targetId}。`, {
      targetId: input.targetId,
    });
  }
  if (!supportsBodyTransform(node.type)) {
    return fail("unsupported_motion_target", `对象类型 ${node.type} 不支持旋转或姿态规则。`, {
      targetId: node.id,
      nodeType: node.type,
    });
  }
  const existing = node.motion?.rotation;
  if (input.operation === "create" && existing) {
    return fail(
      "motion_rule_already_exists",
      `对象 ${node.id} 已存在旋转规则，请使用 update 或 replace。`,
      { targetId: node.id, ruleKind: "rotation" },
    );
  }
  if (input.operation === "update" && !existing) {
    return fail("motion_rule_not_found", `对象 ${node.id} 尚无旋转规则，无法执行 update。`, {
      targetId: node.id,
      ruleKind: "rotation",
    });
  }
  if (input.clearFields?.length && input.operation !== "update") {
    return fail("invalid_motion_rule", "clearFields 仅允许在 operation 为 update 时使用。", {
      targetId: node.id,
      operation: input.operation,
    });
  }

  let nextRule: RotationRule;
  if (input.operation === "update") {
    const conflicts = (input.clearFields ?? []).filter((field) => field in input.rule);
    if (conflicts.length > 0) {
      return fail(
        "invalid_motion_rule",
        `clearFields 与 rule 存在冲突字段：${conflicts.join(", ")}。`,
        { targetId: node.id, conflicts },
      );
    }
    nextRule = structuredClone(existing!) as RotationRule;
    for (const field of input.clearFields ?? []) {
      delete nextRule[field];
    }
    Object.assign(nextRule, structuredClone(input.rule));
  } else {
    const base = input.rule;
    if (
      base.enabled === undefined ||
      base.direction === undefined ||
      base.rpm === undefined ||
      base.pivotX === undefined ||
      base.pivotY === undefined
    ) {
      return fail(
        "invalid_motion_rule",
        "create/replace 旋转规则必须明确提供 enabled、direction、rpm、pivotX、pivotY。",
        { targetId: node.id, operation: input.operation },
      );
    }
    nextRule = structuredClone(base) as RotationRule;
  }

  if (nextRule.target && nextRule.target.kind !== "marker") {
    const material = findMaterial(context.materials, node.type);
    const partValid = hasMotionPart(
      node,
      material,
      nextRule.target,
      context.materials as readonly MaterialItem[],
    );
    if (!partValid) {
      return fail(
        "missing_motion_part",
        `目标对象 ${node.id} 不包含声明的部件 ${nextRule.target.partId}@${nextRule.target.version}。`,
        {
          targetId: node.id,
          partKind: nextRule.target.kind,
          partId: nextRule.target.partId,
          version: nextRule.target.version,
        },
      );
    }
  }

  if (!nextRule.target && node.type !== "rect") {
    return fail(
      "invalid_motion_rule",
      `非矩形对象 (${node.type}) 必须明确指定 target（impeller/valve/marker）。`,
      { targetId: node.id, nodeType: node.type },
    );
  }

  if (nextRule.target?.kind === "valve" && nextRule.target.closedPropertyId) {
    const closed = resolveRealField(
      context,
      node.id,
      "target.closedPropertyId",
      nextRule.target.closedPropertyId,
      nextRule.target.device,
    );
    if (!closed.ok) return { ok: false, status: "failed", error: closed.error };
  }

  if (nextRule.feedback && nextRule.feedback.propertyId) {
    const resolved = resolveRealField(
      context,
      node.id,
      "feedback",
      nextRule.feedback.propertyId,
      nextRule.feedback.device,
    );
    if (!resolved.ok) return { ok: false, status: "failed", error: resolved.error };
    if (nextRule.feedback.running !== undefined) {
      const err = validateScalarAgainstField(
        "feedback.running",
        resolved.field,
        nextRule.feedback.running,
        resolved.device,
      );
      if (err) return { ok: false, status: "failed", error: err };
    }
    if (nextRule.feedback.offline !== undefined) {
      const err = validateScalarAgainstField(
        "feedback.offline",
        resolved.field,
        nextRule.feedback.offline,
        resolved.device,
      );
      if (err) return { ok: false, status: "failed", error: err };
    }
  } else if (nextRule.enabled && nextRule.feedback) {
    return fail("missing_motion_field", "启用状态的运行反馈必须指定真实存在的 propertyId。", {
      targetId: node.id,
      slot: "feedback",
    });
  }

  if (nextRule.conditions) {
    const condError = validateConditionTree(context, node.id, nextRule.conditions, "conditions");
    if (condError) return { ok: false, status: "failed", error: condError };
  }

  if (nextRule.trigger) {
    if (!nextRule.conditions || !validTrigger(nextRule.trigger, nextRule.conditions)) {
      return fail("invalid_motion_trigger", "时间触发器配置与条件树不兼容。", {
        targetId: node.id,
        mode: nextRule.trigger.mode,
      });
    }
  }

  if (nextRule.parameter && nextRule.parameter.source !== "constant") {
    const mappingError = validateNumericMapping(
      context,
      node.id,
      "parameter",
      "参数映射",
      nextRule.parameter,
    );
    if (mappingError) return { ok: false, status: "failed", error: mappingError };
  }

  if (nextRule.directionInput) {
    const dirError = validateNumericMapping(
      context,
      node.id,
      "directionInput",
      "方向输入",
      nextRule.directionInput,
    );
    if (dirError) return { ok: false, status: "failed", error: dirError };
  }

  const candidateNode = cloneNodeWithMotion(node);
  candidateNode.motion = { ...candidateNode.motion, rotation: nextRule };
  const schemaError = dryRunValidateNode(context.document, candidateNode, node.id);
  if (schemaError) return { ok: false, status: "failed", error: schemaError };

  if (existing && isRuleEqual(existing, nextRule)) {
    return {
      ok: true,
      noop: true,
      summary: `对象 ${node.name} (${node.id}) 的旋转规则无变化。`,
      output: { targetId: node.id, ruleKind: "rotation" },
    };
  }

  return {
    ok: true,
    command: createSetRotationRuleCommand(node.id, nextRule),
    summary: `已${input.operation === "create" ? "创建" : "更新"}对象 ${node.name} (${node.id}) 的旋转规则。`,
    output: { targetId: node.id, ruleKind: "rotation" },
  };
}

export function prepareMotionStyleUpsertForAgent(
  context: MotionAgentMutationContext,
  input: MotionStyleUpsertInput,
): MotionAgentMutationResult {
  const node = context.document.nodes.find((item) => item.id === input.targetId);
  if (!node) {
    return fail("target_not_found", `未找到目标对象 ${input.targetId}。`, {
      targetId: input.targetId,
    });
  }
  if (!supportsStyleRules(node.type)) {
    return fail("unsupported_motion_target", `对象类型 ${node.type} 不支持样式状态规则。`, {
      targetId: node.id,
      nodeType: node.type,
    });
  }
  const rule = structuredClone(input.rule) as StyleRule;
  const resolved = resolveRealField(
    context,
    node.id,
    `styles:${rule.id}`,
    rule.propertyId,
    rule.device,
  );
  if (!resolved.ok) return { ok: false, status: "failed", error: resolved.error };
  if (rule.equals !== undefined) {
    const err = validateScalarAgainstField(
      `styles:${rule.id}.equals`,
      resolved.field,
      rule.equals,
      resolved.device,
    );
    if (err) return { ok: false, status: "failed", error: err };
  }
  if (
    (rule.min !== undefined || rule.max !== undefined || rule.loadPercent) &&
    resolved.field.valueType !== "number"
  ) {
    return fail(
      "incompatible_motion_field_type",
      `样式规则 ${rule.id} 使用数值区间或负载百分比，但字段 ${rule.propertyId} 类型为 ${resolved.field.valueType}。`,
      {
        targetId: node.id,
        ruleId: rule.id,
        propertyId: rule.propertyId,
        expectedType: "number",
        actualType: resolved.field.valueType,
      },
    );
  }

  const existing = (node.motion?.styles ?? []) as StyleRule[];
  const existingIndex = existing.findIndex((item) => item.id === rule.id);
  const nextStyles =
    existingIndex >= 0
      ? existing.map((item, idx) => (idx === existingIndex ? rule : structuredClone(item)))
      : [...existing.map((item) => structuredClone(item)), rule];

  const candidateNode = cloneNodeWithMotion(node);
  candidateNode.motion = { ...candidateNode.motion, styles: nextStyles };
  const schemaError = dryRunValidateNode(context.document, candidateNode, node.id);
  if (schemaError) return { ok: false, status: "failed", error: schemaError };

  if (existingIndex >= 0 && isRuleEqual(existing[existingIndex], rule)) {
    return {
      ok: true,
      noop: true,
      summary: `对象 ${node.name} (${node.id}) 的样式规则「${rule.name}」无变化。`,
      output: { targetId: node.id, ruleKind: "styles", ruleId: rule.id },
    };
  }

  return {
    ok: true,
    command: createSetStyleRulesCommand(node.id, nextStyles),
    summary: `已${existingIndex >= 0 ? "更新" : "添加"}对象 ${node.name} (${node.id}) 的样式规则「${rule.name}」。`,
    output: { targetId: node.id, ruleKind: "styles", ruleId: rule.id },
  };
}

export function prepareMotionPresetApplyForAgent(
  context: MotionAgentMutationContext,
  input: MotionPresetApplyInput,
): MotionAgentMutationResult {
  const node = context.document.nodes.find((item) => item.id === input.targetId);
  if (!node) {
    return fail("target_not_found", `未找到目标对象 ${input.targetId}。`, {
      targetId: input.targetId,
    });
  }

  if (input.source.kind === "detach_template") {
    if (!node.motionTemplate) {
      return {
        ok: true,
        noop: true,
        summary: `对象 ${node.name} (${node.id}) 未关联共享模板。`,
        output: { targetId: node.id, appliedSource: "detach_template", templateRef: null },
      };
    }
    return {
      ok: true,
      command: detachMotionTemplate(node.id),
      summary: `已将对象 ${node.name} (${node.id}) 从共享模板 ${node.motionTemplate.id} 转为独立配置。`,
      output: { targetId: node.id, appliedSource: "detach_template", templateRef: null },
    };
  }

  if (input.source.kind === "library") {
    const libraryEntryId = input.source.entryId;
    const saved = context.document.canvas.motion?.library?.find(
      (item) => item.id === libraryEntryId,
    );
    if (!saved) {
      return fail("motion_template_not_found", `未找到预设或共享模板 ${input.source.entryId}。`, {
        targetId: node.id,
        entryId: input.source.entryId,
      });
    }
    const mapping = input.source.fieldMapping?.length
      ? new Map(input.source.fieldMapping.map((item) => [item.from, item.to]))
      : undefined;
    const lookup: DeviceLookup = context.lookupDevice ?? (() => null);
    const plan = planMotionEntry(
      context.document,
      saved.id,
      context.materials as readonly MaterialItem[],
      lookup,
      undefined,
      {
        mode: input.source.mode ?? "adapt",
        merge: input.source.merge ?? "overwrite",
        ...(mapping ? { mapping } : {}),
      },
    );
    const row = plan.rows.find((item) => item.id === node.id);
    if (!row) {
      return fail(
        "motion_preset_incompatible",
        `预设/模板 ${saved.id} 无法应用于对象 ${node.id}。`,
        { targetId: node.id, entryId: saved.id },
      );
    }
    if (row.issues.length > 0) {
      return fail(
        "motion_preset_incompatible",
        `预设/模板 ${saved.name} (${saved.id}) 与目标对象 ${node.id} 存在 ${row.issues.length} 项不兼容问题。`,
        { targetId: node.id, entryId: saved.id, issues: row.issues },
      );
    }
    return {
      ok: true,
      command: plan.command([node.id]),
      summary: `已将${saved.kind === "template" ? "共享模板" : "独立预设"}「${saved.name}」应用于 ${node.name} (${node.id})。`,
      output: {
        targetId: node.id,
        appliedSource: `library:${saved.kind}:${saved.id}`,
        templateRef: saved.kind === "template" ? { id: saved.id, version: saved.version } : null,
      },
    };
  }

  const presetSource = input.source;
  const material = findMaterial(context.materials, node.type);
  let rule: RotationRule;
  if (presetSource.preset === "valve_percent" || presetSource.preset === "valve_limits") {
    const valve = material?.valveHandle;
    if (!valve) {
      return fail(
        "missing_motion_part",
        `目标对象 ${node.id} (${node.type}) 不包含阀门手柄部件。`,
        { targetId: node.id, preset: presetSource.preset },
      );
    }
    if (!presetSource.parameter) {
      return fail(
        "missing_motion_field",
        "阀门预设必须明确提供 parameter（含真实字段与量程映射），不得猜测缺项。",
        { targetId: node.id, preset: presetSource.preset, slot: "parameter" },
      );
    }
    const mode = presetSource.preset === "valve_limits" ? "limits" : "percent";
    rule = {
      enabled: presetSource.enabled ?? true,
      direction: presetSource.direction ?? "clockwise",
      rpm: presetSource.rpm ?? 0,
      pivotX: presetSource.pivotX ?? valve.pivotX,
      pivotY: presetSource.pivotY ?? valve.pivotY,
      target: { kind: "valve", mode, partId: valve.partId, version: valve.version },
      parameter: presetSource.parameter,
    };
  } else {
    const part = presetSource.preset === "marker" ? undefined : resolveImpeller(node, material);
    if (presetSource.preset !== "marker" && !part) {
      return fail(
        "missing_motion_part",
        `目标对象 ${node.id} (${node.type}) 不包含叶轮/风机部件，请先确认真实部件。`,
        { targetId: node.id, preset: presetSource.preset },
      );
    }
    rule = pumpPreset(part, presetSource.feedback);
    if (presetSource.enabled !== undefined) rule.enabled = presetSource.enabled;
    if (presetSource.direction !== undefined) rule.direction = presetSource.direction;
    if (presetSource.rpm !== undefined) rule.rpm = presetSource.rpm;
    if (presetSource.pivotX !== undefined) rule.pivotX = presetSource.pivotX;
    if (presetSource.pivotY !== undefined) rule.pivotY = presetSource.pivotY;
    if (presetSource.parameter) rule.parameter = structuredClone(presetSource.parameter);
  }

  const prepared = prepareMotionRotationSetForAgent(context, {
    targetId: node.id,
    operation: "replace",
    rule,
  });
  if (!prepared.ok) return prepared;
  return {
    ...prepared,
    summary: `已为 ${node.name} (${node.id}) 应用内置预设 ${presetSource.preset}。`,
    output: {
      ...prepared.output,
      appliedSource: `builtin:${presetSource.preset}`,
    },
  };
}

export function prepareMotionRuleDeleteForAgent(
  context: MotionAgentMutationContext,
  input: MotionRuleDeleteInput,
): MotionAgentMutationResult {
  const node = context.document.nodes.find((item) => item.id === input.targetId);
  if (!node) {
    return fail("target_not_found", `未找到目标对象 ${input.targetId}。`, {
      targetId: input.targetId,
    });
  }
  const requiresRuleId =
    input.ruleKind === "styles" || input.ruleKind === "events" || input.ruleKind === "transform";
  if (requiresRuleId && !input.ruleId) {
    return fail("invalid_motion_delete", `删除 ${input.ruleKind} 规则必须提供明确的 ruleId。`, {
      targetId: node.id,
      ruleKind: input.ruleKind,
    });
  }
  if (!requiresRuleId && input.ruleId !== undefined) {
    return fail("invalid_motion_delete", `删除单例规则 ${input.ruleKind} 不能指定 ruleId。`, {
      targetId: node.id,
      ruleKind: input.ruleKind,
      ruleId: input.ruleId,
    });
  }

  const m = node.motion;
  let exists = false;
  if (input.ruleKind === "flow") {
    const g = node.geometryData;
    exists =
      !!g &&
      (g.flowEnabled !== undefined ||
        !!g.flowStyle ||
        !!g.flowBinding ||
        !!g.flowSpeedBinding ||
        g.flowPending === true);
  } else if (input.ruleKind === "styles") {
    exists = !!m?.styles?.some((item) => item.id === input.ruleId);
  } else if (input.ruleKind === "events") {
    exists = !!m?.events?.some((item) => item.id === input.ruleId);
  } else if (input.ruleKind === "transform") {
    if (m?.transform) {
      const idx = Number(input.ruleId);
      const count = 1 + (m.transform.additional?.length ?? 0);
      exists = Number.isInteger(idx) && idx >= 0 && idx < count;
    }
  } else if (input.ruleKind === "custom") {
    exists = Boolean(m?.custom);
  } else {
    exists = Boolean(m?.[input.ruleKind]);
  }

  if (!exists) {
    return fail(
      "motion_rule_not_found",
      `对象 ${node.id} 上不存在指定的 ${input.ruleKind}${input.ruleId ? `(${input.ruleId})` : ""} 规则。`,
      {
        targetId: node.id,
        ruleKind: input.ruleKind,
        ...(input.ruleId === undefined ? {} : { ruleId: input.ruleId }),
      },
    );
  }

  const command =
    input.ruleKind === "custom"
      ? createSetCustomEffectCommand(node.id, null)
      : createManageMotionCommand(
          [motionKey(node.id, input.ruleKind, input.ruleId ?? "")],
          "delete",
        );

  return {
    ok: true,
    command,
    summary: `已删除对象 ${node.name} (${node.id}) 的 ${input.ruleKind}${input.ruleId ? `(${input.ruleId})` : ""} 规则。`,
    output: {
      targetId: node.id,
      ruleKind: input.ruleKind,
      ...(input.ruleId === undefined ? {} : { ruleId: input.ruleId }),
    },
  };
}
