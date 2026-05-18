import {
  findRuntimeDatasetKeyConflicts,
  requiresMaterialDefinition,
} from "@ek-aiot/2d-editor-core";
import type {
  BindingValues,
  NodeInstance,
  RuntimeDatasetMappedValues,
  RuntimeVisualRule,
} from "@ek-aiot/2d-editor-core";

import { buildDevicePropertyKey, isProtocolV1BindingKey } from "../context/summarizeEditorDocument";
import type {
  AgentAffectedRef,
  AgentDatasetMappedValuePreview,
  AgentIssue,
  AgentIssueSeverity,
  AgentValidationResult,
  ValidateEditorDocumentForAgentOptions,
} from "../types";

interface RuntimeKeySource {
  key: string;
  affected: AgentAffectedRef;
}

function createIssueFactory(): (params: Omit<AgentIssue, "id">) => AgentIssue {
  const counters = new Map<string, number>();

  return (params) => {
    const next = (counters.get(params.code) ?? 0) + 1;
    counters.set(params.code, next);
    return {
      id: `${params.code}-${next}`,
      ...params,
    };
  };
}

function countIssues(issues: readonly AgentIssue[]): Record<AgentIssueSeverity, number> {
  return {
    info: issues.filter((issue) => issue.severity === "info").length,
    warning: issues.filter((issue) => issue.severity === "warning").length,
    error: issues.filter((issue) => issue.severity === "error").length,
  };
}

function trim(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function affectedNode(node: NodeInstance): AgentAffectedRef {
  return { kind: "node", id: node.id, label: node.name };
}

function hasActiveHiddenBinding(node: NodeInstance): boolean {
  if (node.businessData.dataBindings.some((binding) => binding.relativeVisual.visible)) return true;
  if ((node.runtimeStyle?.visualRules?.length ?? 0) > 0) return true;
  return node.geometryData?.kind === "pipe_path" && node.geometryData.flowEnabled === true;
}

function isThresholdRuleInvalid(rule: RuntimeVisualRule): boolean {
  if (rule.mode !== "threshold") return false;

  return rule.cases.some((item) => {
    const min = item.when.min;
    const max = item.when.max;
    return typeof min === "number" && typeof max === "number" && min > max;
  });
}

function isNodeFarOutsideFixedCanvas(node: NodeInstance, width: number, height: number): boolean {
  const right = node.visual.x + node.visual.width;
  const bottom = node.visual.y + node.visual.height;
  return (
    node.visual.x > width * 2 || node.visual.y > height * 2 || right < -width || bottom < -height
  );
}

function toRuntimeDatasetMappedValues(
  previews: readonly AgentDatasetMappedValuePreview[],
): RuntimeDatasetMappedValues[] {
  return previews.map((preview) => {
    const values: BindingValues = {};
    for (const key of preview.keys) values[key] = null;
    return {
      datasetId: preview.datasetId,
      datasetName: preview.datasetName ?? preview.datasetId,
      values,
    };
  });
}

function addRuntimeKeySource(
  sources: RuntimeKeySource[],
  key: string | undefined,
  affected: AgentAffectedRef,
): void {
  if (!key) return;
  sources.push({ key, affected });
}

export function validateEditorDocumentForAgent(
  options: ValidateEditorDocumentForAgentOptions,
): AgentValidationResult {
  const issue = createIssueFactory();
  const issues: AgentIssue[] = [];
  const runtimeKeySources: RuntimeKeySource[] = [];
  const document = options.document;

  if (document.nodes.length === 0) {
    issues.push(
      issue({
        code: "empty-document",
        severity: "info",
        category: "document",
        message: "文档没有节点，Agent 只能提供空画布建议。",
        affected: [{ kind: "document" }],
        suggestion: "添加节点或从物料创建画布内容后再执行运行态质检。",
        risk: "low",
      }),
    );
  }

  const materialTypes = options.materials
    ? new Set(options.materials.map((item) => item.type))
    : undefined;

  for (const node of document.nodes) {
    const deviceId = trim(node.businessData.deviceInfo.deviceId);
    const visualRules = node.runtimeStyle?.visualRules ?? [];
    const activeRuntimeFeatureCount = node.businessData.dataBindings.length + visualRules.length;

    if (node.businessData.deviceInfo.isBound && deviceId.length === 0) {
      issues.push(
        issue({
          code: "bound-node-missing-device-id",
          severity: "warning",
          category: "binding",
          message: "节点标记为已绑定，但缺少可用 deviceId。",
          affected: [affectedNode(node)],
          suggestion: "为节点选择设备，或将绑定状态清空。",
          risk: "medium",
        }),
      );
    }

    if (activeRuntimeFeatureCount > 0 && deviceId.length === 0) {
      issues.push(
        issue({
          code: "runtime-feature-without-device",
          severity: "warning",
          category: "binding",
          message: "节点包含数据绑定或运行态规则，但没有可生成 runtime key 的 deviceId。",
          affected: [affectedNode(node)],
          evidence: {
            dataBindingCount: node.businessData.dataBindings.length,
            runtimeRuleCount: visualRules.length,
          },
          suggestion: "先绑定设备，再配置测点和运行态规则。",
          risk: "medium",
        }),
      );
    }

    for (const binding of node.businessData.dataBindings) {
      const affected: AgentAffectedRef = {
        kind: "binding",
        id: binding.id,
        parentId: node.id,
        label: binding.propertyName || binding.id,
      };
      if (trim(binding.propertyId).length === 0) {
        issues.push(
          issue({
            code: "blank-data-binding-property",
            severity: "error",
            category: "binding",
            message: "数据绑定缺少 propertyId，无法生成 bindingValues key。",
            affected: [affectedNode(node), affected],
            suggestion: "选择有效测点或移除空绑定。",
            risk: "high",
          }),
        );
      }

      addRuntimeKeySource(
        runtimeKeySources,
        buildDevicePropertyKey({ deviceId, propertyId: binding.propertyId }),
        affected,
      );
    }

    for (const rule of visualRules) {
      const affected: AgentAffectedRef = {
        kind: "runtimeRule",
        id: rule.id,
        parentId: node.id,
        label: `${rule.target}:${rule.mode}`,
      };

      if (trim(rule.propertyId).length === 0) {
        issues.push(
          issue({
            code: "blank-runtime-rule-property",
            severity: "error",
            category: "runtime-rule",
            message: "运行态视觉规则缺少 propertyId。",
            affected: [affectedNode(node), affected],
            suggestion: "为视觉规则选择测点，或删除该规则。",
            risk: "high",
          }),
        );
      }

      if (rule.cases.length === 0) {
        issues.push(
          issue({
            code: "empty-runtime-rule-cases",
            severity: "warning",
            category: "runtime-rule",
            message: "运行态视觉规则没有任何 case，执行时不会产生效果。",
            affected: [affectedNode(node), affected],
            suggestion: "补充至少一个 case，或删除无效规则。",
            risk: "medium",
          }),
        );
      }

      if (isThresholdRuleInvalid(rule)) {
        issues.push(
          issue({
            code: "invalid-runtime-threshold",
            severity: "error",
            category: "runtime-rule",
            message: "阈值规则存在 min 大于 max 的区间。",
            affected: [affectedNode(node), affected],
            suggestion: "调整阈值区间，确保 min 小于或等于 max。",
            risk: "high",
          }),
        );
      }

      addRuntimeKeySource(
        runtimeKeySources,
        buildDevicePropertyKey({ deviceId, propertyId: rule.propertyId }),
        affected,
      );
    }

    if (
      node.visual.width <= 0 ||
      node.visual.height <= 0 ||
      node.visual.scaleX <= 0 ||
      node.visual.scaleY <= 0
    ) {
      issues.push(
        issue({
          code: "non-positive-node-size",
          severity: "warning",
          category: "layout",
          message: "节点存在非正尺寸或缩放，画布上可能不可见。",
          affected: [affectedNode(node)],
          evidence: {
            width: node.visual.width,
            height: node.visual.height,
            scaleX: node.visual.scaleX,
            scaleY: node.visual.scaleY,
          },
          suggestion: "将节点宽高和缩放恢复为正数。",
          risk: "medium",
        }),
      );
    }

    if (
      document.canvas.sizeMode === "fixed" &&
      isNodeFarOutsideFixedCanvas(
        node,
        document.canvas.fixedSize.width,
        document.canvas.fixedSize.height,
      )
    ) {
      issues.push(
        issue({
          code: "node-outside-fixed-canvas",
          severity: "warning",
          category: "layout",
          message: "节点明显位于固定画布范围外。",
          affected: [affectedNode(node)],
          evidence: { x: node.visual.x, y: node.visual.y },
          suggestion: "移动节点回画布范围，或调整画布尺寸。",
          risk: "medium",
        }),
      );
    }

    if (!node.visual.visible && hasActiveHiddenBinding(node)) {
      issues.push(
        issue({
          code: "hidden-node-active-runtime",
          severity: "warning",
          category: "binding",
          message: "隐藏节点仍包含 active 数据绑定、视觉规则或管道流配置。",
          affected: [affectedNode(node)],
          suggestion: "确认隐藏节点是否仍应订阅运行态数据；否则清理相关绑定。",
          risk: "medium",
        }),
      );
    }

    if (node.geometryData?.kind === "pipe_path" && node.geometryData.flowEnabled === true) {
      const flowKey = trim(node.geometryData.flowBindingKey);
      if (!isProtocolV1BindingKey(flowKey)) {
        issues.push(
          issue({
            code: "invalid-pipe-flow-key",
            severity: "error",
            category: "pipe-flow",
            message: "管道流动绑定 key 不符合 deviceId:propertyId 协议。",
            affected: [affectedNode(node), { kind: "pipeFlow", parentId: node.id }],
            evidence: { configured: flowKey.length > 0 },
            suggestion: "使用单个冒号分隔的 deviceId:propertyId key。",
            risk: "high",
          }),
        );
      } else {
        addRuntimeKeySource(runtimeKeySources, flowKey, { kind: "pipeFlow", parentId: node.id });
      }

      if (node.geometryData.flowSpeedMode === "value") {
        const speedKey = trim(node.geometryData.flowSpeedBindingKey);
        if (!isProtocolV1BindingKey(speedKey)) {
          issues.push(
            issue({
              code: "invalid-pipe-speed-key",
              severity: "error",
              category: "pipe-flow",
              message: "管道流速 value 模式缺少有效速度绑定 key。",
              affected: [affectedNode(node), { kind: "pipeFlow", parentId: node.id }],
              evidence: { configured: speedKey.length > 0 },
              suggestion: "为 value 模式配置有效的 flowSpeedBindingKey，或切换为 fixed 模式。",
              risk: "high",
            }),
          );
        } else {
          addRuntimeKeySource(runtimeKeySources, speedKey, { kind: "pipeFlow", parentId: node.id });
        }
      }
    }

    if (materialTypes && requiresMaterialDefinition(node.type) && !materialTypes.has(node.type)) {
      issues.push(
        issue({
          code: "unresolved-material-type",
          severity: "warning",
          category: "material",
          message: "节点 type 在传入物料中无法解析。",
          affected: [affectedNode(node)],
          evidence: { type: node.type },
          suggestion: "补充 host materials，或替换为可解析物料类型。",
          risk: "medium",
        }),
      );
    }
  }

  const runtimeKeysByKey = new Map<string, AgentAffectedRef[]>();
  for (const source of runtimeKeySources) {
    const refs = runtimeKeysByKey.get(source.key) ?? [];
    refs.push(source.affected);
    runtimeKeysByKey.set(source.key, refs);
  }

  for (const [key, affected] of runtimeKeysByKey) {
    if (affected.length <= 1) continue;
    issues.push(
      issue({
        code: "duplicate-runtime-key",
        severity: "error",
        category: "binding",
        message: "多个绑定或运行态配置生成了重复 runtime key。",
        affected,
        evidence: { key },
        suggestion: "调整重复测点或合并展示逻辑，避免同一 key 被多处误判。",
        risk: "high",
      }),
    );
  }

  for (const dataset of document.runtimeDatasets ?? []) {
    if (!dataset.enabled) continue;
    if (trim(dataset.request.url).length === 0) {
      issues.push(
        issue({
          code: "enabled-dataset-missing-url",
          severity: "warning",
          category: "runtime-dataset",
          message: "启用的 runtime dataset 缺少 URL。",
          affected: [{ kind: "dataset", id: dataset.id, label: dataset.name }],
          suggestion: "配置数据源 URL，或禁用该 dataset。",
          risk: "medium",
        }),
      );
    }

    if (
      dataset.request.includeRequiredKeys &&
      trim(dataset.request.requiredKeysParamName).length === 0
    ) {
      issues.push(
        issue({
          code: "dataset-required-keys-param-missing",
          severity: "warning",
          category: "runtime-dataset",
          message: "runtime dataset 启用了 required keys 透传，但参数名为空。",
          affected: [{ kind: "dataset", id: dataset.id, label: dataset.name }],
          suggestion: "配置 requiredKeysParamName，或关闭 includeRequiredKeys。",
          risk: "medium",
        }),
      );
    }
  }

  if (options.datasetMappedValuePreviews && options.datasetMappedValuePreviews.length > 0) {
    const conflicts = findRuntimeDatasetKeyConflicts(
      toRuntimeDatasetMappedValues(options.datasetMappedValuePreviews),
    );
    for (const conflict of conflicts) {
      issues.push(
        issue({
          code: "runtime-dataset-key-conflict",
          severity: "error",
          category: "runtime-dataset",
          message: "多个 runtime dataset preview 产出了相同 binding key。",
          affected: conflict.datasetIds.map((id, index) => ({
            kind: "dataset",
            id,
            label: conflict.datasetNames[index] ?? id,
          })),
          evidence: { key: conflict.key, datasetCount: conflict.datasetIds.length },
          suggestion: "调整 dataset mapping，避免不同数据源覆盖同一运行态 key。",
          risk: "high",
        }),
      );
    }
  }

  const counts = countIssues(issues);
  return {
    ok: counts.error === 0,
    issues,
    counts,
  };
}
