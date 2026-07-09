export interface AgentContextBudgetPolicy {
  maxWritableNodes: number;
  maxReadonlyContextNodes: number;
  maxAffectedPipes: number;
  maxMaterials: number;
  maxExtraContextItems: number;
  maxSafeContextChars: number;
}

export interface AgentSafeSummaryBudgetPolicy {
  maxTimelineSummaryChars: number;
  maxToolInputSummaryChars: number;
  maxToolOutputSummaryChars: number;
}

export const defaultAgentContextBudgetPolicy: AgentContextBudgetPolicy = {
  maxWritableNodes: 25,
  maxReadonlyContextNodes: 40,
  maxAffectedPipes: 25,
  maxMaterials: 60,
  maxExtraContextItems: 20,
  maxSafeContextChars: 20_000,
};

export const defaultAgentSafeSummaryBudgetPolicy: AgentSafeSummaryBudgetPolicy = {
  maxTimelineSummaryChars: 300,
  maxToolInputSummaryChars: 300,
  maxToolOutputSummaryChars: 300,
};

function normalizePositiveInt(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.trunc(value));
}

export function resolveAgentContextBudgetPolicy(
  policy: Partial<AgentContextBudgetPolicy> | undefined,
): AgentContextBudgetPolicy {
  return {
    maxWritableNodes: normalizePositiveInt(
      policy?.maxWritableNodes,
      defaultAgentContextBudgetPolicy.maxWritableNodes,
    ),
    maxReadonlyContextNodes: normalizePositiveInt(
      policy?.maxReadonlyContextNodes,
      defaultAgentContextBudgetPolicy.maxReadonlyContextNodes,
    ),
    maxAffectedPipes: normalizePositiveInt(
      policy?.maxAffectedPipes,
      defaultAgentContextBudgetPolicy.maxAffectedPipes,
    ),
    maxMaterials: normalizePositiveInt(
      policy?.maxMaterials,
      defaultAgentContextBudgetPolicy.maxMaterials,
    ),
    maxExtraContextItems: normalizePositiveInt(
      policy?.maxExtraContextItems,
      defaultAgentContextBudgetPolicy.maxExtraContextItems,
    ),
    maxSafeContextChars: normalizePositiveInt(
      policy?.maxSafeContextChars,
      defaultAgentContextBudgetPolicy.maxSafeContextChars,
    ),
  };
}

export function resolveAgentSafeSummaryBudgetPolicy(
  policy: Partial<AgentSafeSummaryBudgetPolicy> | undefined,
): AgentSafeSummaryBudgetPolicy {
  return {
    maxTimelineSummaryChars: normalizePositiveInt(
      policy?.maxTimelineSummaryChars,
      defaultAgentSafeSummaryBudgetPolicy.maxTimelineSummaryChars,
    ),
    maxToolInputSummaryChars: normalizePositiveInt(
      policy?.maxToolInputSummaryChars,
      defaultAgentSafeSummaryBudgetPolicy.maxToolInputSummaryChars,
    ),
    maxToolOutputSummaryChars: normalizePositiveInt(
      policy?.maxToolOutputSummaryChars,
      defaultAgentSafeSummaryBudgetPolicy.maxToolOutputSummaryChars,
    ),
  };
}

export function truncateAgentSafeSummary(value: string, maxChars: number): string {
  if (maxChars <= 0) return "";
  if (value.length <= maxChars) return value;
  const marker = "...";
  if (maxChars <= marker.length) return value.slice(0, maxChars);
  return `${value.slice(0, maxChars - marker.length)}${marker}`;
}
