import type {
  DocumentCommand,
  EditorDocument,
  HeadlessEditor,
  MaterialItem,
} from "@ek-aiot/2d-editor-core";

import type { CanvasChangePlanV1, CanvasPlanOperationKind } from "../contracts/types";
import type { SafeDataPointCatalog } from "../context/types";

export const EDITOR_AGENT_ALGORITHM_REVISION =
  "editor-agent-compiler-v1+layered-grid-v1+orthogonal-visibility-v1" as const;

export type MaterialCatalog = {
  readonly revision: string;
  readonly materials: readonly MaterialItem[];
};

export type AgentCapabilityLimits = {
  readonly operations: number;
  readonly createdDevices: number;
  readonly updatedDevices: number;
  readonly deletedDevices: number;
  readonly connectionChanges: number;
  readonly bindingChanges: number;
  readonly cascadeDeletes: number;
};

export type AgentCapabilityPolicy = {
  readonly revision: string;
  readonly allowedOperations: readonly CanvasPlanOperationKind[];
  readonly limits: AgentCapabilityLimits;
};

export type AgentEditorGateway = Pick<
  HeadlessEditor,
  "getSnapshot" | "exportDocument" | "beginTask" | "executeInTask" | "commitTask" | "rollbackTask"
>;

export type PlanCompilerIssueCode =
  | "PLAN_INVALID"
  | "PLAN_SCHEMA_INCOMPATIBLE"
  | "SELECTOR_NOT_ALLOWED"
  | "STALE_DOCUMENT"
  | "STALE_MATERIAL_CATALOG"
  | "STALE_SAFE_DATA_POINT_CATALOG"
  | "STALE_POLICY"
  | "OPERATION_NOT_ALLOWED"
  | "POLICY_LIMIT_EXCEEDED"
  | "OPERATION_REFERENCE_NOT_FOUND"
  | "PLAN_REFERENCE_NOT_FOUND"
  | "DEPENDENCY_CYCLE"
  | "NODE_NOT_FOUND"
  | "MATERIAL_NOT_FOUND"
  | "DATA_POINT_NOT_FOUND"
  | "BINDING_NOT_FOUND"
  | "COMMAND_FAILED"
  | "COMPILED_PLAN_INVALID"
  | "RESULT_HASH_MISMATCH"
  | "ROLLBACK_FAILED"
  | "CANCELLED";

export type PlanCompilerIssue = {
  readonly code: PlanCompilerIssueCode;
  readonly path: string;
  readonly message: string;
  readonly operationId?: string;
};

export type PlanCompilerFeedback = {
  readonly issues: readonly PlanCompilerIssue[];
  readonly requiresClarification: boolean;
};

export type CompiledCommandDescriptor = {
  readonly index: number;
  readonly operationId: string;
  readonly commandType: string;
  readonly targetNodeIds: readonly string[];
};

export type PlanImpactSummary = {
  readonly createdNodeIds: readonly string[];
  readonly modifiedNodeIds: readonly string[];
  readonly deletedNodeIds: readonly string[];
  readonly createdConnectionIds: readonly string[];
  readonly deletedConnectionIds: readonly string[];
  readonly upsertedBindings: readonly {
    readonly nodeId: string;
    readonly bindingId: string;
  }[];
  readonly deletedBindings: readonly {
    readonly nodeId: string;
    readonly bindingId: string;
  }[];
  readonly cascadedPipeIds: readonly string[];
  readonly pendingBindingIds: readonly string[];
  readonly defaultsApplied: readonly string[];
  readonly warnings: readonly string[];
  readonly requiresEnhancedConfirmation: boolean;
};

export type CompiledPlan = {
  readonly compiledPlanId: string;
  readonly planId: string;
  readonly baseDocumentRevision: number;
  readonly baseDocumentHash: string;
  readonly baseMaterialCatalogRevision: string;
  readonly safeDataPointCatalogRevision: string;
  readonly policyRevision: string;
  readonly algorithmRevision: typeof EDITOR_AGENT_ALGORITHM_REVISION;
  readonly planHash: string;
  readonly commands: readonly CompiledCommandDescriptor[];
  readonly impactSummary: PlanImpactSummary;
  readonly resultDocumentHash: string;
  readonly integrityHash: string;
};

export type CompileCanvasChangePlanInput = {
  readonly plan: unknown;
  readonly editor: AgentEditorGateway;
  readonly materialCatalog: MaterialCatalog;
  readonly safeDataPointCatalog: SafeDataPointCatalog;
  readonly policy: AgentCapabilityPolicy;
};

export type CompileCanvasChangePlanResult =
  | { readonly status: "compiled"; readonly compiledPlan: CompiledPlan }
  | { readonly status: "failed"; readonly feedback: PlanCompilerFeedback };

export type CompiledPlanExecutionContext = {
  readonly compiledPlan: CompiledPlan;
  readonly editor: AgentEditorGateway;
  readonly materialCatalogRevision: string;
  readonly safeDataPointCatalogRevision: string;
  readonly policyRevision: string;
  readonly signal?: AbortSignal;
};

export type ExecuteCompiledPlanResult =
  | {
      readonly status: "executed";
      readonly commandCount: number;
      readonly documentRevision: number;
      readonly impactSummary: PlanImpactSummary;
    }
  | { readonly status: "cancelled"; readonly code: "CANCELLED" }
  | { readonly status: "failed"; readonly feedback: PlanCompilerFeedback };

export type ValidateCompiledPlanContext = {
  readonly compiledPlan: CompiledPlan;
  readonly documentRevision: number;
  readonly document: EditorDocument;
  readonly materialCatalogRevision: string;
  readonly safeDataPointCatalogRevision: string;
  readonly policyRevision: string;
};

export type SealedPlanExecution = {
  readonly plan: CanvasChangePlanV1;
  readonly commands: readonly DocumentCommand[];
};
