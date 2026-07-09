import type { EditorDocument, NodeInstance } from "../types/schema";
import type { MaterialItem } from "../types/schema";

import {
  type AgentContextBudgetPolicy,
  resolveAgentContextBudgetPolicy,
} from "./budget";
import { type AgentMaterialSummary, summarizeAgentMaterials } from "./materials";
import {
  type AgentContextRedactionPolicy,
  type AgentRedactionMetadata,
  createAgentRedactor,
} from "./redaction";
import {
  type AgentCanvasTarget,
  type AgentPipeScopeSummary,
  type AgentScopeSkippedSummary,
  type AgentTargetSummary,
  classifyAgentCanvasScope,
  getAgentNodeWorldBounds,
} from "./scope";
import type { AgentValidationIssue } from "./types";

export type AgentExtraBusinessContextKind = "customer" | "site" | "asset" | "area" | "note";

export interface AgentSafeNodeSummary {
  id: string;
  type: string;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  name?: string;
  deviceInfo?: {
    isBound: boolean;
    deviceId?: string;
    deviceName?: string;
  };
  dataBindingCount: number;
  runtimeVisualRuleCount: number;
}

export interface AgentSafeExtraBusinessContextItem {
  kind: AgentExtraBusinessContextKind;
  label?: string;
  identifier?: string;
  description?: string;
}

export interface AgentSkippedSummary {
  kind: "node" | "pipe" | "material" | "extra_context" | "target" | "safe_context_chars";
  id?: string;
  safeSummary: string;
}

export interface AgentContextBudgetMetadata {
  policy: AgentContextBudgetPolicy;
  originalCounts: {
    writableNodes: number;
    readonlyNodes: number;
    affectedPipes: number;
    materials: number;
    extraContext: number;
  };
  includedCounts: {
    writableNodes: number;
    readonlyNodes: number;
    affectedPipes: number;
    materials: number;
    extraContext: number;
  };
  totalChars: number;
  truncatedByCharBudget: boolean;
}

export interface AgentCanvasContext {
  protocol: {
    agentRuntimeProtocolVersion: 1;
    canvasIntentIrVersion: 1;
  };
  target: AgentTargetSummary;
  writableNodes: AgentSafeNodeSummary[];
  readonlyNodes: AgentSafeNodeSummary[];
  affectedPipes: AgentPipeScopeSummary[];
  materials: AgentMaterialSummary[];
  extraContext: AgentSafeExtraBusinessContextItem[];
  redaction: AgentRedactionMetadata;
  budget: AgentContextBudgetMetadata;
  warnings: AgentValidationIssue[];
  skipped: AgentSkippedSummary[];
}

export interface BuildAgentCanvasContextOptions {
  document: EditorDocument;
  materials: readonly MaterialItem[];
  target: AgentCanvasTarget;
  redactionPolicy?: AgentContextRedactionPolicy;
  budgetPolicy?: Partial<AgentContextBudgetPolicy>;
  extraContext?: readonly unknown[];
}

type UnknownRecord = Record<string, unknown>;

function warning(params: {
  code: AgentValidationIssue["code"];
  safeSummary: string;
  path?: string;
}): AgentValidationIssue {
  return {
    code: params.code,
    severity: "warning",
    safeSummary: params.safeSummary,
    path: params.path,
  };
}

function toSkippedSummary(item: AgentScopeSkippedSummary): AgentSkippedSummary {
  return {
    kind: item.kind,
    id: item.id,
    safeSummary: item.safeSummary,
  };
}

function sliceWithSkipped<T>(
  items: readonly T[],
  max: number,
  makeSkipped: (item: T) => AgentSkippedSummary,
): { included: T[]; skipped: AgentSkippedSummary[] } {
  const included = items.slice(0, max);
  const skipped = items.slice(max).map((item) => makeSkipped(item));
  return { included, skipped };
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isExtraContextKind(value: unknown): value is AgentExtraBusinessContextKind {
  return (
    value === "customer" ||
    value === "site" ||
    value === "asset" ||
    value === "area" ||
    value === "note"
  );
}

function countExtraContextItems(items: readonly unknown[] | undefined): number {
  return Array.isArray(items) ? items.length : 0;
}

function containsUnsupportedExtraPayload(record: UnknownRecord): boolean {
  const allowed = new Set(["kind", "label", "identifier", "description"]);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) return true;
    const value = record[key];
    if (value !== undefined && typeof value !== "string") return true;
  }
  return false;
}

function getOptionalString(record: UnknownRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function redactExtraField(
  kind: AgentExtraBusinessContextKind,
  field: "label" | "identifier" | "description",
  value: string | undefined,
  redactor: ReturnType<typeof createAgentRedactor>,
): string | undefined {
  if (value === undefined) return undefined;
  if (field === "label") return redactor.redact("extraLabel", value);
  if (field === "description") return redactor.redact("extraDescription", value);
  if (kind === "customer") return redactor.redact("customerIdentifier", value);
  if (kind === "site") return redactor.redact("siteIdentifier", value);
  if (kind === "asset") return redactor.redact("assetIdentifier", value);
  if (kind === "area") return redactor.redact("areaIdentifier", value);
  return redactor.redact("extraDescription", value);
}

function sanitizeExtraContext(
  items: readonly unknown[] | undefined,
  redactor: ReturnType<typeof createAgentRedactor>,
): {
  items: AgentSafeExtraBusinessContextItem[];
  warnings: AgentValidationIssue[];
  skipped: AgentSkippedSummary[];
} {
  const safeItems: AgentSafeExtraBusinessContextItem[] = [];
  const warnings: AgentValidationIssue[] = [];
  const skipped: AgentSkippedSummary[] = [];

  if (items === undefined) return { items: safeItems, warnings, skipped };

  for (const [index, item] of items.entries()) {
    if (
      !isRecord(item) ||
      !isExtraContextKind(item.kind) ||
      containsUnsupportedExtraPayload(item)
    ) {
      warnings.push(
        warning({
          code: "unsupported_extra_context",
          path: `extraContext[${index}]`,
          safeSummary:
            "Extra business context item was skipped because it is not a supported flat shape.",
        }),
      );
      skipped.push({
        kind: "extra_context",
        safeSummary: `Unsupported extra business context item at index ${index} was skipped.`,
      });
      continue;
    }

    const kind = item.kind;
    safeItems.push({
      kind,
      label: redactExtraField(kind, "label", getOptionalString(item, "label"), redactor),
      identifier: redactExtraField(
        kind,
        "identifier",
        getOptionalString(item, "identifier"),
        redactor,
      ),
      description: redactExtraField(
        kind,
        "description",
        getOptionalString(item, "description"),
        redactor,
      ),
    });
  }

  return { items: safeItems, warnings, skipped };
}

function buildNodeSummary(
  node: NodeInstance,
  redactor: ReturnType<typeof createAgentRedactor>,
): AgentSafeNodeSummary {
  const bounds = getAgentNodeWorldBounds(node);
  const deviceInfo = node.businessData.deviceInfo;
  return {
    id: node.id,
    type: node.type,
    bounds: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    },
    name: redactor.redact("nodeName", node.name),
    deviceInfo: {
      isBound: deviceInfo.isBound,
      deviceId: redactor.redact("deviceId", deviceInfo.deviceId),
      deviceName: redactor.redact("deviceName", deviceInfo.deviceName),
    },
    dataBindingCount: node.businessData.dataBindings.length,
    runtimeVisualRuleCount: node.runtimeStyle?.visualRules?.length ?? 0,
  };
}

function addBudgetWarning(
  warnings: AgentValidationIssue[],
  skipped: readonly AgentSkippedSummary[],
): void {
  if (skipped.length === 0) return;
  if (warnings.some((item) => item.code === "context_budget_exceeded")) return;
  warnings.push(
    warning({
      code: "context_budget_exceeded",
      safeSummary: "Agent safe context exceeded the configured budget and was stably trimmed.",
    }),
  );
}

function makeBudgetMetadata(params: {
  policy: AgentContextBudgetPolicy;
  originalCounts: AgentContextBudgetMetadata["originalCounts"];
  context: Omit<AgentCanvasContext, "budget">;
  truncatedByCharBudget: boolean;
}): AgentContextBudgetMetadata {
  return {
    policy: params.policy,
    originalCounts: params.originalCounts,
    includedCounts: {
      writableNodes: params.context.writableNodes.length,
      readonlyNodes: params.context.readonlyNodes.length,
      affectedPipes: params.context.affectedPipes.length,
      materials: params.context.materials.length,
      extraContext: params.context.extraContext.length,
    },
    totalChars: JSON.stringify(params.context).length,
    truncatedByCharBudget: params.truncatedByCharBudget,
  };
}

function trimForCharBudget(
  context: Omit<AgentCanvasContext, "budget">,
  policy: AgentContextBudgetPolicy,
): { context: Omit<AgentCanvasContext, "budget">; truncated: boolean } {
  let next = context;
  let truncated = false;

  function currentLength(): number {
    return JSON.stringify(next).length;
  }

  function removeLast<T>(
    key: "readonlyNodes" | "materials" | "affectedPipes" | "extraContext" | "writableNodes",
    makeSkipped: (item: T) => AgentSkippedSummary,
  ): boolean {
    const items = next[key] as T[];
    const item = items[items.length - 1];
    if (!item) return false;
    next = {
      ...next,
      [key]: items.slice(0, -1),
      skipped: [...next.skipped, makeSkipped(item)],
    };
    truncated = true;
    return true;
  }

  while (currentLength() > policy.maxSafeContextChars) {
    const removed =
      removeLast<AgentSafeNodeSummary>("readonlyNodes", (node) => ({
        kind: "safe_context_chars",
        id: node.id,
        safeSummary: `Readonly node "${node.id}" was removed to satisfy safe context char budget.`,
      })) ||
      removeLast<AgentMaterialSummary>("materials", (material) => ({
        kind: "safe_context_chars",
        id: material.type,
        safeSummary: `Material "${material.type}" was removed to satisfy safe context char budget.`,
      })) ||
      removeLast<AgentPipeScopeSummary>("affectedPipes", (pipe) => ({
        kind: "safe_context_chars",
        id: pipe.id,
        safeSummary: `Pipe "${pipe.id}" was removed to satisfy safe context char budget.`,
      })) ||
      removeLast<AgentSafeExtraBusinessContextItem>("extraContext", (item) => ({
        kind: "safe_context_chars",
        id: item.kind,
        safeSummary: `Extra context "${item.kind}" was removed to satisfy safe context char budget.`,
      })) ||
      removeLast<AgentSafeNodeSummary>("writableNodes", (node) => ({
        kind: "safe_context_chars",
        id: node.id,
        safeSummary: `Writable node "${node.id}" was removed to satisfy safe context char budget.`,
      }));

    if (!removed) break;
  }

  if (truncated) {
    next = {
      ...next,
      warnings: [
        ...next.warnings.filter((item) => item.code !== "context_budget_exceeded"),
        warning({
          code: "context_budget_exceeded",
          safeSummary: "Agent safe context exceeded the total character budget and was trimmed.",
        }),
      ],
    };
  }

  return { context: next, truncated };
}

export function buildAgentCanvasContext(
  options: BuildAgentCanvasContextOptions,
): AgentCanvasContext {
  const policy = resolveAgentContextBudgetPolicy(options.budgetPolicy);
  const redactor = createAgentRedactor(options.redactionPolicy);
  const classification = classifyAgentCanvasScope(options.document, options.target);
  const nodeMap = new Map(options.document.nodes.map((node) => [node.id, node]));
  const originalCounts = {
    writableNodes: classification.writableNodeIds.length,
    readonlyNodes: classification.readonlyNodeIds.length,
    affectedPipes: classification.affectedPipes.length,
    materials: options.materials.length,
    extraContext: countExtraContextItems(options.extraContext),
  };

  const writableNodeCandidates = classification.writableNodeIds
    .map((id) => nodeMap.get(id))
    .filter((node): node is NodeInstance => node !== undefined)
    .map((node) => buildNodeSummary(node, redactor));
  const readonlyNodeCandidates = classification.readonlyNodeIds
    .map((id) => nodeMap.get(id))
    .filter((node): node is NodeInstance => node !== undefined)
    .map((node) => buildNodeSummary(node, redactor));
  const materialCandidates = summarizeAgentMaterials(options.materials, redactor);
  const extra = sanitizeExtraContext(options.extraContext, redactor);

  const writable = sliceWithSkipped(writableNodeCandidates, policy.maxWritableNodes, (node) => ({
    kind: "node",
    id: node.id,
    safeSummary: `Writable node "${node.id}" was omitted by context budget.`,
  }));
  const readonly = sliceWithSkipped(
    readonlyNodeCandidates,
    policy.maxReadonlyContextNodes,
    (node) => ({
      kind: "node",
      id: node.id,
      safeSummary: `Readonly node "${node.id}" was omitted by context budget.`,
    }),
  );
  const pipes = sliceWithSkipped(classification.affectedPipes, policy.maxAffectedPipes, (pipe) => ({
    kind: "pipe",
    id: pipe.id,
    safeSummary: `Pipe "${pipe.id}" was omitted by context budget.`,
  }));
  const materials = sliceWithSkipped(materialCandidates, policy.maxMaterials, (material) => ({
    kind: "material",
    id: material.type,
    safeSummary: `Material "${material.type}" was omitted by context budget.`,
  }));
  const extraContext = sliceWithSkipped(extra.items, policy.maxExtraContextItems, (item) => ({
    kind: "extra_context",
    id: item.kind,
    safeSummary: `Extra context "${item.kind}" was omitted by context budget.`,
  }));

  const skipped = [
    ...classification.skipped.map((item) => toSkippedSummary(item)),
    ...extra.skipped,
    ...writable.skipped,
    ...readonly.skipped,
    ...pipes.skipped,
    ...materials.skipped,
    ...extraContext.skipped,
  ];
  const warnings = [...classification.warnings, ...extra.warnings];
  addBudgetWarning(warnings, skipped);

  const contextWithoutBudget: Omit<AgentCanvasContext, "budget"> = {
    protocol: {
      agentRuntimeProtocolVersion: 1,
      canvasIntentIrVersion: 1,
    },
    target: classification.target,
    writableNodes: writable.included,
    readonlyNodes: readonly.included,
    affectedPipes: pipes.included,
    materials: materials.included,
    extraContext: extraContext.included,
    redaction: redactor.metadata(),
    warnings,
    skipped,
  };

  const trimmed = trimForCharBudget(contextWithoutBudget, policy);
  const budget = makeBudgetMetadata({
    policy,
    originalCounts,
    context: trimmed.context,
    truncatedByCharBudget: trimmed.truncated,
  });

  return { ...trimmed.context, budget };
}
