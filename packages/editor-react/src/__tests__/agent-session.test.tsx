import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorSchemaVersion,
  MaterialCategory,
  createDefaultCanvasConfig,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import {
  type UseEditorAgentSessionOptions,
  type UseEditorAgentSessionResult,
  useEditorAgentSession,
} from "../hooks/useEditorAgentSession";
import type { ReactEditorAgentRuntime } from "../types/agent";

function createNode(): NodeInstance {
  return {
    id: "node-1",
    type: "rect",
    name: "Pump A",
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: {
      deviceInfo: { isBound: true, deviceId: "A", deviceName: "Pump A" },
      dataBindings: [
        {
          id: "binding-1",
          propertyId: "run",
          propertyName: "运行",
          relativeVisual: {
            x: 0,
            y: 0,
            fontSize: 12,
            fill: "#0f172a",
            fontFamily: "sans-serif",
            align: "left",
            visible: true,
          },
          format: { unit: "", precision: 0 },
        },
      ],
    },
  };
}

function createDoc(nodes: NodeInstance[] = [createNode()]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes,
  };
}

function createMaterial(): MaterialItem {
  return {
    type: "rect",
    name: "Rect",
    category: MaterialCategory.BASIC_SHAPE,
    thumbnail: "secret-thumbnail",
    defaultVisual: { width: 120, height: 80, renderType: "rect" },
  };
}

async function renderHook(
  options: UseEditorAgentSessionOptions,
): Promise<{ latest: () => UseEditorAgentSessionResult; root: Root }> {
  let latest: UseEditorAgentSessionResult | null = null;
  function Harness() {
    latest = useEditorAgentSession(options);
    return null;
  }

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<Harness />);
  });

  return {
    latest: () => {
      if (!latest) throw new Error("Missing hook result");
      return latest;
    },
    root,
  };
}

describe("useEditorAgentSession", () => {
  it("构造 audit request 时只包含安全上下文，不泄漏 runtime values 或 material thumbnail", async () => {
    const requests: unknown[] = [];
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async (request) => {
        requests.push(request);
        return { kind: "audit" as const, audit: { id: "audit-1", issues: [] } };
      }),
    };
    const hostBindingValues = { "A:run": "secret-live-value" };
    const runtimeVariableValues = { site: "north-secret" };

    const { latest, root } = await renderHook({
      runtime,
      getDocument: () => createDoc(),
      getSelectedNodeIds: () => ["node-1"],
      getMaterials: () => [createMaterial()],
      getMode: () => EditorMode.EDIT,
      getRuntimeDatasetVariableNames: () => Object.keys(runtimeVariableValues),
      getRequiredBindingKeys: () => Object.keys(hostBindingValues),
    });

    await act(async () => {
      await latest().runAudit();
    });

    const serialized = JSON.stringify(requests[0]);
    expect(serialized).toContain("node-1");
    expect(serialized).toContain("site");
    expect(serialized).toContain("A:run");
    expect(serialized).not.toContain("secret-live-value");
    expect(serialized).not.toContain("north-secret");
    expect(serialized).not.toContain("secret-thumbnail");

    await act(async () => root.unmount());
  });

  it("忽略较旧的异步 proposal 响应", async () => {
    let resolveFirst:
      | ((value: Awaited<ReturnType<ReactEditorAgentRuntime["run"]>>) => void)
      | null = null;
    let resolveSecond:
      | ((value: Awaited<ReturnType<ReactEditorAgentRuntime["run"]>>) => void)
      | null = null;
    const runtime: ReactEditorAgentRuntime = {
      run: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecond = resolve;
            }),
        ),
    };
    const { latest, root } = await renderHook({
      runtime,
      getDocument: () => createDoc(),
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getMode: () => EditorMode.EDIT,
      getRuntimeDatasetVariableNames: () => [],
      getRequiredBindingKeys: () => [],
    });

    await act(async () => {
      void latest().requestProposal("first");
      void latest().requestProposal("second");
      await Promise.resolve();
    });

    await act(async () => {
      resolveSecond?.({
        kind: "proposal" as const,
        proposal: { id: "second", summary: "Second", risk: "low" as const, affected: [] },
      });
      await Promise.resolve();
    });
    await act(async () => {
      resolveFirst?.({
        kind: "proposal" as const,
        proposal: { id: "first", summary: "First", risk: "low" as const, affected: [] },
      });
      await Promise.resolve();
    });

    expect(latest().pendingProposal?.id).toBe("second");
    await act(async () => root.unmount());
  });

  it("rejectProposal 记录 denied 并调用 runtime approval hook，不触发 controller 写入", async () => {
    const respondToApproval = vi.fn();
    const applyDocument = vi.fn();
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({
        kind: "proposal" as const,
        proposal: { id: "proposal-1", summary: "No-op", risk: "low" as const, affected: [] },
      })),
      respondToApproval,
    };
    const { latest, root } = await renderHook({
      runtime,
      getDocument: () => createDoc(),
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getMode: () => EditorMode.EDIT,
      getRuntimeDatasetVariableNames: () => [],
      getRequiredBindingKeys: () => [],
      applyDocument,
    });

    await act(async () => {
      await latest().requestProposal("change");
    });
    await act(async () => {
      await latest().rejectProposal("not needed");
    });

    expect(latest().pendingProposal?.status).toBe("denied");
    expect(respondToApproval).toHaveBeenCalledWith(
      expect.objectContaining({ proposalId: "proposal-1", approved: false, reason: "not needed" }),
    );
    expect(applyDocument).not.toHaveBeenCalled();

    await act(async () => root.unmount());
  });
});
