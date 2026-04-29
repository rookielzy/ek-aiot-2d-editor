import { describe, expect, it } from "vitest";

import * as api from "../index";

describe("editor-react public api", () => {
  it("暴露 React shell/toolbar/hotkeys/controller 入口，并保持 Vue/Pinia-free", () => {
    const record = api as Record<string, unknown>;

    expect(record.ReactEditorShell).toBeTypeOf("function");
    expect(record.EditorToolbar).toBeTypeOf("function");
    expect(record.CanvasHost).toBeTypeOf("function");
    expect(record.createEditorController).toBeTypeOf("function");
    expect(record.ApplyDocumentHistoryPolicy).toBeTypeOf("object");
    expect(record.EditorControllerProvider).toBeTypeOf("function");
    expect(record.useEditorController).toBeTypeOf("function");
    expect(record.useEditorSnapshot).toBeTypeOf("function");
    expect(record.useEditorHotkeys).toBeTypeOf("function");
    expect(record.setMaterialDragPayload).toBeTypeOf("function");
    expect(record.getMaterialDragPayload).toBeTypeOf("function");
    expect(record.MATERIAL_DND_MIME_TYPE).toBeTypeOf("string");

    const forbidden = [
      "EditorShell",
      "createEditorStore",
      "useEditorStore",
      "DEFAULT_EDITOR_STORE_ID",
      "EditorControllerContext",
    ];
    for (const key of forbidden) {
      expect(record[key]).toBeUndefined();
    }
  });
});
