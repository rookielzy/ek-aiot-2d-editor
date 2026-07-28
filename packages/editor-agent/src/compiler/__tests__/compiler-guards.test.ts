import {
  createHeadlessEditor,
  createSetNodeNameCommand,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { describe, expect, it } from "vitest";

import {
  compileCanvasChangePlan,
  createDefaultAgentCapabilityPolicy,
  executeCompiledPlan,
  type SafeDataPointCatalog,
} from "../../index";

function visual(x: number) {
  return {
    x,
    y: 60,
    width: 40,
    height: 40,
    rotation: 0,
    zIndex: 0,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
    visible: true,
    fill: "",
    stroke: "",
    strokeWidth: 1,
  };
}

function device(id: string, x: number): NodeInstance {
  return {
    id,
    type: "pump",
    name: id,
    ports: [
      {
        id: "inlet",
        direction: "input",
        medium: "water",
        role: "inlet",
        anchor: { x: 0, y: 0.5 },
      },
      {
        id: "outlet",
        direction: "output",
        medium: "water",
        role: "outlet",
        anchor: { x: 1, y: 0.5 },
      },
    ],
    visual: visual(x),
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function connectedDocument(): EditorDocument {
  const pipe = device("pipe-source-target", 60);
  pipe.type = "pipe_path";
  pipe.connectionData = {
    source: { nodeId: "source", portId: "outlet" },
    target: { nodeId: "target", portId: "inlet" },
  };
  pipe.geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 4 },
      { x: 160, y: 4 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
  };
  pipe.visual = { ...visual(60), width: 160, height: 8 };
  return {
    schemaVersion: 2,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 400, height: 200 },
      backgroundColor: "#ffffff",
      grid: { enabled: false, size: 20, color: "#ddd", opacity: 0.4, strokeWidth: 1 },
    },
    nodes: [device("source", 20), device("target", 260), pipe],
  };
}

const pumpMaterial: MaterialItem = {
  type: "pump",
  name: "Pump",
  category: "hvac",
  thumbnail: "",
  ports: device("fixture", 0).ports,
  defaultVisual: { width: 40, height: 40, renderType: "svg" },
};

const emptyPoints: SafeDataPointCatalog = { revision: "points-1", entries: [] };

function basePlan(operations: unknown[], unresolvedBindings: unknown[] = []) {
  return {
    schemaVersion: 1,
    planId: "guard-plan",
    planningSessionId: "session-1",
    baseDocumentRevision: 0,
    baseMaterialCatalogRevision: "materials-1",
    intentSummary: "Guard scenario",
    operations,
    unresolvedBindings,
  };
}

function compileInput(document: EditorDocument, plan: unknown) {
  return {
    plan,
    editor: createHeadlessEditor({ initialDocument: document }),
    materialCatalog: { revision: "materials-1", materials: [pumpMaterial] },
    safeDataPointCatalog: emptyPoints,
    policy: createDefaultAgentCapabilityPolicy("policy-1"),
  };
}

describe("compiler guards and impact authority", () => {
  it("classifies device deletion and semantic pipe cascade as destructive", async () => {
    const input = compileInput(
      connectedDocument(),
      basePlan([
        { operationId: "delete-source", kind: "delete_devices", targets: [{ nodeId: "source" }] },
      ]),
    );
    const liveDocumentBeforeCompilation = input.editor.exportDocument();

    const result = await compileCanvasChangePlan(input);

    expect(result.status).toBe("compiled");
    if (result.status !== "compiled") return;
    expect(result.compiledPlan.impactSummary).toMatchObject({
      deletedNodeIds: ["source"],
      deletedConnectionIds: ["pipe-source-target"],
      cascadedPipeIds: ["pipe-source-target"],
      requiresEnhancedConfirmation: true,
    });

    const restrictive = {
      ...input,
      policy: {
        ...input.policy,
        limits: { ...input.policy.limits, deletedDevices: 0 },
      },
    };
    expect(await compileCanvasChangePlan(restrictive)).toMatchObject({
      status: "failed",
      feedback: { issues: [{ code: "POLICY_LIMIT_EXCEEDED" }] },
    });
    expect(input.editor.exportDocument()).toEqual(liveDocumentBeforeCompilation);
  });

  it("returns clarification for selectors and rejects cyclic operation dependencies", async () => {
    const selectedByName = basePlan([
      { operationId: "delete", kind: "delete_devices", targets: [{ name: "source" }] },
    ]);
    expect(
      await compileCanvasChangePlan(compileInput(connectedDocument(), selectedByName)),
    ).toMatchObject({
      status: "failed",
      feedback: { requiresClarification: true, issues: [{ code: "SELECTOR_NOT_ALLOWED" }] },
    });

    const cycle = basePlan([
      {
        operationId: "a",
        kind: "update_devices",
        dependsOn: ["b"],
        updates: [{ target: { nodeId: "source" }, name: "A" }],
      },
      {
        operationId: "b",
        kind: "update_devices",
        dependsOn: ["a"],
        updates: [{ target: { nodeId: "target" }, name: "B" }],
      },
    ]);
    expect(await compileCanvasChangePlan(compileInput(connectedDocument(), cycle))).toMatchObject({
      status: "failed",
      feedback: { issues: [{ code: "DEPENDENCY_CYCLE" }] },
    });
  });

  it("invalidates sealed execution when any bound revision changes or the plan is copied", async () => {
    const input = compileInput(
      connectedDocument(),
      basePlan([
        {
          operationId: "rename",
          kind: "update_devices",
          updates: [{ target: { nodeId: "source" }, name: "Primary source" }],
        },
      ]),
    );
    const compiled = await compileCanvasChangePlan(input);
    expect(compiled.status).toBe("compiled");
    if (compiled.status !== "compiled") return;

    expect(
      await executeCompiledPlan({
        compiledPlan: compiled.compiledPlan,
        editor: input.editor,
        materialCatalogRevision: "materials-2",
        safeDataPointCatalogRevision: "points-1",
        policyRevision: "policy-1",
      }),
    ).toMatchObject({
      status: "failed",
      feedback: { issues: [{ code: "STALE_MATERIAL_CATALOG" }] },
    });

    const copied = structuredClone(compiled.compiledPlan);
    expect(
      await executeCompiledPlan({
        compiledPlan: copied,
        editor: input.editor,
        materialCatalogRevision: "materials-1",
        safeDataPointCatalogRevision: "points-1",
        policyRevision: "policy-1",
      }),
    ).toMatchObject({
      status: "failed",
      feedback: { issues: [{ code: "COMPILED_PLAN_INVALID" }] },
    });

    input.editor.execute(createSetNodeNameCommand("source", "Changed outside Agent"));
    expect(
      await executeCompiledPlan({
        compiledPlan: compiled.compiledPlan,
        editor: input.editor,
        materialCatalogRevision: "materials-1",
        safeDataPointCatalogRevision: "points-1",
        policyRevision: "policy-1",
      }),
    ).toMatchObject({ status: "failed", feedback: { issues: [{ code: "STALE_DOCUMENT" }] } });
  });
});
