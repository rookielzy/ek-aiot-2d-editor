import { createPinia } from "pinia";
import { createApp, nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { usePlaygroundAgentSession } from "../client/usePlaygroundAgentSession";
import { testAgentInput } from "./fixtures";

const mocked = vi.hoisted(() => {
  return {
    store: {
      addDemoNode: vi.fn(),
      exportDocument: vi.fn(() => ({
        schemaVersion: 1,
        canvas: {
          sizeMode: "fixed",
          fixedSize: { width: 1024, height: 768 },
          backgroundColor: "#ffffff",
          grid: { enabled: true, size: 20, color: "#e2e8f0", opacity: 0.5, strokeWidth: 1 },
        },
        nodes: [],
        runtimeDatasets: [
          {
            id: "dataset-1",
            name: "Runtime API",
            enabled: true,
            request: {
              method: "POST",
              url: "/api/runtime/${tenant}",
              query: [],
              headers: [
                {
                  id: "h-1",
                  key: "Authorization",
                  value: "Bearer ${token}",
                  enabled: true,
                },
              ],
              bodyJson: "",
              includeRequiredKeys: true,
              requiredKeysParamName: "keys",
              intervalMs: 5000,
              timeoutMs: 3000,
            },
            mapping: { mode: "v1" },
          },
        ],
      })),
      selectedNodeIds: ["node-1"],
      runtimeDatasets: [],
    },
  };
});

vi.mock("@ek-aiot/2d-editor", async () => {
  const { defineComponent, h } = await import("vue");

  return {
    createEditorStore: () => () => mocked.store,
    EditorShell: defineComponent({
      name: "MockEditorShell",
      setup() {
        return () => h("div", { "data-testid": "editor-shell" });
      },
    }),
    EditorLayout: { FULL: "full", CANVAS_ONLY: "canvas-only" },
    EditorLocale: { ZH_CN: "zh-CN", EN_US: "en-US" },
    EditorMode: { EDIT: "edit", PREVIEW: "preview", DISPLAY: "display" },
    EditorThemeMode: { SYSTEM: "system", LIGHT: "light", DARK: "dark" },
    CanvasSizeMode: { FIT: "fit", FIXED: "fixed" },
    EditorSchemaVersion: 1,
    MaterialCategory: { HVAC: "hvac", SENSOR: "sensor", BASIC_SHAPE: "basic_shape" },
    MaterialMergeStrategy: { APPEND: "append", REPLACE: "replace" },
    RuntimeHttpDatasetMappingMode: { V1: "v1", OBJECT: "object", ARRAY: "array" },
    RuntimeHttpDatasetMethod: { GET: "GET", POST: "POST" },
    extractRuntimeDatasetPlaceholders: (template: string) =>
      [...template.matchAll(/\$\{([^}]+)\}/g)].map((match) => match[1]?.trim() ?? ""),
  };
});

import App from "../../App.vue";

function findButtonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(root.querySelectorAll("button")).find((node) =>
    node.textContent?.trim().includes(text),
  );
  if (!button) throw new Error(`Button not found: ${text}`);
  return button as HTMLButtonElement;
}

describe("usePlaygroundAgentSession", () => {
  it("tracks success response, proposal and audit id", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "生成提案",
      requestId: "request-session",
      ...testAgentInput,
    });
    const session = usePlaygroundAgentSession({
      fetcher: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            kind: "propose",
            answer: "ready",
            auditRecordId: "audit-1",
            issues: [],
            proposal: {
              id: "proposal-1",
              status: "pending",
              risk: "medium",
              summary: {
                diff: { records: [], summary: { total: 0 } },
                requiresApproval: true,
                canApplyLive: false,
              },
            },
            toolCalls: [],
          }),
          { status: 200 },
        ),
    });

    await session.run(request);

    expect(session.status.value).toBe("success");
    expect(session.latestProposal.value?.id).toBe("proposal-1");
    expect(session.latestAuditRecordId.value).toBe("audit-1");
  });

  it("posts sanitized App.vue audit payloads without runtime values", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      void _input;
      void _init;
      return new Response(
        JSON.stringify({
          ok: true,
          kind: "audit",
          answer: "ok",
          auditRecordId: "audit-1",
          issues: [],
          toolCalls: [],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetcher);

    const root = document.createElement("div");
    document.body.appendChild(root);
    const app = createApp(App);
    app.use(createPinia());
    app.mount(root);

    try {
      await nextTick();
      findButtonByText(root, "Playground 控制").click();
      await nextTick();
      findButtonByText(root, "Audit canvas").click();
      await nextTick();
      await Promise.resolve();

      const body = fetcher.mock.calls[0]?.[1]?.body;
      expect(typeof body).toBe("string");
      expect(body).toContain("${token}");
      expect(body).toContain("token");
      expect(body).not.toContain("demo-token");
      expect(body).not.toContain("12.3");
      expect(mocked.store.exportDocument).toHaveBeenCalledTimes(1);
    } finally {
      app.unmount();
    }
  });
});
