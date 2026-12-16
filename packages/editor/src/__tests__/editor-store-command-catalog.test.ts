import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";

import { createEditorStore } from "../stores/editor.store";

describe("editor store command catalog", () => {
  it("keeps persistent actions command-backed and returns their result union", () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`catalog-${createUuid()}`)();

    const persistentActions = [
      "setCanvasSizeMode",
      "setCanvasFixedSize",
      "setCanvasBackgroundColor",
      "setCanvasUnderlay",
      "removeCanvasUnderlay",
      "updateCanvasUnderlay",
      "setGridEnabled",
      "setGridSize",
      "setGridColor",
      "setGridOpacity",
      "setGridStrokeWidth",
      "addNodeFromMaterial",
      "promoteVisualConnection",
      "createDataConnection",
      "updateDataConnection",
      "duplicateDataConnection",
      "deleteDataConnection",
      "saveDataDeviceEndpoint",
      "setNodeDeviceBinding",
      "clearNodeDeviceBinding",
      "deleteSelectedNodes",
      "dispatchHotkeyAction",
      "importDocument",
      "resetDocument",
    ] as const;
    for (const action of persistentActions) expect(store[action]).toBeTypeOf("function");

    const result = store.setCanvasBackgroundColor("#123456");
    expect(result.status).toBe("changed");
    expect(store.undo().status).toBe("changed");
  });

  it("does not expose legacy history, dataset, or ambiguous document mutation actions", () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`negative-${createUuid()}`)();
    expect("history" in store).toBe(false);
    expect("checkpointHistory" in store).toBe(false);
    expect("applyDocument" in store).toBe(false);
    expect("addDemoNode" in store).toBe(false);
    expect("runtimeDatasets" in store).toBe(false);
    expect("addRuntimeHttpDataset" in store).toBe(false);
    expect("patchRuntimeHttpDataset" in store).toBe(false);
    expect(store.dataSources).toEqual({ connections: {}, bindings: {} });
  });
});
