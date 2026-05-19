import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type EditorDocument,
} from "@ek-aiot/2d-editor-core";

import {
  ApplyDocumentHistoryPolicy,
  createEditorController,
  type EditorDocumentChangeMeta,
} from "../controller/editorController";
import {
  type UseEditorAgentSessionOptions,
  type UseEditorAgentSessionResult,
  useEditorAgentSession,
} from "../hooks/useEditorAgentSession";
import type { ReactEditorAgentRuntime } from "../types/agent";

function createDoc(backgroundColor: string): EditorDocument {
  const canvas = createDefaultCanvasConfig();
  canvas.backgroundColor = backgroundColor;
  return { schemaVersion: EditorSchemaVersion, canvas, nodes: [] };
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

describe("React Agent controller apply boundary", () => {
  it("approve 通过 controller.applyDocument CHECKPOINT 应用，并支持 undo 与 onDocumentChange meta", async () => {
    const docA = createDoc("#ffffff");
    const docB = createDoc("#000000");
    const records: Array<{ doc: EditorDocument; meta: EditorDocumentChangeMeta }> = [];
    const controller = createEditorController({
      initialDocument: docA,
      onDocumentChange: (doc, meta) => records.push({ doc, meta }),
    });
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({
        kind: "proposal" as const,
        proposal: {
          id: "proposal-1",
          summary: "改背景",
          risk: "low" as const,
          affected: [{ kind: "canvas" as const, label: "画布" }],
          candidateDocument: docB,
        },
      })),
      respondToApproval: vi.fn(),
    };

    const { latest, root } = await renderHook({
      runtime,
      getDocument: () => controller.exportDocument(),
      getSelectedNodeIds: () => controller.getSnapshot().selectedNodeIds,
      getMaterials: () => controller.getSnapshot().materials,
      getMode: () => controller.getSnapshot().mode,
      getRuntimeDatasetVariableNames: () => [],
      getRequiredBindingKeys: () => [],
      applyDocument: (document, options) => controller.applyDocument(document, options),
    });

    await act(async () => {
      await latest().requestProposal("改背景");
    });
    await act(async () => {
      await latest().applyProposal();
    });

    expect(controller.exportDocument().canvas.backgroundColor).toBe("#000000");
    expect(records[0]?.meta).toMatchObject({
      kind: "applyDocument",
      source: "user",
      historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT,
    });
    expect(runtime.respondToApproval).toHaveBeenCalledWith(
      expect.objectContaining({ proposalId: "proposal-1", approved: true }),
    );

    controller.actions.undo();
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#ffffff");

    await act(async () => root.unmount());
  });

  it("stale baseline 会阻止 apply 并保持当前文档不被 proposal 覆盖", async () => {
    const docA = createDoc("#ffffff");
    const docB = createDoc("#000000");
    const controller = createEditorController({ initialDocument: docA });
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({
        kind: "proposal" as const,
        proposal: {
          id: "proposal-1",
          summary: "改背景",
          risk: "low" as const,
          affected: [],
          candidateDocument: docB,
        },
      })),
    };
    const { latest, root } = await renderHook({
      runtime,
      getDocument: () => controller.exportDocument(),
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getMode: () => controller.getSnapshot().mode,
      getRuntimeDatasetVariableNames: () => [],
      getRequiredBindingKeys: () => [],
      applyDocument: (document, options) => controller.applyDocument(document, options),
    });

    await act(async () => {
      await latest().requestProposal("改背景");
    });
    controller.actions.setCanvasBackgroundColor("#eeeeee");
    await act(async () => {
      await latest().applyProposal();
    });

    expect(controller.exportDocument().canvas.backgroundColor).toBe("#eeeeee");
    expect(latest().applyError).toContain("当前文档已变化");

    await act(async () => root.unmount());
  });

  it("display mode 阻止 apply proposal", async () => {
    const controller = createEditorController({ initialDocument: createDoc("#ffffff") });
    controller.setMode(EditorMode.DISPLAY);
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({
        kind: "proposal" as const,
        proposal: {
          id: "proposal-1",
          summary: "改背景",
          risk: "low" as const,
          affected: [],
          candidateDocument: createDoc("#000000"),
        },
      })),
    };
    const { latest, root } = await renderHook({
      runtime,
      getDocument: () => controller.exportDocument(),
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getMode: () => controller.getSnapshot().mode,
      getRuntimeDatasetVariableNames: () => [],
      getRequiredBindingKeys: () => [],
      applyDocument: (document, options) => controller.applyDocument(document, options),
    });

    await act(async () => {
      await latest().requestProposal("改背景");
    });
    await act(async () => {
      await latest().applyProposal();
    });

    expect(controller.exportDocument().canvas.backgroundColor).toBe("#ffffff");
    expect(latest().applyError).toContain("当前模式只读");

    await act(async () => root.unmount());
  });
});
