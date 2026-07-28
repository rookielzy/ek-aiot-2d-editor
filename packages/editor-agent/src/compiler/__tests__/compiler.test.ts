import {
  createHeadlessEditor,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { describe, expect, it } from "vitest";

import {
  canonicalJsonString,
  compileCanvasChangePlan,
  createDefaultAgentCapabilityPolicy,
  executeCompiledPlan,
  type SafeDataPointCatalog,
} from "../../index";

function emptyDocument(): EditorDocument {
  return {
    schemaVersion: 2,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 600, height: 300 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 20, color: "#dddddd", opacity: 0.4, strokeWidth: 1 },
    },
    nodes: [],
  };
}

const pump: MaterialItem = {
  type: "pump",
  name: "Pump",
  category: "hvac",
  thumbnail: "",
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
  defaultVisual: { width: 40, height: 40, renderType: "svg" },
};

const safeDataPoints: SafeDataPointCatalog = { revision: "points-1", entries: [] };

function plan(): unknown {
  return {
    schemaVersion: 1,
    planId: "plan-1",
    planningSessionId: "session-1",
    baseDocumentRevision: 0,
    baseMaterialCatalogRevision: "materials-1",
    intentSummary: "Create and connect two pumps",
    operations: [
      {
        operationId: "connect",
        kind: "connect_ports",
        dependsOn: ["create"],
        connections: [
          {
            source: { node: { planRef: "pump-a" }, portId: "outlet" },
            target: { node: { planRef: "pump-b" }, portId: "inlet" },
            spacing: "normal",
          },
        ],
      },
      {
        operationId: "create",
        kind: "create_devices",
        devices: [
          { planRef: "pump-a", materialType: "pump" },
          { planRef: "pump-b", materialType: "pump" },
        ],
        placement: { direction: "row", spacing: "normal", region: "center" },
      },
    ],
    unresolvedBindings: [],
  };
}

describe("plan compiler and sealed execution", () => {
  it("canonicalizes object keys independently of the host locale", () => {
    expect(canonicalJsonString({ ä: 1, z: 2, a: 3 })).toBe('{"a":3,"z":2,"ä":1}');
  });

  it("dry-runs deterministically without touching live state, then executes one task history item", async () => {
    const editor = createHeadlessEditor({ initialDocument: emptyDocument() });
    const before = editor.getSnapshot();
    const policy = createDefaultAgentCapabilityPolicy("policy-1");
    const input = {
      plan: plan(),
      editor,
      materialCatalog: { revision: "materials-1", materials: [pump] },
      safeDataPointCatalog: safeDataPoints,
      policy,
    };

    const first = await compileCanvasChangePlan(input);
    const second = await compileCanvasChangePlan(input);

    expect(first.status).toBe("compiled");
    expect(second.status).toBe("compiled");
    if (first.status !== "compiled" || second.status !== "compiled") return;
    expect(first.compiledPlan.resultDocumentHash).toBe(second.compiledPlan.resultDocumentHash);
    expect(first.compiledPlan.commands).toEqual(second.compiledPlan.commands);
    expect(first.compiledPlan.commands.map((command) => command.commandType)).toEqual([
      "node.add-from-material",
      "node.add-from-material",
      "node.geometry.layout",
      "pipe.connect",
    ]);
    expect(first.compiledPlan.impactSummary).toMatchObject({
      createdNodeIds: expect.arrayContaining([expect.any(String), expect.any(String)]),
      createdConnectionIds: [expect.any(String)],
      requiresEnhancedConfirmation: false,
    });
    expect(Object.isFrozen(first.compiledPlan)).toBe(true);
    expect(editor.getSnapshot()).toBe(before);

    const executed = await executeCompiledPlan({
      compiledPlan: first.compiledPlan,
      editor,
      materialCatalogRevision: "materials-1",
      safeDataPointCatalogRevision: "points-1",
      policyRevision: "policy-1",
    });

    expect(executed).toMatchObject({ status: "executed", commandCount: 4 });
    expect(editor.exportDocument().nodes).toHaveLength(3);
    expect(
      editor.exportDocument().nodes.find((node) => node.connectionData)?.connectionData,
    ).toEqual({
      source: { nodeId: expect.any(String), portId: "outlet" },
      target: { nodeId: expect.any(String), portId: "inlet" },
    });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(emptyDocument());
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().nodes).toHaveLength(3);
  });

  it("rolls back live changes and releases the task when commit fails", async () => {
    const editor = createHeadlessEditor({
      initialDocument: emptyDocument(),
      now: () => {
        throw new Error("clock unavailable");
      },
    });
    const compilation = await compileCanvasChangePlan({
      plan: plan(),
      editor,
      materialCatalog: { revision: "materials-1", materials: [pump] },
      safeDataPointCatalog: safeDataPoints,
      policy: createDefaultAgentCapabilityPolicy("policy-1"),
    });
    expect(compilation.status).toBe("compiled");
    if (compilation.status !== "compiled") return;

    expect(
      await executeCompiledPlan({
        compiledPlan: compilation.compiledPlan,
        editor,
        materialCatalogRevision: "materials-1",
        safeDataPointCatalogRevision: "points-1",
        policyRevision: "policy-1",
      }),
    ).toMatchObject({ status: "failed", feedback: { issues: [{ code: "COMMAND_FAILED" }] } });
    expect(editor.exportDocument()).toEqual(emptyDocument());
    expect(editor.getSnapshot()).toMatchObject({
      documentRevision: 0,
      capabilities: { canUndo: false },
    });

    const nextTask = editor.beginTask({ taskId: "after-failed-agent-execution" });
    expect(nextTask.status).toBe("started");
    if (nextTask.status === "started") {
      expect(editor.rollbackTask(nextTask.task, "cancelled")).toMatchObject({
        status: "rolled-back",
      });
    }
  });
});
