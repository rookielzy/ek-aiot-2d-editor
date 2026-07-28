import type { CompiledPlan, SealedPlanExecution } from "./types";

const SEALED_EXECUTIONS = new WeakMap<CompiledPlan, SealedPlanExecution>();

export function freezeTree<T>(value: T): T {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freezeTree(child);
  return Object.freeze(value);
}

export function sealCompiledPlan(plan: CompiledPlan, execution: SealedPlanExecution): CompiledPlan {
  const frozenPlan = freezeTree(plan);
  SEALED_EXECUTIONS.set(
    frozenPlan,
    Object.freeze({ plan: execution.plan, commands: Object.freeze([...execution.commands]) }),
  );
  return frozenPlan;
}

export function resolveSealedPlanExecution(plan: CompiledPlan): SealedPlanExecution | undefined {
  return SEALED_EXECUTIONS.get(plan);
}

export function compiledPlanIntegrityPayload(plan: Omit<CompiledPlan, "integrityHash">): unknown {
  return Object.fromEntries(Object.entries(plan).filter(([key]) => key !== "compiledPlanId"));
}
