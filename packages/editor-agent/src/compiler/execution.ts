import { hashCanonicalValue } from "./hash";
import { compiledPlanIntegrityPayload, resolveSealedPlanExecution } from "./seal";
import {
  EDITOR_AGENT_ALGORITHM_REVISION,
  type CompiledPlan,
  type CompiledPlanExecutionContext,
  type ExecuteCompiledPlanResult,
  type PlanCompilerFeedback,
  type PlanCompilerIssue,
  type ValidateCompiledPlanContext,
} from "./types";

function failed(issue: PlanCompilerIssue): ExecuteCompiledPlanResult {
  const feedback: PlanCompilerFeedback = { issues: [issue], requiresClarification: false };
  return { status: "failed", feedback };
}

function issue(code: PlanCompilerIssue["code"], message: string): PlanCompilerIssue {
  return { code, path: "$", message };
}

function rollback(
  input: CompiledPlanExecutionContext,
  task: Parameters<CompiledPlanExecutionContext["editor"]["rollbackTask"]>[0],
  reason: Parameters<CompiledPlanExecutionContext["editor"]["rollbackTask"]>[1],
): ExecuteCompiledPlanResult | null {
  const result = input.editor.rollbackTask(task, reason);
  return result.status === "rolled-back"
    ? null
    : failed(issue("ROLLBACK_FAILED", "Editor recovery could not be confirmed"));
}

async function integrityIsValid(plan: CompiledPlan): Promise<boolean> {
  const { integrityHash, ...withoutIntegrity } = plan;
  return (
    (await hashCanonicalValue(compiledPlanIntegrityPayload(withoutIntegrity))) === integrityHash
  );
}

export async function validateCompiledPlanContext(
  input: ValidateCompiledPlanContext,
): Promise<PlanCompilerFeedback | null> {
  const checks: Array<[boolean, PlanCompilerIssue]> = [
    [
      input.compiledPlan.baseDocumentRevision !== input.documentRevision,
      issue("STALE_DOCUMENT", "Document revision changed after compilation"),
    ],
    [
      input.compiledPlan.baseMaterialCatalogRevision !== input.materialCatalogRevision,
      issue("STALE_MATERIAL_CATALOG", "Material catalog revision changed after compilation"),
    ],
    [
      input.compiledPlan.safeDataPointCatalogRevision !== input.safeDataPointCatalogRevision,
      issue(
        "STALE_SAFE_DATA_POINT_CATALOG",
        "Safe data point catalog revision changed after compilation",
      ),
    ],
    [
      input.compiledPlan.policyRevision !== input.policyRevision,
      issue("STALE_POLICY", "Capability policy revision changed after compilation"),
    ],
    [
      input.compiledPlan.algorithmRevision !== EDITOR_AGENT_ALGORITHM_REVISION,
      issue("COMPILED_PLAN_INVALID", "Compiler algorithm revision is unsupported"),
    ],
    [
      (await hashCanonicalValue(input.document)) !== input.compiledPlan.baseDocumentHash,
      issue("STALE_DOCUMENT", "Document content changed after compilation"),
    ],
    [
      !(await integrityIsValid(input.compiledPlan)),
      issue("COMPILED_PLAN_INVALID", "Compiled plan integrity check failed"),
    ],
  ];
  const failure = checks.find(([matches]) => matches)?.[1];
  return failure ? { issues: [failure], requiresClarification: false } : null;
}

export async function executeCompiledPlan(
  input: CompiledPlanExecutionContext,
): Promise<ExecuteCompiledPlanResult> {
  const sealed = resolveSealedPlanExecution(input.compiledPlan);
  if (!sealed)
    return failed(issue("COMPILED_PLAN_INVALID", "Compiled plan is not sealed in this runtime"));
  const snapshot = input.editor.getSnapshot();
  const validation = await validateCompiledPlanContext({
    compiledPlan: input.compiledPlan,
    documentRevision: snapshot.documentRevision,
    document: input.editor.exportDocument(),
    materialCatalogRevision: input.materialCatalogRevision,
    safeDataPointCatalogRevision: input.safeDataPointCatalogRevision,
    policyRevision: input.policyRevision,
  });
  if (validation) return { status: "failed", feedback: validation };
  if (input.signal?.aborted) return { status: "cancelled", code: "CANCELLED" };
  const task = input.editor.beginTask({ taskId: input.compiledPlan.compiledPlanId });
  if (task.status === "failed") return failed(issue("COMMAND_FAILED", task.message));
  for (const command of sealed.commands) {
    if (input.signal?.aborted) {
      const rollbackFailure = rollback(input, task.task, "cancelled");
      if (rollbackFailure) return rollbackFailure;
      return { status: "cancelled", code: "CANCELLED" };
    }
    const result = input.editor.executeInTask(task.task, command);
    if (result.status === "failed") {
      if (result.reason === "rollback-error" || result.reason === "reentrant") {
        return failed(issue("ROLLBACK_FAILED", "Editor recovery could not be confirmed"));
      }
      return failed(issue("COMMAND_FAILED", result.message));
    }
  }
  const resultHash = await hashCanonicalValue(input.editor.exportDocument());
  if (resultHash !== input.compiledPlan.resultDocumentHash) {
    const rollbackFailure = rollback(input, task.task, "execution-error");
    if (rollbackFailure) return rollbackFailure;
    return failed(issue("RESULT_HASH_MISMATCH", "Live execution diverged from dry-run result"));
  }
  const commit = input.editor.commitTask(task.task);
  if (commit.status === "failed") {
    const rollbackFailure = rollback(input, task.task, "execution-error");
    if (rollbackFailure) return rollbackFailure;
    return failed(issue("COMMAND_FAILED", commit.message));
  }
  return {
    status: "executed",
    commandCount: commit.commandCount,
    documentRevision: input.editor.getSnapshot().documentRevision,
    impactSummary: input.compiledPlan.impactSummary,
  };
}
