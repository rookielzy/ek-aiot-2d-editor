import {
  createHeadlessEditor,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { describe, expect, it } from "vitest";

import {
  compileCanvasChangePlan,
  createDefaultAgentCapabilityPolicy,
  executeCompiledPlan,
  type SafeDataPointCatalog,
} from "../../index";

const material: MaterialItem = {
  type: "sensor",
  name: "Sensor",
  category: "sensor",
  thumbnail: "",
  defaultVisual: { width: 40, height: 40, renderType: "rect" },
};

function emptyDocument(): EditorDocument {
  return {
    schemaVersion: 2,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 300, height: 200 },
      backgroundColor: "#fff",
      grid: { enabled: false, size: 20, color: "#ddd", opacity: 0.4, strokeWidth: 1 },
    },
    nodes: [],
  };
}

const catalog: SafeDataPointCatalog = {
  revision: "points-1",
  entries: [
    {
      id: "safe-temperature",
      propertyId: "temperature",
      displayName: "Temperature",
      dataType: "number",
      deviceSemantic: "sensor",
    },
  ],
};

describe("binding plan compilation", () => {
  it("resolves safe data points and preserves explicit pending bindings", async () => {
    const editor = createHeadlessEditor({ initialDocument: emptyDocument() });
    const plan = {
      schemaVersion: 1,
      planId: "binding-plan",
      planningSessionId: "session-1",
      baseDocumentRevision: 0,
      baseMaterialCatalogRevision: "materials-1",
      intentSummary: "Create sensor bindings",
      operations: [
        {
          operationId: "create",
          kind: "create_devices",
          devices: [{ planRef: "sensor", materialType: "sensor" }],
        },
        {
          operationId: "bind",
          kind: "upsert_bindings",
          dependsOn: ["create"],
          bindings: [
            {
              target: { planRef: "sensor" },
              binding: { bindingRef: "temperature-label" },
              dataPointId: "safe-temperature",
            },
          ],
        },
      ],
      unresolvedBindings: [
        {
          pendingBindingRef: "humidity-missing",
          target: { planRef: "sensor" },
          propertyName: "Humidity",
          propertyIdHint: "humidity",
          reason: "no-match",
        },
      ],
    };
    const compiled = await compileCanvasChangePlan({
      plan,
      editor,
      materialCatalog: { revision: "materials-1", materials: [material] },
      safeDataPointCatalog: catalog,
      policy: createDefaultAgentCapabilityPolicy("policy-1"),
    });

    expect(compiled.status).toBe("compiled");
    if (compiled.status !== "compiled") return;
    expect(compiled.compiledPlan.impactSummary).toMatchObject({
      upsertedBindings: [{ nodeId: expect.any(String), bindingId: expect.any(String) }],
      pendingBindingIds: [expect.any(String)],
      defaultsApplied: expect.arrayContaining([
        expect.stringContaining("binding-display-defaults"),
      ]),
    });
    expect(
      await executeCompiledPlan({
        compiledPlan: compiled.compiledPlan,
        editor,
        materialCatalogRevision: "materials-1",
        safeDataPointCatalogRevision: "points-1",
        policyRevision: "policy-1",
      }),
    ).toMatchObject({ status: "executed" });
    const businessData = editor.exportDocument().nodes[0]?.businessData;
    expect(businessData?.dataBindings).toMatchObject([
      { status: "resolved", propertyId: "temperature", propertyName: "Temperature" },
    ]);
    expect(businessData?.pendingBindings).toMatchObject([
      { status: "pending", propertyName: "Humidity", propertyIdHint: "humidity" },
    ]);
  });
});
