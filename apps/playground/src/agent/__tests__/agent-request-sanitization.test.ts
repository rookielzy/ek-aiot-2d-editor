import { describe, expect, it } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { isPlaygroundAgentRequest } from "../types";
import { testAgentInput } from "./fixtures";

describe("buildPlaygroundAgentRequest", () => {
  it("builds audit requests with document snapshot, selection, mode and material summary", () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查当前画布",
      requestId: "request-1",
      ...testAgentInput,
    });

    expect(request.kind).toBe("audit");
    expect(request.context.document.nodes).toEqual([]);
    expect(request.context.selectedNodeIds).toEqual(["node-1"]);
    expect(request.context.mode).toBe("edit");
    expect(request.context.materials).toEqual([
      {
        type: "brand_pump",
        name: "Brand Pump",
        category: "hvac",
        renderType: "svg",
        defaultSize: { width: 160, height: 120 },
      },
    ]);
    expect(request.context.creationCatalog.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "brand_pump",
          creationMode: "material_drag",
        }),
        expect.objectContaining({
          type: "pipe_path",
          creationMode: "point_path",
          tools: ["draw-pipe", "edit-pipe"],
          geometryKind: "pipe_path",
        }),
      ]),
    );
    expect(request.context.documentHash).toMatch(/^[a-f0-9]{8}$/);
  });

  it("builds proposal requests with safe context only", () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "生成候选变更",
      requestId: "request-2",
      ...testAgentInput,
    });
    const serialized = JSON.stringify(request);

    expect(request.kind).toBe("propose");
    expect(serialized).toContain("生成候选变更");
    expect(serialized).toContain("${token}");
    expect(serialized).toContain("token");
    expect(serialized).not.toContain("demo-token");
    expect(serialized).not.toContain("12.3");
    expect(serialized).not.toContain("7.1");
    expect(serialized).not.toContain("large-thumbnail");
    expect(serialized).not.toContain("large-asset");
    expect(request.context.runtimeDatasetPlaceholders).toEqual(["tenant", "token"]);
    expect(request.context.runtimeDatasetVariableNames).toEqual(["tenant", "token"]);
  });

  it("keeps provider-like and header values out of the browser request", () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查凭据边界",
      requestId: "request-3",
      ...testAgentInput,
      runtimeDatasetVariables: {
        tenant: "demo",
        token: "Bearer secret-value",
      },
    });
    const serialized = JSON.stringify(request);

    expect(serialized).toContain("Authorization");
    expect(serialized).toContain("${token}");
    expect(serialized).not.toContain("Bearer secret-value");
    expect(serialized).not.toContain("OPENAI_API_KEY");
  });

  it("validates malformed request shapes before model execution", () => {
    expect(isPlaygroundAgentRequest({ kind: "unknown" })).toBe(false);
    expect(
      isPlaygroundAgentRequest({
        kind: "audit",
        requestId: "bad",
        prompt: "x",
        context: { document: { schemaVersion: 1, nodes: [] } },
      }),
    ).toBe(false);
  });
});
