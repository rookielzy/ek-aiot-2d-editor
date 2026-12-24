import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import { discoverDeviceRealtimeProperties } from "../data-sources/runtime-bridge";
import { validFrameAsset } from "../materials/frameAsset";
import {
  collectMaterialSources,
  entryStateImageRefs,
  isUnsafeConnectionBaseUrl,
  isUnsafeEndpointPath,
  isUnsafeUnderlaySrc,
  materialDependencies,
  nodeMaterialRefs,
  PROJECT_PACKAGE_LIMIT,
  preflightProjectMaterials,
} from "../materials/projectPackage";
import { hasMotionPart, inspectSvg, SVG_DATA_PREFIX } from "../materials/svgImport";
import { validSvgPart } from "../materials/svgPart";
import type { MotionMetrics } from "../stage/createStage/publicTypes";
import {
  supportsDeviceStates,
  type MaterialItem,
  type MotionDevice,
  type MotionEntry,
  type NodeInstance,
} from "../types/schema";
import { effectKey, motionEffects } from "./customEffect";
import {
  buildAuthorizedSummary,
  findReading,
  summarizeDevice,
  toScalarValue,
  type MotionAgentObservationContext,
  type MotionDeviceSummary,
  type MotionRuleKind,
  type MotionRuleStatus,
  type MotionScalarValue,
} from "./motionAgentObservation";
import { listMotionRules, type MotionRow } from "./motionManager";
import {
  checkMotionPublish,
  type MotionPublishCode,
  type MotionPublishIssue,
} from "./motionPublish";

export type MotionAuditCategory =
  | "conflict"
  | "binding"
  | "static_alternative"
  | "package_resource"
  | "performance"
  | "safety"
  | "sequence"
  | "target"
  | "illustration"
  | "fallback";

export type MotionAuditSeverity = "error" | "warning";

export type MotionAuditSource =
  | "manager"
  | "publish_check"
  | "project_package"
  | "performance_metrics"
  | "performance_estimate";

export type MotionAuditRepairTool =
  | "motion.rotation.set"
  | "motion.style.upsert"
  | "motion.preset.apply"
  | "motion.rule.delete"
  | "motion.batch.apply"
  | "motion.sequence.apply";

export type MotionAuditPreflightKind =
  | "missing_material_resource"
  | "missing_motion_part"
  | "missing_custom_effect"
  | "missing_template_reference"
  | "template_version_mismatch"
  | "invalid_frame_asset"
  | "invalid_svg_part"
  | "unsafe_svg_resource"
  | "unsafe_underlay_src"
  | "unsafe_connection_url"
  | "unsafe_endpoint_path"
  | "package_budget_exceeded";

export interface MotionAuditInput {
  targetIds?: readonly string[];
  categories?: readonly MotionAuditCategory[];
  severities?: readonly MotionAuditSeverity[];
  limit?: number;
}

export interface MotionAgentAuditContext extends MotionAgentObservationContext {
  readonly getMotionMetrics?: () => MotionMetrics | undefined;
}

export interface MotionAuditFinding {
  id: string;
  source: MotionAuditSource;
  category: MotionAuditCategory;
  severity: MotionAuditSeverity;
  code: string;
  scope: "node" | "canvas";
  nodeId?: string;
  nodeName?: string;
  nodeType?: string;
  affectedNodeIds?: string[];
  ruleKey?: string;
  ruleKind?: MotionRuleKind;
  detail: string;
  explanation: string;
  repairHint: {
    message: string;
    actionKind: "controlled_write_tool" | "manual_repair";
    suggestedTool?: MotionAuditRepairTool;
  };
}

export interface MotionAuditAffectedNode {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  errorCount: number;
  warningCount: number;
  categories: MotionAuditCategory[];
  ruleKeys: string[];
}

export interface MotionAuditFlaggedRow {
  ruleKey: string;
  nodeId: string;
  nodeName: string;
  kind: MotionRuleKind;
  detail: string;
  enabled: boolean;
  status: MotionRuleStatus;
  playback?: string;
  devices: MotionDeviceSummary[];
  fieldKeys: string[];
}

export interface MotionAuditManagerEvidence {
  totalRules: number;
  enabledRules: number;
  activeRules: number;
  disabledRules: number;
  pendingRules: number;
  errorRules: number;
  byKind: Record<MotionRuleKind, number>;
  flaggedRows: MotionAuditFlaggedRow[];
}

export interface MotionAuditPublishCheckEvidence {
  canPublish: boolean;
  policyModified: false;
  activeRuleBudget: number;
  errorCount: number;
  warningCount: number;
  countsByCode: Record<MotionPublishCode, number>;
}

export interface MotionAuditPreflightItem {
  kind: MotionAuditPreflightKind;
  severity: MotionAuditSeverity;
  resourceRef: string;
  affectedNodeIds: string[];
  message: string;
}

export interface MotionAuditProjectPackageEvidence {
  readyForExport: boolean;
  missingResourceCount: number;
  missingPartCount: number;
  missingExtensionCount: number;
  safetyIssueCount: number;
  estimatedPayloadBytes: number;
  packageLimitBytes: number;
  sizeIsEstimate: boolean;
  preflightItems: MotionAuditPreflightItem[];
}

export interface MotionAuditPerformanceEvidence {
  evidenceBasis: "measured" | "estimated";
  isEstimate: boolean;
  hasMeasuredFrameTime: boolean;
  complianceStatus:
    | "unverified_estimate"
    | "observed_within_budget_not_benchmarked"
    | "risk_detected";
  disclaimer: string;
  measuredMetrics: MotionMetrics | null;
  staticLoad: {
    nodeCount: number;
    totalRuleCount: number;
    enabledRuleCount: number;
    activeRuleBudget: number;
    estimatedActiveMotionCount: number;
    blinkCount: number;
    heavyEffectCount: number;
    budgetExceeded: boolean;
  };
  hotspotNodeIds: string[];
}

export interface MotionAuditBindingDiagnostic {
  nodeId: string;
  nodeName: string;
  ruleKey: string;
  ruleKind: MotionRuleKind;
  propertyId: string;
  device: MotionDeviceSummary | null;
  quality: string;
  valueVisible: boolean;
  value?: MotionScalarValue;
  authorizedSummary: string;
}

export interface MotionAuditPrivacySummary {
  credentialsIncluded: false;
  rawValuesRedacted: boolean;
  redactedInputCount: number;
  authorizedInputCount: number;
}

export interface MotionAuditReadOnlyContract {
  mutatedDocument: false;
  modifiedPublishPolicy: false;
  repairRequiresWriteTool: true;
}

export interface MotionAuditObservation {
  scope: {
    targetIds?: string[];
    categories?: MotionAuditCategory[];
    severities?: MotionAuditSeverity[];
    limit: number;
    totalFindings: number;
    truncated: boolean;
  };
  summaryCounts: {
    total: number;
    error: number;
    warning: number;
    affectedNodeCount: number;
    byCategory: Record<MotionAuditCategory, number>;
  };
  affectedNodes: MotionAuditAffectedNode[];
  findings: MotionAuditFinding[];
  manager: MotionAuditManagerEvidence;
  publishCheck: MotionAuditPublishCheckEvidence;
  projectPackage: MotionAuditProjectPackageEvidence;
  performance: MotionAuditPerformanceEvidence;
  bindingDiagnostics: MotionAuditBindingDiagnostic[];
  privacy: MotionAuditPrivacySummary;
  readOnlyAudit: MotionAuditReadOnlyContract;
}

export type MotionAuditResult =
  | { ok: true; summary: string; data: MotionAuditObservation }
  | {
      ok: false;
      status: "failed";
      error: {
        code: "target_not_found";
        message: string;
        details: { missingTargetIds: string[] };
      };
    };

const DEFAULT_ACTIVE_RULE_BUDGET = 100;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;
const MAX_FLAGGED_ROWS = 50;
const HEAVY_FLOW_STYLES = new Set(["particles", "pulse", "gradient"]);

const ALL_CATEGORIES: readonly MotionAuditCategory[] = [
  "conflict",
  "binding",
  "static_alternative",
  "package_resource",
  "performance",
  "safety",
  "sequence",
  "target",
  "illustration",
  "fallback",
];

const ABNORMAL_QUALITIES = new Set([
  "authPaused",
  "stale",
  "empty",
  "offline",
  "conflict",
  "unconfirmed",
  "missing",
  "typeMismatch",
  "waiting",
  "degraded",
]);

function createEmptyCategoryCounts(): Record<MotionAuditCategory, number> {
  return {
    conflict: 0,
    binding: 0,
    static_alternative: 0,
    package_resource: 0,
    performance: 0,
    safety: 0,
    sequence: 0,
    target: 0,
    illustration: 0,
    fallback: 0,
  };
}

function createEmptyRuleKindCounts(): Record<MotionRuleKind, number> {
  return {
    rotation: 0,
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
  };
}

function createEmptyPublishCodeCounts(): Record<MotionPublishCode, number> {
  return {
    sequence: 0,
    invalid: 0,
    calculation: 0,
    target: 0,
    binding: 0,
    unverified: 0,
    unit: 0,
    fallback: 0,
    staticAlternative: 0,
    illustration: 0,
    performance: 0,
    flash: 0,
    conflict: 0,
  };
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function mapPublishIssueToFinding(
  issue: MotionPublishIssue,
  index: number,
  nodesById: ReadonlyMap<string, DeepReadonly<NodeInstance>>,
  rowsByKey: ReadonlyMap<string, MotionRow>,
  materialsByType: ReadonlyMap<string, DeepReadonly<MaterialItem>>,
): MotionAuditFinding {
  const node = issue.nodeId ? nodesById.get(issue.nodeId) : undefined;
  const row = issue.ruleKey ? rowsByKey.get(issue.ruleKey) : undefined;
  const ruleKind = row?.kind;

  const base = {
    id: `publish-${index}-${issue.code}`,
    source: "publish_check" as const,
    severity: issue.severity,
    code: issue.code,
    scope: issue.nodeId ? ("node" as const) : ("canvas" as const),
    ...(issue.nodeId ? { nodeId: issue.nodeId } : {}),
    ...(node ? { nodeName: node.name, nodeType: node.type } : {}),
    ...(issue.ruleKey ? { ruleKey: issue.ruleKey } : {}),
    ...(ruleKind ? { ruleKind } : {}),
    detail: issue.detail,
  };

  switch (issue.code) {
    case "conflict": {
      const isStyleConflict = issue.detail.includes("←");
      const explanation = isStyleConflict
        ? `样式规则存在覆盖冲突（${issue.detail}）：高优先级或同优先级靠前的规则会覆盖同一属性。`
        : `变换效果存在覆盖冲突（${issue.detail}）：同属性或低优先级效果不会生效。`;
      return {
        ...base,
        category: "conflict",
        explanation,
        repairHint: isStyleConflict
          ? {
              message: "请使用受控写工具调整样式规则优先级或移除多余覆盖规则。",
              actionKind: "controlled_write_tool",
              suggestedTool: "motion.style.upsert",
            }
          : {
              message: "请检查并调整冲突的变换/旋转规则（motion.transform 需在编辑器中手动调整）。",
              actionKind: "manual_repair",
            },
      };
    }
    case "staticAlternative": {
      const supportsStates = Boolean(node && supportsDeviceStates(node.type));
      const isStyleRule = ruleKind === "styles";
      const hintMessage = supportsStates
        ? "请通过 motion.style.upsert 为该设备状态节点补充 signalText、signalIcon 或 stateImage 静态状态提示。"
        : isStyleRule
          ? "请在样式规则中补充 visible 静态状态表现，或在设备状态节点上配置 signalText/signalIcon。"
          : "该节点不支持设备状态文字/图标标记；请配合静态文本/指示灯对象或改用设备状态物料以保留静态判读。";
      return {
        ...base,
        category: "static_alternative",
        explanation: `缺少静态替代（${issue.detail}）：静态观看或减少运动模式下可能丢失运行/异常状态提示。`,
        repairHint: supportsStates
          ? {
              message: hintMessage,
              actionKind: "controlled_write_tool",
              suggestedTool: "motion.style.upsert",
            }
          : {
              message: hintMessage,
              actionKind: "manual_repair",
            },
      };
    }
    case "binding":
      return {
        ...base,
        category: "binding",
        explanation: `缺失或无效的数据绑定（${issue.detail}）：未指定有效连接、设备或字段，运行时无法获得真实反馈。`,
        repairHint: {
          message:
            ruleKind === "styles"
              ? "请通过 motion.style.upsert 补齐有效连接、设备与字段。"
              : ruleKind === "rotation"
                ? "请通过 motion.rotation.set 补齐有效反馈或转速字段绑定。"
                : "请在编辑器中手动修复该规则的数据绑定。",
          actionKind:
            ruleKind === "styles" || ruleKind === "rotation"
              ? "controlled_write_tool"
              : "manual_repair",
          ...(ruleKind === "styles"
            ? { suggestedTool: "motion.style.upsert" as const }
            : ruleKind === "rotation"
              ? { suggestedTool: "motion.rotation.set" as const }
              : {}),
        },
      };
    case "unit":
      return {
        ...base,
        category: "binding",
        explanation: `字段单位不匹配或已漂移（${issue.detail}）：可能导致换算结果失真或阻断发布。`,
        repairHint: {
          message:
            ruleKind === "rotation"
              ? "请核对字段单位后通过 motion.rotation.set 更新量程或计算声明。"
              : "请核对设备字段单位并在对应规则配置中修正。",
          actionKind: ruleKind === "rotation" ? "controlled_write_tool" : "manual_repair",
          ...(ruleKind === "rotation" ? { suggestedTool: "motion.rotation.set" as const } : {}),
        },
      };
    case "unverified": {
      const looksLikeMaterialOrPart =
        !issue.detail.includes(" / ") &&
        (materialsByType.has(issue.detail) || ruleKind === "rotation");
      return {
        ...base,
        category: looksLikeMaterialOrPart ? "package_resource" : "binding",
        explanation: looksLikeMaterialOrPart
          ? `未核验的物料或动效部件（${issue.detail}）：当前上下文缺少对应物料清单以确认完整性。`
          : `未核验的数据字段（${issue.detail}）：当前未提供该设备的字段元数据进行存在性校验。`,
        repairHint: {
          message: looksLikeMaterialOrPart
            ? "请确认物料库已完整加载后再重新审计。"
            : "请加载设备实时样例或字段清单后重新审计。",
          actionKind: "manual_repair",
        },
      };
    }
    case "calculation":
      return {
        ...base,
        category: "safety",
        explanation: `受控计算校验失败（${issue.detail}）：存在非法表达式、除零或复杂度超限风险。`,
        repairHint: {
          message: "请通过 motion.rotation.set 修正条件中的受控计算表达式。",
          actionKind: ruleKind === "rotation" ? "controlled_write_tool" : "manual_repair",
          ...(ruleKind === "rotation" ? { suggestedTool: "motion.rotation.set" as const } : {}),
        },
      };
    case "invalid":
      return {
        ...base,
        category: "safety",
        explanation: `文档校验未通过（${issue.detail}）：存在不符合 Schema v6 约束的配置。`,
        repairHint: {
          message: "请根据报错路径修复无效配置后重新执行审计。",
          actionKind: "manual_repair",
        },
      };
    case "flash":
      return {
        ...base,
        category: "safety",
        explanation: `闪烁强调叠加（${issue.detail}）：同一画面存在多处闪烁，可能引起视觉疲劳或光敏风险。`,
        repairHint: {
          message:
            "请保留最关键的异常闪烁，或通过 motion.rule.delete / motion.style.upsert 改为静态强调。",
          actionKind: "controlled_write_tool",
          suggestedTool: "motion.rule.delete",
        },
      };
    case "target":
      return {
        ...base,
        category: "target",
        explanation: `动效目标或版本化物料缺失（${issue.detail}）：引用的部件、联动目标或物料不存在。`,
        repairHint: {
          message:
            ruleKind === "rotation"
              ? "请通过 motion.rotation.set 重选存在的动效部件或切换为主体/标记。"
              : "请检查缺失目标并手动重关联资源或删除失效规则。",
          actionKind: ruleKind === "rotation" ? "controlled_write_tool" : "manual_repair",
          ...(ruleKind === "rotation" ? { suggestedTool: "motion.rotation.set" as const } : {}),
        },
      };
    case "sequence":
      return {
        ...base,
        category: "sequence",
        explanation: `编排序列存在问题（${issue.detail}）：可能导致依赖环、无法到达或超时终止。`,
        repairHint: {
          message:
            "请先用 motion.scenario.preview 核查依赖环与等待条件，再通过 motion.sequence.apply 修正。",
          actionKind: "controlled_write_tool",
          suggestedTool: "motion.sequence.apply",
        },
      };
    case "illustration":
      return {
        ...base,
        category: "illustration",
        explanation: `当前为示意动效（${issue.detail}）：未绑定真实反馈或参数，运动仅表示示意，不可误读为实测运行。`,
        repairHint: {
          message: "若需真实反馈，请通过 motion.rotation.set 绑定运行状态与转速字段。",
          actionKind: ruleKind === "rotation" ? "controlled_write_tool" : "manual_repair",
          ...(ruleKind === "rotation" ? { suggestedTool: "motion.rotation.set" as const } : {}),
        },
      };
    case "fallback":
      return {
        ...base,
        category: "fallback",
        explanation: `失效策略配置了保持旧值或自定义回退值（${issue.detail}）：断线或过期时可能误导查看者。`,
        repairHint: {
          message: "建议检查并确认失效策略不会在异常时伪装成正常运行。",
          actionKind:
            ruleKind === "rotation" || ruleKind === "styles"
              ? "controlled_write_tool"
              : "manual_repair",
          ...(ruleKind === "rotation"
            ? { suggestedTool: "motion.rotation.set" as const }
            : ruleKind === "styles"
              ? { suggestedTool: "motion.style.upsert" as const }
              : {}),
        },
      };
    case "performance":
      return {
        ...base,
        category: "performance",
        explanation: `启用的动效规则数量超过交付预算上限（${issue.detail}）。`,
        repairHint: {
          message: "请停用或删除非必要的动效规则，将活跃规则数控制在预算内。",
          actionKind: "controlled_write_tool",
          suggestedTool: "motion.rule.delete",
        },
      };
  }
}

function inspectProjectPackage(
  doc: ReadonlyEditorDocument,
  materials: readonly MaterialItem[],
  nodesById: ReadonlyMap<string, DeepReadonly<NodeInstance>>,
): { evidence: MotionAuditProjectPackageEvidence; findings: MotionAuditFinding[] } {
  const byType = new Map(materials.map((material) => [material.type, material]));
  const preflightItems: MotionAuditPreflightItem[] = [];
  const findings: MotionAuditFinding[] = [];

  // Map every material type back to all referencing node IDs
  const nodesByMaterialType = new Map<string, Set<string>>();
  const addNodeForType = (type: string, nodeId: string) => {
    const existing = nodesByMaterialType.get(type) ?? new Set<string>();
    existing.add(nodeId);
    nodesByMaterialType.set(type, existing);
  };
  for (const node of doc.nodes) {
    const visited = new Set<string>();
    const queue = nodeMaterialRefs(node);
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current) || current === "pipe_path" || current === "connection_route") {
        continue;
      }
      visited.add(current);
      addNodeForType(current, node.id);
      const material = byType.get(current);
      if (material) {
        for (const dep of materialDependencies(material)) queue.push(dep);
      }
    }
  }

  const library: readonly DeepReadonly<MotionEntry>[] = doc.canvas.motion?.library ?? [];
  const libraryById = new Map(library.map((entry) => [entry.id, entry]));

  // Include materials referenced solely by document library templates/presets
  const allMaterialTypes = new Set<string>(nodesByMaterialType.keys());
  const libraryQueue: string[] = [];
  for (const entry of library) {
    libraryQueue.push(entry.type, ...entryStateImageRefs(entry));
  }
  while (libraryQueue.length > 0) {
    const current = libraryQueue.shift()!;
    if (
      allMaterialTypes.has(current) ||
      current === "pipe_path" ||
      current === "connection_route"
    ) {
      continue;
    }
    allMaterialTypes.add(current);
    const material = byType.get(current);
    if (material) {
      for (const dep of materialDependencies(material)) libraryQueue.push(dep);
    }
  }

  // Reuse projectPackage preflightProjectMaterials
  const rawIssues = preflightProjectMaterials(doc.nodes, materials, library);
  const registeredEffects = new Set(motionEffects().map(effectKey));

  let missingResourceCount = 0;
  let missingPartCount = 0;
  let missingExtensionCount = 0;
  let safetyIssueCount = 0;

  const pushItem = (
    kind: MotionAuditPreflightKind,
    severity: MotionAuditSeverity,
    resourceRef: string,
    affectedNodeIds: string[],
    message: string,
    category: MotionAuditCategory = "package_resource",
    suggestedTool?: MotionAuditRepairTool,
  ) => {
    preflightItems.push({ kind, severity, resourceRef, affectedNodeIds, message });
    const primaryNodeId = affectedNodeIds.length === 1 ? affectedNodeIds[0] : undefined;
    const primaryNode = primaryNodeId ? nodesById.get(primaryNodeId) : undefined;
    findings.push({
      id: `package-${preflightItems.length}-${kind}`,
      source: "project_package",
      category,
      severity,
      code: kind,
      scope: primaryNodeId ? "node" : "canvas",
      ...(primaryNodeId ? { nodeId: primaryNodeId } : {}),
      ...(primaryNode ? { nodeName: primaryNode.name, nodeType: primaryNode.type } : {}),
      ...(affectedNodeIds.length > 0 ? { affectedNodeIds: [...affectedNodeIds] } : {}),
      detail: resourceRef,
      explanation: message,
      repairHint: {
        message:
          kind === "missing_motion_part"
            ? "请通过 motion.rotation.set 重选可用部件，或补齐物料部件定义。"
            : kind === "template_version_mismatch" || kind === "missing_template_reference"
              ? "请通过 motion.preset.apply 重新应用或脱离模板引用。"
              : "请在物料/资源管理或宿主配置中修复该工程包问题后再导出。",
        actionKind: suggestedTool ? "controlled_write_tool" : "manual_repair",
        ...(suggestedTool ? { suggestedTool } : {}),
      },
    });
  };

  for (const issue of rawIssues) {
    const slashIndex = issue.indexOf("/");
    if (slashIndex > 0) {
      const candidateNodeId = issue.slice(0, slashIndex);
      const ref = issue.slice(slashIndex + 1);
      const node = nodesById.get(candidateNodeId);
      if (node) {
        const custom = node.motion?.custom;
        if (custom && effectKey(custom) === ref && !registeredEffects.has(ref)) {
          missingExtensionCount++;
          pushItem(
            "missing_custom_effect",
            "warning",
            `${candidateNodeId}/${ref}`,
            [candidateNodeId],
            `对象「${node.name}」引用的自定义效果 ${ref} 未在当前环境注册。`,
          );
          continue;
        }
        const target = node.motion?.rotation?.target;
        if (
          target &&
          target.kind !== "marker" &&
          `${target.partId}@${target.version}` === ref &&
          !hasMotionPart(node, byType.get(node.type), target, materials)
        ) {
          missingPartCount++;
          pushItem(
            "missing_motion_part",
            "error",
            `${candidateNodeId}/${ref}`,
            [candidateNodeId],
            `对象「${node.name}」引用的动效部件 ${ref} 在物料中缺失。`,
            "package_resource",
            "motion.rotation.set",
          );
          continue;
        }
      }
    }
    missingResourceCount++;
    const affected = [...(nodesByMaterialType.get(issue) ?? [])].sort();
    pushItem(
      "missing_material_resource",
      "error",
      issue,
      affected,
      `工程包缺少物料或图形资源「${issue}」（影响 ${affected.length} 个对象）。`,
    );
  }

  // Template reference checks
  for (const node of doc.nodes) {
    const ref = node.motionTemplate;
    if (!ref) continue;
    const entry = libraryById.get(ref.id);
    if (!entry) {
      missingResourceCount++;
      pushItem(
        "missing_template_reference",
        "warning",
        `${ref.id}@${ref.version}`,
        [node.id],
        `对象「${node.name}」引用的模板 ${ref.id}@${ref.version} 在文档库中缺失。`,
        "package_resource",
        "motion.preset.apply",
      );
    } else if (entry.version !== ref.version) {
      pushItem(
        "template_version_mismatch",
        "warning",
        `${ref.id}@${ref.version}→${entry.version}`,
        [node.id],
        `对象「${node.name}」引用的模板 ${ref.id} 版本为 ${ref.version}，文档库版本为 ${entry.version}。`,
        "package_resource",
        "motion.preset.apply",
      );
    }
  }

  // Material asset & SVG safety checks + deduplicated inline size estimation
  const seenSources = new Set<string>();
  let inlineBytes = 0;
  const checkedMaterials = new Set<string>();

  for (const type of allMaterialTypes) {
    const material = byType.get(type);
    if (!material || checkedMaterials.has(type)) continue;
    checkedMaterials.add(type);
    const affected = [...(nodesByMaterialType.get(type) ?? [])].sort();

    if (material.frameAsset && !validFrameAsset(material.frameAsset)) {
      safetyIssueCount++;
      pushItem(
        "invalid_frame_asset",
        "error",
        `materials/${type}/frameAsset`,
        affected,
        `物料「${type}」的帧序列配置不合法，无法安全打包或回放。`,
        "safety",
      );
    }
    if (material.impeller?.svg?.definition && !validSvgPart(material.impeller.svg.definition)) {
      safetyIssueCount++;
      pushItem(
        "invalid_svg_part",
        "error",
        `materials/${type}/svgPart`,
        affected,
        `物料「${type}」的 SVG 部件定义不合法。`,
        "safety",
      );
    }

    for (const src of collectMaterialSources(material)) {
      if (seenSources.has(src)) continue;
      seenSources.add(src);
      inlineBytes += utf8ByteLength(src);
      if (src.startsWith(SVG_DATA_PREFIX)) {
        try {
          const decoded = decodeURIComponent(src.slice(SVG_DATA_PREFIX.length));
          const inspected = inspectSvg(decoded);
          if (inspected.preview !== src) {
            safetyIssueCount++;
            pushItem(
              "unsafe_svg_resource",
              "error",
              `materials/${type}/svg`,
              affected,
              `物料「${type}」包含被拒绝或不规范的内联 SVG 资源。`,
              "safety",
            );
          }
        } catch (error) {
          safetyIssueCount++;
          const reason = error instanceof Error ? error.message : "invalid SVG";
          pushItem(
            "unsafe_svg_resource",
            "error",
            `materials/${type}/svg`,
            affected,
            `物料「${type}」包含不安全的内联 SVG 资源（${reason}），工程包将拒绝加载。`,
            "safety",
          );
        }
      }
    }
  }

  // Underlay safety check (reusing projectPackage rule; never echo raw src or credentials!)
  const underlaySrc = doc.canvas.underlay?.src;
  if (underlaySrc && isUnsafeUnderlaySrc(underlaySrc)) {
    safetyIssueCount++;
    pushItem(
      "unsafe_underlay_src",
      "error",
      "canvas.underlay.src",
      [],
      "画布底图地址包含不安全协议、路径穿越或内嵌凭证，完整工程包导出将被拒绝（已省略原始地址）。",
      "safety",
    );
  }

  // Connection URL & endpoint path safety checks (reusing projectPackage rules; never echo secrets!)
  for (const connection of Object.values(doc.dataSources.connections)) {
    if (isUnsafeConnectionBaseUrl(connection.baseUrl)) {
      safetyIssueCount++;
      pushItem(
        "unsafe_connection_url",
        "error",
        `connections/${connection.id}/baseUrl`,
        [],
        `数据源连接「${connection.name}」（${connection.id}）的基础地址包含内嵌凭证、查询参数或片段，工程包导出将被拒绝（已省略原始地址）。`,
        "safety",
      );
    }
    for (const [endpointKey, endpoint] of Object.entries(connection.deviceEndpoints ?? {})) {
      if (isUnsafeEndpointPath(endpoint.path)) {
        safetyIssueCount++;
        pushItem(
          "unsafe_endpoint_path",
          "error",
          `connections/${connection.id}/${endpointKey}`,
          [],
          `数据源连接「${connection.name}」（${connection.id}）的接口 ${endpointKey} 路径包含查询参数或片段，工程包导出将被拒绝。`,
          "safety",
        );
      }
    }
  }

  const documentBytes = utf8ByteLength(JSON.stringify(doc));
  const estimatedPayloadBytes = documentBytes + inlineBytes;
  if (estimatedPayloadBytes > PROJECT_PACKAGE_LIMIT) {
    safetyIssueCount++;
    pushItem(
      "package_budget_exceeded",
      "error",
      "projectPackage/size",
      [],
      `工程包预估体积 ${estimatedPayloadBytes} 字节超过上限 ${PROJECT_PACKAGE_LIMIT} 字节（32 MiB）。`,
      "safety",
    );
  }

  const readyForExport = !preflightItems.some((item) => item.severity === "error");

  return {
    evidence: {
      readyForExport,
      missingResourceCount,
      missingPartCount,
      missingExtensionCount,
      safetyIssueCount,
      estimatedPayloadBytes,
      packageLimitBytes: PROJECT_PACKAGE_LIMIT,
      sizeIsEstimate: true,
      preflightItems,
    },
    findings,
  };
}

function inspectEventStormRisks(
  doc: ReadonlyEditorDocument,
  nodesById: ReadonlyMap<string, DeepReadonly<NodeInstance>>,
): MotionAuditFinding[] {
  const findings: MotionAuditFinding[] = [];
  type EventRef = { nodeId: string; ruleId: string; sourceId: string; sourceRuleId?: string };
  const byRuleKey = new Map<string, EventRef>();
  const listenerCount = new Map<string, number>();

  for (const node of doc.nodes) {
    const events = node.motion?.events ?? [];
    for (const rule of events) {
      if (rule.enabled === false) continue;
      listenerCount.set(node.id, (listenerCount.get(node.id) ?? 0) + 1);
      if (
        (rule.retrigger === "parallel" || rule.retrigger === "queue") &&
        rule.limit !== undefined &&
        rule.limit >= 8
      ) {
        findings.push({
          id: `event-burst-${node.id}-${rule.id}`,
          source: "publish_check",
          category: "safety",
          severity: "warning",
          code: "event_storm_risk",
          scope: "node",
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          ruleKind: "events",
          detail: `${rule.id} · ${rule.retrigger} limit=${rule.limit}`,
          explanation: `对象「${node.name}」的联动事件 ${rule.id} 使用 ${rule.retrigger} 策略且并发/队列上限为 ${rule.limit}，高频触发时存在事件风暴风险。`,
          repairHint: {
            message: "建议降低 limit 上限或改用 ignore / merge / restart 策略。",
            actionKind: "manual_repair",
          },
        });
      }
      if (rule.sourceId && rule.sourceRuleId) {
        byRuleKey.set(JSON.stringify([node.id, rule.id]), {
          nodeId: node.id,
          ruleId: rule.id,
          sourceId: rule.sourceId,
          sourceRuleId: rule.sourceRuleId,
        });
      }
    }
  }

  for (const [nodeId, count] of listenerCount) {
    if (count < 8) continue;
    const node = nodesById.get(nodeId);
    findings.push({
      id: `event-fanin-${nodeId}`,
      source: "publish_check",
      category: "safety",
      severity: "warning",
      code: "event_storm_risk",
      scope: "node",
      nodeId,
      ...(node ? { nodeName: node.name, nodeType: node.type } : {}),
      ruleKind: "events",
      detail: `listeners=${count}`,
      explanation: `对象「${node?.name ?? nodeId}」挂载了 ${count} 条启用中的联动事件规则，存在高频触发叠加风险。`,
      repairHint: {
        message: "建议合并或精简重复触发的联动事件规则。",
        actionKind: "manual_repair",
      },
    });
  }

  const reportedCycles = new Set<string>();
  for (const [startKey, start] of byRuleKey) {
    const visited = new Set<string>([startKey]);
    let cursor: EventRef | undefined = start;
    while (cursor?.sourceRuleId) {
      const nextKey = JSON.stringify([cursor.sourceId, cursor.sourceRuleId]);
      if (visited.has(nextKey)) {
        if (!reportedCycles.has(startKey)) {
          reportedCycles.add(startKey);
          const node = nodesById.get(start.nodeId);
          findings.push({
            id: `event-cycle-${start.nodeId}-${start.ruleId}`,
            source: "publish_check",
            category: "safety",
            severity: "error",
            code: "event_cycle",
            scope: "node",
            nodeId: start.nodeId,
            ...(node ? { nodeName: node.name, nodeType: node.type } : {}),
            ruleKind: "events",
            detail: `${start.nodeId}/${start.ruleId} ↺ ${cursor.sourceId}/${cursor.sourceRuleId}`,
            explanation: `联动事件规则 ${start.nodeId}/${start.ruleId} 存在循环依赖，可能引发事件风暴。`,
            repairHint: {
              message: "请断开循环引用的 sourceId/sourceRuleId 事件链。",
              actionKind: "manual_repair",
            },
          });
        }
        break;
      }
      visited.add(nextKey);
      cursor = byRuleKey.get(nextKey);
    }
  }

  return findings;
}

function inspectPerformance(
  doc: ReadonlyEditorDocument,
  rows: readonly MotionRow[],
  metrics: MotionMetrics | undefined,
  nodesById: ReadonlyMap<string, DeepReadonly<NodeInstance>>,
): { evidence: MotionAuditPerformanceEvidence; findings: MotionAuditFinding[] } {
  const enabledRows = rows.filter((row) => row.enabled);
  const blinkCount = enabledRows.filter(
    (row) =>
      row.kind === "emphasis" && nodesById.get(row.nodeId)?.motion?.emphasis?.kind === "blink",
  ).length;
  const heavyEffectCount = enabledRows.filter((row) => {
    const node = nodesById.get(row.nodeId);
    if (row.kind === "emphasis" && node?.motion?.emphasis?.kind !== undefined) return true;
    if (row.kind === "trace" || row.kind === "custom") return true;
    if (row.kind === "flow") {
      const style = node?.geometryData?.flowStyle?.kind;
      return style !== undefined && HEAVY_FLOW_STYLES.has(style);
    }
    return false;
  }).length;

  const rulesPerNode = new Map<string, number>();
  const hotspotSet = new Set<string>();
  for (const row of enabledRows) {
    rulesPerNode.set(row.nodeId, (rulesPerNode.get(row.nodeId) ?? 0) + 1);
    const node = nodesById.get(row.nodeId);
    const isHeavy =
      row.kind === "emphasis" ||
      row.kind === "trace" ||
      row.kind === "custom" ||
      (row.kind === "flow" &&
        node?.geometryData?.flowStyle?.kind !== undefined &&
        HEAVY_FLOW_STYLES.has(node.geometryData.flowStyle.kind));
    if (isHeavy) hotspotSet.add(row.nodeId);
  }
  const multiEffectNodeIds: string[] = [];
  for (const [nodeId, count] of rulesPerNode) {
    if (count >= 3) {
      hotspotSet.add(nodeId);
      multiEffectNodeIds.push(nodeId);
    }
  }
  const hotspotNodeIds = [...hotspotSet].sort();
  const budgetExceeded = enabledRows.length > DEFAULT_ACTIVE_RULE_BUDGET;
  const hasMeasuredFrameTime =
    metrics !== undefined &&
    metrics.frameIntervalMs !== null &&
    Number.isFinite(metrics.frameIntervalMs);

  const findings: MotionAuditFinding[] = [];
  let complianceStatus: MotionAuditPerformanceEvidence["complianceStatus"];
  let disclaimer: string;

  if (hasMeasuredFrameTime && metrics) {
    const slowFrame = metrics.frameIntervalMs! > 33.4;
    const elevatedFrame = metrics.frameIntervalMs! > 16.7 && metrics.frameIntervalMs! <= 33.4;
    const degraded = metrics.degradations > 0 || metrics.reason === "slow";
    const highLatency = metrics.updateLatencyMs !== null && metrics.updateLatencyMs > 100;

    if (slowFrame) {
      findings.push({
        id: "perf-measured-slow-frame",
        source: "performance_metrics",
        category: "performance",
        severity: "warning",
        code: "slow_frame_interval",
        scope: "canvas",
        detail: `${metrics.frameIntervalMs!.toFixed(1)} ms (> 33.4 ms)`,
        explanation: `实测帧间隔 ${metrics.frameIntervalMs!.toFixed(1)} ms，已超过 30fps 预算（33.4 ms），当前画质 ${metrics.level}，活跃对象 ${metrics.activeCount}。`,
        repairHint: {
          message: "建议降低播放画质或停用高开销装饰效果（闪烁/粒子/扫光/多效果叠加）。",
          actionKind: "manual_repair",
        },
      });
    } else if (elevatedFrame) {
      findings.push({
        id: "perf-measured-elevated-frame",
        source: "performance_metrics",
        category: "performance",
        severity: "warning",
        code: "elevated_frame_interval",
        scope: "canvas",
        detail: `${metrics.frameIntervalMs!.toFixed(1)} ms (> 16.7 ms)`,
        explanation: `实测帧间隔 ${metrics.frameIntervalMs!.toFixed(1)} ms，超过 60fps 目标（16.7 ms），但低于 33.4 ms。`,
        repairHint: {
          message: "如需稳定 60fps，可关注热点对象并精简高频装饰动画。",
          actionKind: "manual_repair",
        },
      });
    }

    if (degraded) {
      findings.push({
        id: "perf-measured-degraded",
        source: "performance_metrics",
        category: "performance",
        severity: "warning",
        code: "quality_degraded",
        scope: "canvas",
        detail: `level=${metrics.level}, reason=${metrics.reason ?? "none"}, degradations=${metrics.degradations}`,
        explanation: `播放器已发生画质降级（等级 ${metrics.level}，原因 ${metrics.reason ?? "无"}，累计降级 ${metrics.degradations} 次）。`,
        repairHint: {
          message: "请检查高开销规则或降低终端同屏活跃动画数量。",
          actionKind: "manual_repair",
        },
      });
    }

    if (highLatency) {
      findings.push({
        id: "perf-measured-high-latency",
        source: "performance_metrics",
        category: "performance",
        severity: "warning",
        code: "high_update_latency",
        scope: "canvas",
        detail: `${metrics.updateLatencyMs!.toFixed(1)} ms (> 100 ms)`,
        explanation: `实测数据更新到画面绘制延迟 ${metrics.updateLatencyMs!.toFixed(1)} ms，超过 100 ms。`,
        repairHint: {
          message: "请排查高频推送批处理与高开销动效渲染。",
          actionKind: "manual_repair",
        },
      });
    }

    if (findings.length > 0 || budgetExceeded) {
      complianceStatus = "risk_detected";
      disclaimer =
        "已引用当前会话实测帧耗时与降级指标；检测到性能风险，不能声明性能达标，仍需结合目标终端复测。";
    } else {
      complianceStatus = "observed_within_budget_not_benchmarked";
      disclaimer =
        "当前仅反映单次会话实测帧耗时在预算内，不代表五档规模压测或长时间运行（长稳）已达标。";
    }
  } else {
    complianceStatus = "unverified_estimate";
    disclaimer =
      "无帧耗时实测数据：以下性能评估为基于静态节点与规则数的估计，不能用于宣称性能达标。";
    if (
      budgetExceeded ||
      heavyEffectCount >= 10 ||
      doc.nodes.length >= 300 ||
      enabledRows.length >= 50 ||
      multiEffectNodeIds.length > 0
    ) {
      findings.push({
        id: "perf-estimated-risk",
        source: "performance_estimate",
        category: "performance",
        severity: "warning",
        code: "estimated_performance_risk",
        scope: "canvas",
        detail: `nodes=${doc.nodes.length}, enabledRules=${enabledRows.length}, heavyEffects=${heavyEffectCount}, hotspots=${hotspotNodeIds.length}`,
        explanation: `【估计，无帧耗时实测】节点 ${doc.nodes.length} 个、启用规则 ${enabledRows.length} 条、高开销效果 ${heavyEffectCount} 处、热点对象 ${hotspotNodeIds.length} 个，存在潜在性能风险（非实测结果）。`,
        repairHint: {
          message: "请在真实播放画面中采样帧耗时后再判断性能是否达标，必要时减少高开销叠加效果。",
          actionKind: "manual_repair",
        },
      });
    }
  }

  return {
    evidence: {
      evidenceBasis: hasMeasuredFrameTime ? "measured" : "estimated",
      isEstimate: !hasMeasuredFrameTime,
      hasMeasuredFrameTime,
      complianceStatus,
      disclaimer,
      measuredMetrics: metrics ? { ...metrics } : null,
      staticLoad: {
        nodeCount: doc.nodes.length,
        totalRuleCount: rows.length,
        enabledRuleCount: enabledRows.length,
        activeRuleBudget: DEFAULT_ACTIVE_RULE_BUDGET,
        estimatedActiveMotionCount: enabledRows.length,
        blinkCount,
        heavyEffectCount,
        budgetExceeded,
      },
      hotspotNodeIds,
    },
    findings,
  };
}

function collectBindingDiagnostics(
  context: MotionAgentAuditContext,
  rows: readonly MotionRow[],
  nodesById: ReadonlyMap<string, DeepReadonly<NodeInstance>>,
  effectiveCanRead: (nodeId: string, propertyId: string, device?: MotionDevice) => boolean,
): {
  diagnostics: MotionAuditBindingDiagnostic[];
  redactedInputCount: number;
  authorizedInputCount: number;
} {
  const diagnostics: MotionAuditBindingDiagnostic[] = [];
  let redactedInputCount = 0;
  let authorizedInputCount = 0;
  const seen = new Set<string>();

  for (const row of rows) {
    const nodeName = nodesById.get(row.nodeId)?.name ?? row.nodeId;
    for (const [connectionId, deviceId, propertyId] of row.fields) {
      if (!connectionId || !deviceId || !propertyId) continue;
      const dedupeKey = JSON.stringify([row.nodeId, row.key, connectionId, deviceId, propertyId]);
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const device: MotionDevice = { connectionId, deviceId };
      const reading = findReading(context.readings, device, propertyId);
      const valueVisible = effectiveCanRead(row.nodeId, propertyId, device);
      if (valueVisible) authorizedInputCount++;
      else redactedInputCount++;

      // Do not probe prop.value when unauthorized and reading metadata is absent (prevents nullness oracle).
      const prop = valueVisible
        ? (() => {
            const record = context.lookupDevice?.(connectionId, deviceId) ?? null;
            return record
              ? discoverDeviceRealtimeProperties(record).find((item) => item.key === propertyId)
              : undefined;
          })()
        : undefined;

      const quality =
        reading?.status ??
        (valueVisible
          ? prop
            ? prop.value === null
              ? "empty"
              : prop.value === undefined
                ? "waiting"
                : "ok"
            : "waiting"
          : "waiting");

      const shouldInclude =
        reading !== undefined || ABNORMAL_QUALITIES.has(quality) || !valueVisible;
      if (!shouldInclude) continue;

      const scalar = valueVisible ? toScalarValue(prop?.value) : undefined;
      diagnostics.push({
        nodeId: row.nodeId,
        nodeName,
        ruleKey: row.key,
        ruleKind: row.kind,
        propertyId,
        device: summarizeDevice(context, device),
        quality,
        valueVisible,
        ...(valueVisible && scalar !== undefined ? { value: scalar } : {}),
        authorizedSummary: buildAuthorizedSummary(quality, valueVisible),
      });
    }
  }

  return { diagnostics, redactedInputCount, authorizedInputCount };
}

export function auditMotionProjectForAgent(
  context: MotionAgentAuditContext,
  input: MotionAuditInput = {},
): MotionAuditResult {
  const doc = context.document;
  const nodesById = new Map(doc.nodes.map((node) => [node.id, node]));
  const materialsByType = new Map(context.materials.map((material) => [material.type, material]));

  let targetIdSet: Set<string> | undefined;
  let normalizedTargetIds: string[] | undefined;
  if (input.targetIds !== undefined) {
    const uniqueTargetIds = [...new Set(input.targetIds)];
    const missingTargetIds = uniqueTargetIds.filter((id) => !nodesById.has(id));
    if (missingTargetIds.length > 0) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "target_not_found",
          message: `未找到指定的审计目标：${missingTargetIds.join(", ")}`,
          details: { missingTargetIds },
        },
      };
    }
    normalizedTargetIds = uniqueTargetIds;
    targetIdSet = new Set(uniqueTargetIds);
  }

  const categorySet = input.categories ? new Set(input.categories) : undefined;
  const severitySet = input.severities ? new Set(input.severities) : undefined;
  const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(input.limit ?? DEFAULT_LIMIT)));

  // 1. Manager evidence
  const rows = listMotionRules(doc, context.materials, context.inspectMotion);
  const rowsByKey = new Map(rows.map((row) => [row.key, row]));
  const byKind = createEmptyRuleKindCounts();
  let enabledRules = 0;
  let activeRules = 0;
  let disabledRules = 0;
  let pendingRules = 0;
  let errorRules = 0;
  for (const row of rows) {
    byKind[row.kind]++;
    if (row.enabled) enabledRules++;
    if (row.status === "active") activeRules++;
    else if (row.status === "disabled") disabledRules++;
    else if (row.status === "pending") pendingRules++;
    else if (row.status === "error") errorRules++;
  }

  // 2. Publish check evidence (strictly default policy — never relaxed, always fail-closed on raw values)
  const effectiveCanRead = (nodeId: string, propertyId: string, device?: MotionDevice): boolean => {
    if (device && findReading(context.readings, device, propertyId)?.status === "authPaused") {
      return false;
    }
    return context.canRead?.(nodeId, propertyId, device) === true;
  };
  const publishResult = checkMotionPublish(doc, {
    materials: context.materials,
    lookup: context.lookupDevice,
    canRead: effectiveCanRead,
  });
  const countsByCode = createEmptyPublishCodeCounts();
  let publishErrorCount = 0;
  let publishWarningCount = 0;
  for (const issue of publishResult.issues) {
    countsByCode[issue.code]++;
    if (issue.severity === "error") publishErrorCount++;
    else publishWarningCount++;
  }
  const publishFindings = publishResult.issues.map((issue, index) =>
    mapPublishIssueToFinding(issue, index, nodesById, rowsByKey, materialsByType),
  );

  // 3. Project package evidence
  const packageAudit = inspectProjectPackage(doc, context.materials, nodesById);

  // 4. Performance evidence (measured vs explicit estimate)
  const measuredMetrics = context.getMotionMetrics?.();
  const perfAudit = inspectPerformance(doc, rows, measuredMetrics, nodesById);

  // 5. Event storm checks + combine and filter findings
  const eventStormFindings = inspectEventStormRisks(doc, nodesById);
  const allFindings: MotionAuditFinding[] = [
    ...publishFindings,
    ...eventStormFindings,
    ...packageAudit.findings,
    ...perfAudit.findings,
  ];

  const filteredFindings = allFindings
    .filter((finding) => {
      if (targetIdSet) {
        const matchesNode = Boolean(finding.nodeId && targetIdSet.has(finding.nodeId));
        const matchesAffected = finding.affectedNodeIds?.some((id) => targetIdSet.has(id)) ?? false;
        if (!matchesNode && !matchesAffected) return false;
      }
      if (categorySet && !categorySet.has(finding.category)) return false;
      if (severitySet && !severitySet.has(finding.severity)) return false;
      return true;
    })
    .sort((left, right) => {
      if (left.severity !== right.severity) return left.severity === "error" ? -1 : 1;
      if (left.source !== right.source) return left.source.localeCompare(right.source);
      const leftNode = left.nodeId ?? "";
      const rightNode = right.nodeId ?? "";
      if (leftNode !== rightNode) return leftNode.localeCompare(rightNode);
      return left.id.localeCompare(right.id);
    });

  const byCategory = createEmptyCategoryCounts();
  let errorCount = 0;
  let warningCount = 0;
  const affectedMap = new Map<
    string,
    {
      nodeId: string;
      nodeName: string;
      nodeType: string;
      errorCount: number;
      warningCount: number;
      categories: Set<MotionAuditCategory>;
      ruleKeys: Set<string>;
    }
  >();

  for (const finding of filteredFindings) {
    byCategory[finding.category]++;
    if (finding.severity === "error") errorCount++;
    else warningCount++;
    const attributedIds =
      finding.affectedNodeIds && finding.affectedNodeIds.length > 0
        ? finding.affectedNodeIds
        : finding.nodeId
          ? [finding.nodeId]
          : [];
    for (const attributedId of attributedIds) {
      if (targetIdSet && !targetIdSet.has(attributedId)) continue;
      const node = nodesById.get(attributedId);
      const entry = affectedMap.get(attributedId) ?? {
        nodeId: attributedId,
        nodeName: node?.name ?? attributedId,
        nodeType: node?.type ?? "",
        errorCount: 0,
        warningCount: 0,
        categories: new Set<MotionAuditCategory>(),
        ruleKeys: new Set<string>(),
      };
      if (finding.severity === "error") entry.errorCount++;
      else entry.warningCount++;
      entry.categories.add(finding.category);
      if (finding.ruleKey) entry.ruleKeys.add(finding.ruleKey);
      affectedMap.set(attributedId, entry);
    }
  }

  const affectedNodes: MotionAuditAffectedNode[] = [...affectedMap.values()]
    .map((entry) => ({
      nodeId: entry.nodeId,
      nodeName: entry.nodeName,
      nodeType: entry.nodeType,
      errorCount: entry.errorCount,
      warningCount: entry.warningCount,
      categories: ALL_CATEGORIES.filter((cat) => entry.categories.has(cat)),
      ruleKeys: [...entry.ruleKeys].sort(),
    }))
    .sort((left, right) => {
      if (left.errorCount !== right.errorCount) return right.errorCount - left.errorCount;
      if (left.warningCount !== right.warningCount) return right.warningCount - left.warningCount;
      return left.nodeId.localeCompare(right.nodeId);
    });

  const findingRuleKeys = new Set(
    filteredFindings.map((finding) => finding.ruleKey).filter((key): key is string => Boolean(key)),
  );
  const flaggedRows: MotionAuditFlaggedRow[] = rows
    .filter((row) => {
      if (targetIdSet && !targetIdSet.has(row.nodeId)) return false;
      return row.status === "pending" || row.status === "error" || findingRuleKeys.has(row.key);
    })
    .slice(0, MAX_FLAGGED_ROWS)
    .map((row) => ({
      ruleKey: row.key,
      nodeId: row.nodeId,
      nodeName: nodesById.get(row.nodeId)?.name ?? row.nodeId,
      kind: row.kind,
      detail: row.detail,
      enabled: row.enabled,
      status: row.status,
      ...(row.playback === undefined ? {} : { playback: row.playback }),
      devices: row.devices
        .map(([connectionId, deviceId]) =>
          connectionId && deviceId ? summarizeDevice(context, { connectionId, deviceId }) : null,
        )
        .filter((device): device is MotionDeviceSummary => device !== null),
      fieldKeys: row.fields.map(([, , propertyId]) => propertyId).filter((key) => key.length > 0),
    }));

  const scopedRows = targetIdSet ? rows.filter((row) => targetIdSet.has(row.nodeId)) : rows;
  const bindingResult = collectBindingDiagnostics(context, scopedRows, nodesById, effectiveCanRead);

  const visibleFindings = filteredFindings.slice(0, limit);
  const truncated = filteredFindings.length > limit;
  const perfNote = perfAudit.evidence.isEstimate
    ? "性能为无实测估计"
    : `性能实测帧间隔 ${perfAudit.evidence.measuredMetrics!.frameIntervalMs!.toFixed(1)} ms`;
  const summary = `工程风险审计完成：发现 ${errorCount} 个错误、${warningCount} 个警告，涉及 ${affectedNodes.length} 个对象（管理器共 ${rows.length} 条规则，交付检查${publishResult.canPublish ? "可发布" : "被阻断"}，工程包${packageAudit.evidence.readyForExport ? "可导出" : "存在缺项或安全问题"}，${perfNote}）。`;

  return {
    ok: true,
    summary,
    data: {
      scope: {
        ...(normalizedTargetIds ? { targetIds: normalizedTargetIds } : {}),
        ...(input.categories ? { categories: [...input.categories] } : {}),
        ...(input.severities ? { severities: [...input.severities] } : {}),
        limit,
        totalFindings: filteredFindings.length,
        truncated,
      },
      summaryCounts: {
        total: filteredFindings.length,
        error: errorCount,
        warning: warningCount,
        affectedNodeCount: affectedNodes.length,
        byCategory,
      },
      affectedNodes,
      findings: visibleFindings,
      manager: {
        totalRules: rows.length,
        enabledRules,
        activeRules,
        disabledRules,
        pendingRules,
        errorRules,
        byKind,
        flaggedRows,
      },
      publishCheck: {
        canPublish: publishResult.canPublish,
        policyModified: false,
        activeRuleBudget: DEFAULT_ACTIVE_RULE_BUDGET,
        errorCount: publishErrorCount,
        warningCount: publishWarningCount,
        countsByCode,
      },
      projectPackage: packageAudit.evidence,
      performance: perfAudit.evidence,
      bindingDiagnostics: bindingResult.diagnostics,
      privacy: {
        credentialsIncluded: false,
        rawValuesRedacted:
          bindingResult.redactedInputCount > 0 || bindingResult.authorizedInputCount === 0,
        redactedInputCount: bindingResult.redactedInputCount,
        authorizedInputCount: bindingResult.authorizedInputCount,
      },
      readOnlyAudit: {
        mutatedDocument: false,
        modifiedPublishPolicy: false,
        repairRequiresWriteTool: true,
      },
    },
  };
}
