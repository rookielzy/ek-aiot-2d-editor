import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";

import { createEditorStore } from "../stores/editor.store";

describe("editor store notifications", () => {
  it("updates projections before forwarding one document event", () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`events-${createUuid()}`)();
    const seen: number[] = [];
    store.subscribeDocumentChanges((event) => {
      seen.push(event.revision);
      expect(store.documentRevision).toBe(event.revision);
      expect(store.canvas.backgroundColor).toBe("#123456");
    });

    expect(store.setCanvasBackgroundColor("#123456").status).toBe("changed");
    expect(store.setCanvasBackgroundColor("#123456").status).toBe("no-op");
    expect(seen).toEqual([1]);
  });
});
