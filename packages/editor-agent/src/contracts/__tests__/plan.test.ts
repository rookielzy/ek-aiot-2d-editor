import { describe, expect, it } from "vitest";

import {
  CANVAS_PLAN_OPERATION_KINDS,
  negotiatePlanningCapabilities,
  parseCanvasChangePlan,
} from "../../index";

function validPlan(): unknown {
  return {
    schemaVersion: 1,
    planId: "plan-1",
    planningSessionId: "session-1",
    baseDocumentRevision: 4,
    baseMaterialCatalogRevision: "materials-1",
    intentSummary: "Add two pumps and connect them",
    operations: [
      {
        operationId: "create-pumps",
        kind: "create_devices",
        devices: [
          { planRef: "pump-a", materialType: "pump" },
          { planRef: "pump-b", materialType: "pump" },
        ],
        placement: { direction: "row", spacing: "normal", region: "center" },
      },
      {
        operationId: "connect-pumps",
        kind: "connect_ports",
        dependsOn: ["create-pumps"],
        connections: [
          {
            source: { node: { planRef: "pump-a" }, portId: "outlet" },
            target: { node: { planRef: "pump-b" }, portId: "inlet" },
            spacing: "normal",
          },
        ],
      },
    ],
    unresolvedBindings: [],
  };
}

describe("CanvasChangePlan v1 contract", () => {
  it("strictly parses the closed operation protocol", () => {
    const result = parseCanvasChangePlan(validPlan());

    expect(result.status).toBe("valid");
    if (result.status !== "valid") return;
    expect(result.plan.operations.map((operation) => operation.kind)).toEqual([
      "create_devices",
      "connect_ports",
    ]);
    expect(CANVAS_PLAN_OPERATION_KINDS).toEqual([
      "create_devices",
      "update_devices",
      "delete_devices",
      "layout_devices",
      "connect_ports",
      "disconnect_ports",
      "upsert_bindings",
      "delete_bindings",
    ]);
  });

  it("round-trips a defaulted create placement through the canonical plan", () => {
    const input = validPlan() as { operations: Array<Record<string, unknown>> };
    delete input.operations[0]?.placement;

    const first = parseCanvasChangePlan(input);

    expect(first.status).toBe("valid");
    if (first.status !== "valid") return;
    expect(first.plan.operations[0]).toMatchObject({
      kind: "create_devices",
      placement: null,
    });

    expect(parseCanvasChangePlan(first.plan)).toEqual(first);
  });

  it("rejects unknown fields, unsupported versions, and name selectors", () => {
    const unknownField = validPlan() as Record<string, unknown>;
    unknownField.risk = "safe";
    expect(parseCanvasChangePlan(unknownField)).toMatchObject({
      status: "invalid",
      issues: [{ code: "UNKNOWN_FIELD", path: "$.risk" }],
    });

    const unsupported = { ...(validPlan() as Record<string, unknown>), schemaVersion: 2 };
    expect(parseCanvasChangePlan(unsupported)).toMatchObject({
      status: "invalid",
      issues: [{ code: "PLAN_SCHEMA_INCOMPATIBLE", path: "$.schemaVersion" }],
    });

    const selectedByName = validPlan() as {
      operations: Array<Record<string, unknown>>;
    };
    selectedByName.operations[1] = {
      operationId: "delete-by-name",
      kind: "delete_devices",
      targets: [{ name: "Pump" }],
    };
    expect(parseCanvasChangePlan(selectedByName)).toMatchObject({
      status: "invalid",
      issues: [{ code: "SELECTOR_NOT_ALLOWED" }],
    });
  });

  it("negotiates only an exact shared schema and closed operation subset", () => {
    expect(
      negotiatePlanningCapabilities(
        {
          supportedPlanSchemaVersions: [1],
          supportedOperations: [...CANVAS_PLAN_OPERATION_KINDS],
          documentSchemaVersion: 2,
          editorVersion: "0.1.0",
          materialCatalogRevision: "materials-1",
          promptLocale: "zh-CN",
        },
        { supportedPlanSchemaVersions: [1], supportedOperations: ["create_devices"] },
      ),
    ).toEqual({ status: "compatible", planSchemaVersion: 1, operations: ["create_devices"] });

    expect(
      negotiatePlanningCapabilities(
        {
          supportedPlanSchemaVersions: [1],
          supportedOperations: [...CANVAS_PLAN_OPERATION_KINDS],
          documentSchemaVersion: 2,
          editorVersion: "0.1.0",
          materialCatalogRevision: "materials-1",
          promptLocale: "zh-CN",
        },
        { supportedPlanSchemaVersions: [2], supportedOperations: ["create_devices"] },
      ),
    ).toEqual({ status: "incompatible", code: "PLAN_SCHEMA_INCOMPATIBLE" });
  });
});
