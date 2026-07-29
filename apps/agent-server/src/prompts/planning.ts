import type { PlanningInput } from "../providers/types.js";

export function planningMessages(input: PlanningInput) {
  const purpose = input.repairAttempt > 0 ? "Repair" : "Create";
  return [
    {
      role: "system" as const,
      content:
        `${purpose} one declarative CanvasChangePlan schema version 1. JSON only. ` +
        "Use only supported operation kinds and exact nodeId/planRef references. " +
        "Do not output command IDs, final node IDs, coordinates, path points, patches, risk labels, reasoning, or provider metadata. " +
        "The plan planningSessionId, baseDocumentRevision, and baseMaterialCatalogRevision must match the supplied context.",
    },
    {
      role: "user" as const,
      content: JSON.stringify({
        planningSessionId: input.planningSessionId,
        conversation: input.conversation,
        normalizedIntent: input.normalizedIntent,
        projection: input.projection,
        capabilities: input.capabilities,
        previousPlan: input.previousPlan,
        compilerFeedback: input.compilerFeedback,
        repairAttempt: input.repairAttempt,
      }),
    },
  ];
}
