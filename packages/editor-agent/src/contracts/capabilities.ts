import {
  CANVAS_PLAN_OPERATION_KINDS,
  CANVAS_PLAN_SCHEMA_VERSION,
  type CanvasPlanOperationKind,
  type PlanningCapabilities,
  type PlanningCapabilityNegotiationResult,
  type ServerPlanningCapabilities,
} from "./types";

export function negotiatePlanningCapabilities(
  browser: PlanningCapabilities,
  server: ServerPlanningCapabilities,
): PlanningCapabilityNegotiationResult {
  if (
    !browser.supportedPlanSchemaVersions.includes(CANVAS_PLAN_SCHEMA_VERSION) ||
    !server.supportedPlanSchemaVersions.includes(CANVAS_PLAN_SCHEMA_VERSION)
  ) {
    return { status: "incompatible", code: "PLAN_SCHEMA_INCOMPATIBLE" };
  }
  const serverOperations = new Set(server.supportedOperations);
  const browserOperations = new Set(browser.supportedOperations);
  const operations = CANVAS_PLAN_OPERATION_KINDS.filter(
    (kind) => serverOperations.has(kind) && browserOperations.has(kind),
  ) as CanvasPlanOperationKind[];
  if (operations.length === 0) {
    return { status: "incompatible", code: "PLAN_SCHEMA_INCOMPATIBLE" };
  }
  return { status: "compatible", planSchemaVersion: CANVAS_PLAN_SCHEMA_VERSION, operations };
}
