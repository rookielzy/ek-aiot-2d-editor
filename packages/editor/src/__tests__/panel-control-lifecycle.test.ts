import { createUuid } from "@ek-aiot/uuid";
import { createApp, h, type Component } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";

import CanvasSettingsPanel from "../app/components/panels/CanvasSettingsPanel.vue";
import NodeAppearancePanel from "../app/components/panels/node/NodeAppearancePanel.vue";
import NodeGeometryPanel from "../app/components/panels/node/NodeGeometryPanel.vue";
import PipeStylePanel from "../app/components/panels/node/PipeStylePanel.vue";
import {
  useControlDraftSession,
  type ControlDraftSession,
} from "../app/composables/useControlDraftSession";
import { createEditorStore } from "../stores/editor.store";
import { provideEditorOwner, provideEditorStore } from "../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../stores/editorStoreRuntime";

describe("panel control lifecycle wiring", () => {
  it("compiles the canvas, appearance, geometry, and pipe lifecycle surfaces", () => {
    expect(CanvasSettingsPanel).toBeTruthy();
    expect(NodeAppearancePanel).toBeTruthy();
    expect(NodeGeometryPanel).toBeTruthy();
    expect(PipeStylePanel).toBeTruthy();
  });

  it("makes pipe terminal handlers inert after Escape, global/owner cancellation, and unmount", () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`pipe-draft-${createUuid()}`)();
    const runtime = getEditorStoreRuntime(store);
    if (!runtime) throw new Error("Missing editor store runtime");
    const owner = {};
    const commit = vi.fn(() => ({ status: "changed" as const }));
    let draft: ControlDraftSession<string, { status: "changed" }> | null = null;
    const child: Component = {
      setup() {
        draft = useControlDraftSession({
          targetKey: "node:pipe-a",
          fieldKey: "pipe.flowBindingKey",
          enabled: true,
          canonicalValue: "flow",
          commit,
        });
        return () => h("div");
      },
    };
    const root: Component = {
      setup() {
        provideEditorStore(store);
        provideEditorOwner(owner);
        return () => h(child);
      },
    };
    const container = document.createElement("div");
    const app = createApp(root);
    app.mount(container);
    if (!draft) throw new Error("Missing pipe draft");
    const session = draft as unknown as ControlDraftSession<string, { status: "changed" }>;

    session.input("next");
    session.onKeydown(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    session.onBlur();
    expect(commit).not.toHaveBeenCalled();

    session.input("next");
    expect(runtime.cancelAllControlDrafts()).toBe(true);
    session.onBlur();
    expect(commit).not.toHaveBeenCalled();

    session.input("next");
    runtime.cancelOwnerControlDrafts(owner);
    session.onBlur();
    expect(commit).not.toHaveBeenCalled();

    session.input("next");
    app.unmount();
    session.onBlur();

    expect(commit).not.toHaveBeenCalled();
  });
});
