import { describe, expect, it } from "vitest";

import * as editor from "../index";

describe("editor public api compatibility", () => {
  it("保留既有壳层与 runtime/types 导出", () => {
    expect(editor.EditorShell).toBeDefined();
    expect(editor.DEFAULT_EDITOR_STORE_ID).toBeDefined();
    expect(editor.createEditorStore).toBeTypeOf("function");
    expect(editor.useEditorStore).toBeTypeOf("function");

    const useStore = editor.createEditorStore("compat-test-store");
    expect(useStore).toBeTypeOf("function");

    expect(editor.EditorLayout).toBeDefined();
    expect(editor.EditorMode).toBeDefined();
    expect(editor.EditorLocale).toBeDefined();
    expect(editor.EditorThemeMode).toBeDefined();
    expect(editor.MaterialMergeStrategy).toBeDefined();
    expect(editor.CanvasSizeMode).toBeDefined();
    expect(editor.EditorSchemaVersion).toBeDefined();
    expect(editor.MaterialCategory).toBeDefined();
    expect(editor.RuntimeHttpDatasetMethod).toBeDefined();
    expect(editor.RuntimeHttpDatasetMappingMode).toBeDefined();

    expect(editor.BINDING_VALUES_PROTOCOL_V1).toBe(1);
    expect(editor.parseBindingValuesServerMessageV1).toBeTypeOf("function");
    expect(editor.reduceBindingValuesByServerMessageV1).toBeTypeOf("function");
    expect(editor.stringifyBindingValuesClientMessageV1).toBeTypeOf("function");
    expect(editor.createHttpPollingBindingValuesConnector).toBeTypeOf("function");
    expect(editor.createWebSocketBindingValuesConnector).toBeTypeOf("function");
    expect(editor.collectRequiredBindingKeys).toBeTypeOf("function");
    expect(editor.buildRuntimeDatasetFetchRequest).toBeTypeOf("function");
    expect(editor.mapRuntimeDatasetResponse).toBeTypeOf("function");
    expect(editor.findRuntimeDatasetKeyConflicts).toBeTypeOf("function");
    expect(editor.mergeRuntimeDatasetBindingValues).toBeTypeOf("function");
    expect(editor.createRuntimeHttpDatasetConnector).toBeTypeOf("function");
  });

  it("公开 Agent runtime 类型契约且不增加运行时导出", async () => {
    const indexText = await import("../index.ts?raw").then((module) => module.default as string);

    expect(indexText).toContain("EditorAgentRuntime");
    expect(indexText).toContain("EditorAgentStreamEvent");
    expect(indexText).toContain("EditorAgentStreamOptions");
    expect(indexText).toContain("./types/agent");
    expect(Object.prototype.hasOwnProperty.call(editor, "EditorAgentRuntime")).toBe(false);
  });
});
