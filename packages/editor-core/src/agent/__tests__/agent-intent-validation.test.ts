import { describe, expect, it } from "vitest";

import { canvasIntentIrVersion } from "../protocol";
import { validateCanvasIntentCandidate } from "../types";

describe("agent canvas intent validation", () => {
  it("accepts every v1 intent kind with a minimal valid candidate", () => {
    const candidates = [
      {
        kind: "create_material_node",
        materialType: "pump",
        position: { x: 10, y: 20 },
      },
      {
        kind: "move_node",
        nodeId: "node-1",
        position: { x: 30, y: 40 },
      },
      {
        kind: "create_pipe",
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
      },
      {
        kind: "reconnect_pipe",
        pipeId: "pipe-1",
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        endpointNodeIds: { from: "node-1", to: "node-2" },
      },
      { kind: "set_node_text", nodeId: "text-1", text: "Hello" },
      { kind: "set_node_name", nodeId: "node-1", name: "New name" },
      {
        kind: "set_device_info",
        nodeId: "node-1",
        deviceId: "D-001",
        deviceName: "Pump 1",
      },
      {
        kind: "unresolved_request",
        code: "material_not_found",
        safeSummary: "No executable material type matched.",
      },
    ] as const;

    for (const candidate of candidates) {
      const result = validateCanvasIntentCandidate(candidate);
      expect(result.ok, candidate.kind).toBe(true);
      if (result.ok) expect(result.value.kind).toBe(candidate.kind);
    }
  });

  it("rejects invalid shape details with typed issues", () => {
    const candidates = [
      { kind: "create_material_node", materialType: "", position: { x: 0, y: 0 } },
      { kind: "move_node", nodeId: "node-1", position: { x: Number.NaN, y: 0 } },
      { kind: "create_pipe", points: [{ x: 0, y: 0 }] },
      {
        kind: "reconnect_pipe",
        pipeId: "",
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
      { kind: "set_node_text", nodeId: "", text: "Hello" },
      { kind: "set_node_name", nodeId: "node-1", name: 123 },
      { kind: "set_device_info", nodeId: "node-1", deviceId: 123, deviceName: "Pump" },
    ];

    for (const candidate of candidates) {
      const result = validateCanvasIntentCandidate(candidate);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.issues[0]?.code).toBe("invalid_intent_shape");
        expect(result.issues[0]?.safeSummary.length).toBeGreaterThan(0);
      }
    }
  });

  it("rejects deletion, runtime, raw patch, private state, and unknown intents", () => {
    const rejectedKinds = [
      "delete_node",
      "delete_pipe",
      "patch_runtime_dataset",
      "set_binding_values",
      "raw_json_patch",
      "konva_mutation",
      "pinia_mutation",
      "react_state_mutation",
      "unknown_kind",
    ];

    for (const kind of rejectedKinds) {
      const result = validateCanvasIntentCandidate({ kind });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.issues[0]?.code).toMatch(/intent_not_allowed|unknown_intent_kind/);
      }
    }
  });

  it("rejects unresolved requests that carry raw or source text", () => {
    const result = validateCanvasIntentCandidate({
      kind: "unresolved_request",
      code: "unsupported_request",
      safeSummary: "Cannot safely apply the request.",
      details: { rawPrompt: "bind customer ACME secret site" },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("unsafe_raw_field");
      expect(result.issues[0]?.path).toBe("details.rawPrompt");
    }
  });

  it("preserves optional create_material_node clientRef without changing v1 IR version", () => {
    const result = validateCanvasIntentCandidate({
      kind: "create_material_node",
      materialType: "pump",
      position: { x: 10, y: 20 },
      clientRef: "created:pump-1",
    });

    expect(canvasIntentIrVersion).toBe(1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        kind: "create_material_node",
        materialType: "pump",
        position: { x: 10, y: 20 },
        clientRef: "created:pump-1",
      });
    }
  });
});
