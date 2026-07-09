export {
  defaultAgentContextBudgetPolicy,
  defaultAgentSafeSummaryBudgetPolicy,
  resolveAgentContextBudgetPolicy,
  resolveAgentSafeSummaryBudgetPolicy,
  truncateAgentSafeSummary,
} from "./budget";
export type { AgentContextBudgetPolicy, AgentSafeSummaryBudgetPolicy } from "./budget";

export { buildAgentCanvasContext } from "./context";
export type {
  AgentCanvasContext,
  AgentContextBudgetMetadata,
  AgentExtraBusinessContextKind,
  AgentSafeExtraBusinessContextItem,
  AgentSafeNodeSummary,
  AgentSkippedSummary,
  BuildAgentCanvasContextOptions,
} from "./context";

export {
  matchAgentMaterialType,
  summarizeAgentMaterial,
  summarizeAgentMaterials,
} from "./materials";
export type { AgentMaterialMatchResult, AgentMaterialSummary } from "./materials";

export { applyAgentProposalToDocument } from "./apply";
export type { AgentProposalApplySummary, ApplyAgentProposalResult } from "./apply";

export { createEmptyAgentDomainDiff, buildAgentDomainDiff } from "./diff";
export type { AgentDomainDiff, AgentDomainDiffItem } from "./diff";

export {
  defaultAgentDeviceInfoValidationPolicy,
  validateAgentDeviceInfo,
} from "./deviceInfoValidation";
export type {
  AgentDeviceInfoValidationPolicy,
  AgentDeviceInfoValue,
  ValidateAgentDeviceInfoResult,
} from "./deviceInfoValidation";

export {
  checkAgentProposalStale,
  createAgentProposalTargetSnapshot,
  createAgentTargetFingerprint,
  hashAgentFingerprintSource,
  stableAgentJsonStringify,
} from "./fingerprint";
export type {
  AgentProposalStaleDetails,
  AgentProposalTargetSnapshot,
  AgentTargetFingerprint,
  CheckAgentProposalStaleResult,
} from "./fingerprint";

export {
  agentCreatedNodeRefPrefix,
  compileAgentProposal,
  summarizeAgentProposalStep,
} from "./proposal";
export type {
  AgentNodeRef,
  AgentPipeEndpointNodeRefs,
  AgentProposal,
  AgentProposalStep,
  CompileAgentProposalOptions,
} from "./proposal";

export {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  checkAgentRuntimeCompatibility,
  collectUnsafeAgentRuntimePayloadIssues,
} from "./protocol";
export type {
  AgentPromptMetadata,
  AgentRuntimeError,
  AgentRuntimeProtocolVersion,
  AgentRuntimeProposeRequest,
  AgentRuntimeProposeResponse,
  CanvasIntentIrVersion,
  CheckAgentRuntimeCompatibilityResult,
} from "./protocol";

export {
  createAgentRedactor,
  defaultAgentContextRedactionPolicy,
  resolveAgentContextRedactionPolicy,
} from "./redaction";
export type {
  AgentContextRedactionPolicy,
  AgentRedactionAction,
  AgentRedactionField,
  AgentRedactionMetadata,
  AgentRedactionMetadataEntry,
  AgentRedactor,
} from "./redaction";

export type { AgentRuntimeClient } from "./runtime";

export {
  classifyAgentCanvasScope,
  getAgentNodeWorldBounds,
  getAgentPipeWorldBounds,
  getAgentPipeWorldPoints,
  isAgentPipeNode,
} from "./scope";
export type {
  AgentCanvasTarget,
  AgentPipeScopeSummary,
  AgentScopeClassification,
  AgentScopeSkippedSummary,
  AgentTargetSummary,
  AgentWorldBounds,
} from "./scope";

export {
  collectUnsafeAgentPayloadIssues,
  sanitizeAgentSafeSummary,
  sanitizeAgentTimelineEvent,
} from "./timeline";
export type {
  AgentTimelineEvent,
  AgentTimelinePhase,
  AgentTimelineStatus,
  AgentTimelineToolSummary,
} from "./timeline";

export { validateCanvasIntentCandidate } from "./types";
export type {
  AgentIssueSeverity,
  AgentPipeEndpointNodeIds,
  AgentUnresolvedItem,
  AgentValidationIssue,
  AgentValidationIssueCode,
  AgentWorldPoint,
  AgentWorldRect,
  CanvasIntent,
  ValidateCanvasIntentCandidateResult,
} from "./types";
