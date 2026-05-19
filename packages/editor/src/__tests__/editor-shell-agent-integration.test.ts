/* eslint-disable vue/one-component-per-file */
import { createPinia, setActivePinia } from "pinia";
import { createApp, defineComponent, h, nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";

vi.mock("../canvas/CanvasHost.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "MockCanvasHost",
      emits: ["ready"],
      setup() {
        return () => h("div", { "data-testid": "canvas-host" });
      },
    }),
  };
});

vi.mock("../app/components/MaterialPanel.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "MockMaterialPanel",
      setup() {
        return () => h("aside", { "data-testid": "material-panel" });
      },
    }),
  };
});

vi.mock("../app/components/RightSidebar.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "MockRightSidebar",
      setup() {
        return () => h("aside", { "data-testid": "right-sidebar" });
      },
    }),
  };
});

vi.mock("../app/components/datasets/DataSourcesDrawer.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "MockDataSourcesDrawer",
      props: { open: Boolean },
      setup(props) {
        return () =>
          props.open ? h("div", { "data-testid": "data-sources-drawer" }, "Data Sources") : null;
      },
    }),
  };
});

import EditorShell from "../app/EditorShell.vue";
import { resolveEditorMessages } from "../i18n/messages";
import { createEditorStore } from "../stores/editor.store";
import { EditorLocale } from "../types/ui";
import { EditorMode } from "../types/interaction";
import type { EditorAgentRuntime } from "../types/agent";
import { buildDocumentWithDataset, successResponse } from "./agent-test-helpers";
import { findButtonByText, inputText } from "./agent-component-test-utils";

function mountShell(props: Record<string, unknown>, pinia = createPinia()) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const app = createApp(
    defineComponent({
      setup() {
        return () => h(EditorShell, props);
      },
    }),
  );
  app.use(pinia);
  app.mount(root);
  return {
    root,
    app,
    unmount: () => app.unmount(),
  };
}

async function flushAsync(): Promise<void> {
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

describe("EditorShell agent integration", () => {
  it("未提供 agentRuntime 时不渲染 Agent 入口，默认 shell 行为保持不变", () => {
    const mounted = mountShell({ storeId: "shell-no-agent" });
    try {
      expect(mounted.root.textContent).toContain("2D Editor");
      expect(
        Array.from(mounted.root.querySelectorAll("button")).some((button) =>
          button.textContent?.includes("智能助手"),
        ),
      ).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  it("提供 agentRuntime 后显示入口、打开独立抽屉，并发送脱敏 audit 请求", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const storeId = "shell-agent-main";
    const store = createEditorStore(storeId)();
    store.applyDocument(buildDocumentWithDataset());

    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () => successResponse("audit")),
    };
    const mounted = mountShell(
      {
        storeId,
        mode: EditorMode.EDIT,
        agentRuntime: runtime,
        bindingValues: { "DEMO_1:temp_in": "secret-binding-value" },
        runtimeDatasetVariables: { tenant: "demo", token: "secret-token" },
      },
      pinia,
    );

    try {
      findButtonByText(mounted.root, "数据源").click();
      await nextTick();
      expect(document.body.querySelector("[data-testid='data-sources-drawer']")).toBeTruthy();

      findButtonByText(mounted.root, "智能助手").click();
      await nextTick();
      expect(document.body.textContent).toContain("智能助手");

      const textarea = document.body.querySelector("textarea");
      if (!(textarea instanceof HTMLTextAreaElement)) throw new Error("textarea not found");
      inputText(textarea, "检查画布");
      await nextTick();
      findButtonByText(document.body, "质检").click();
      await flushAsync();

      expect(runtime.run).toHaveBeenCalledTimes(1);
      const request = vi.mocked(runtime.run).mock.calls[0]?.[0];
      expect(request).toMatchObject({
        kind: "audit",
        context: {
          mode: "edit",
          runtimeDatasetVariableNames: ["tenant", "token"],
        },
      });
      const serialized = JSON.stringify(request);
      expect(serialized).toContain("${token}");
      expect(serialized).toContain("token");
      expect(serialized).not.toContain("secret-token");
      expect(serialized).not.toContain("secret-binding-value");

      findButtonByText(document.body, "关闭").click();
      await nextTick();
      expect(document.body.querySelector("[data-testid='data-sources-drawer']")).toBeTruthy();
    } finally {
      mounted.unmount();
    }
  });

  it("Agent i18n 支持 zh-CN、en-US 和 host override", () => {
    const zh = resolveEditorMessages(EditorLocale.ZH_CN, {});
    const en = resolveEditorMessages(EditorLocale.EN_US, {});
    const overridden = resolveEditorMessages(EditorLocale.EN_US, {
      toolbar: { agent: "AI" },
      agent: { title: "Assistant", audit: "Inspect" },
    });

    expect(zh.agent.title).toBe("智能助手");
    expect(en.agent.title).toBe("Agent");
    expect(overridden.toolbar.agent).toBe("AI");
    expect(overridden.agent.title).toBe("Assistant");
    expect(overridden.agent.audit).toBe("Inspect");
    expect(overridden.agent.propose).toBe("Propose");
  });
});
