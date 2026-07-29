import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, h, nextTick, ref, shallowRef } from "vue";

import {
  createDefaultAgentCapabilityPolicy,
  type AgentTurnRequest,
} from "@ek-aiot/2d-editor-agent";

import { createEditorAgentController, isEditorAgentEnabled } from "../app/agent/editorAgentHost";
import { useEditorAgent, type EditorAgentHost } from "../app/composables/useEditorAgent";
import { createBuiltinMaterials } from "../materials";
import { EN_US_MESSAGES } from "../i18n/messages";
import { createEditorStore } from "../stores/editor.store";
import { getEditorStoreRuntime } from "../stores/editorStoreRuntime";
import { EditorLayout, EditorMode } from "../types/interaction";
import type { EditorAgentConfig } from "../types/agent";

describe("editor Agent host", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("only enables Agent entry for an explicitly configured full edit host", () => {
    const configured = {} as EditorAgentConfig;

    expect(
      isEditorAgentEnabled({ mode: EditorMode.EDIT, layout: EditorLayout.FULL, agent: configured }),
    ).toBe(true);
    expect(
      isEditorAgentEnabled({ mode: EditorMode.EDIT, layout: EditorLayout.FULL, agent: null }),
    ).toBe(false);
    expect(
      isEditorAgentEnabled({
        mode: EditorMode.PREVIEW,
        layout: EditorLayout.FULL,
        agent: configured,
      }),
    ).toBe(false);
    expect(
      isEditorAgentEnabled({
        mode: EditorMode.DISPLAY,
        layout: EditorLayout.FULL,
        agent: configured,
      }),
    ).toBe(false);
    expect(
      isEditorAgentEnabled({
        mode: EditorMode.EDIT,
        layout: EditorLayout.CANVAS_ONLY,
        agent: configured,
      }),
    ).toBe(false);
  });

  it("projects the live editor, compiles the returned plan, and executes it as one undo step", async () => {
    const store = createEditorStore(`agent-host-${crypto.randomUUID()}`)();
    const editor = getEditorStoreRuntime(store)?.editor;
    if (!editor) throw new Error("Missing editor runtime");
    const materials = createBuiltinMaterials(EN_US_MESSAGES.materials);
    store.setMaterials(materials);
    const requests: AgentTurnRequest[] = [];
    const config: EditorAgentConfig = {
      client: {
        async *streamTurn(request) {
          requests.push(request);
          const requestNumber = requests.length;
          yield {
            stage: "ready",
            planningSessionId: `session-host-${requestNumber}`,
            sequence: 1,
            plan: {
              schemaVersion: 1,
              planId: `plan-host-${requestNumber}`,
              planningSessionId: `session-host-${requestNumber}`,
              baseDocumentRevision: request.projection.documentRevision,
              baseMaterialCatalogRevision: request.projection.materialCatalogRevision,
              intentSummary: "Create a rectangle",
              operations: [
                {
                  operationId: "create-rect",
                  kind: "create_devices",
                  dependsOn: [],
                  devices: [{ planRef: "new-rect", materialType: "rect" }],
                  placement: { direction: "row", spacing: "normal", region: "center" },
                },
              ],
              unresolvedBindings: [],
            },
          };
        },
      },
      editorVersion: "test-editor",
      materialCatalogRevision: "materials-host-1",
      safeDataPointCatalog: { revision: "points-host-1", entries: [] },
      policy: createDefaultAgentCapabilityPolicy("policy-host-1"),
    };
    const controller = createEditorAgentController({
      editor,
      config,
      getMaterials: () => store.materials,
      getSelection: () => store.selectedNodeIds,
      getPromptLocale: () => "en-US",
    });

    await controller.submit("Create a rectangle");

    expect(requests[0]?.projection).toMatchObject({
      documentRevision: 0,
      materialCatalogRevision: "materials-host-1",
      safeDataPointCatalogRevision: "points-host-1",
      selection: [],
    });
    expect(requests[0]?.projection.materials.some((material) => material.type === "rect")).toBe(
      true,
    );
    expect(controller.runtime.getSnapshot().status).toBe("awaiting_approval");

    expect(await controller.approve()).toEqual({ status: "executed" });
    expect(store.nodes).toHaveLength(1);
    expect(store.canUndo).toBe(true);

    await controller.submit("Create another rectangle");
    expect(controller.runtime.getSnapshot().transcript.map((item) => item.role)).toEqual([
      "user",
      "agent",
      "system",
      "user",
      "agent",
    ]);
    const transcript = controller.runtime.getSnapshot().transcript;
    expect(transcript[transcript.length - 2]).toMatchObject({
      role: "user",
      text: "Create another rectangle",
    });

    store.undo();
    expect(store.nodes).toHaveLength(0);
    controller.dispose();
  });

  it("creates, replaces, and disposes the runtime with the host gate and config", async () => {
    const store = createEditorStore(`agent-gate-${crypto.randomUUID()}`)();
    const enabled = ref(false);
    const requests: AgentTurnRequest[] = [];
    const client: EditorAgentConfig["client"] = {
      async *streamTurn(request) {
        requests.push(request);
        yield {
          stage: "awaiting_clarification",
          planningSessionId: `session-${requests.length}`,
          sequence: 1,
          question: { id: `question-${requests.length}`, prompt: "Clarify the request" },
        };
      },
    };
    const createConfig = (materialCatalogRevision: string): EditorAgentConfig => ({
      client,
      editorVersion: "test-editor",
      materialCatalogRevision,
      safeDataPointCatalog: { revision: "points-gate-1", entries: [] },
      policy: createDefaultAgentCapabilityPolicy("policy-gate-1"),
    });
    const config = shallowRef<EditorAgentConfig | null>(createConfig("materials-gate-1"));
    const holder: { host?: EditorAgentHost } = {};
    const app = createApp({
      setup() {
        holder.host = useEditorAgent({
          store,
          getEnabled: () => enabled.value,
          getConfig: () => config.value,
          getPromptLocale: () => "en-US",
        });
        return () => h("div");
      },
    });
    const root = document.createElement("div");
    document.body.append(root);
    app.mount(root);
    const host = holder.host;
    if (!host) throw new Error("Missing mounted Agent host");

    expect(host.snapshot.value).toBeNull();
    expect(requests).toHaveLength(0);

    enabled.value = true;
    await nextTick();
    expect(host.snapshot.value?.status).toBe("idle");
    await host.submit("First request");
    expect(requests[0]?.projection.materialCatalogRevision).toBe("materials-gate-1");
    expect(store.canUndo).toBe(false);

    config.value = createConfig("materials-gate-2");
    await nextTick();
    expect(host.snapshot.value?.status).toBe("idle");
    await host.submit("Second request");
    expect(requests[1]?.projection.materialCatalogRevision).toBe("materials-gate-2");

    enabled.value = false;
    await nextTick();
    expect(host.snapshot.value).toBeNull();
    app.unmount();
  });
});
