import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";

import { createEditorStore } from "../stores/editor.store";

describe("editor store facade", () => {
  it("shares one facade in a Pinia and isolates the same store id across Pinia instances", () => {
    const definition = createEditorStore(`facade-${createUuid()}`);
    const firstPinia = createPinia();
    setActivePinia(firstPinia);
    const first = definition();
    expect(definition()).toBe(first);

    expect(first.setCanvasBackgroundColor("#123456").status).toBe("changed");
    const secondPinia = createPinia();
    setActivePinia(secondPinia);
    const isolated = definition();
    expect(isolated.exportDocument().canvas.backgroundColor).toBe("#ffffff");
    expect(isolated.canUndo).toBe(false);
  });

  it("keeps canonical document outside JSON Pinia state", () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`state-${createUuid()}`)();
    const before = store.exportDocument();
    store.$patch({ nodes: [] } as never);
    expect(JSON.parse(JSON.stringify(store.$state))).toEqual({ projectionRevision: 0 });
    expect(store.exportDocument()).toEqual(before);
  });
});
