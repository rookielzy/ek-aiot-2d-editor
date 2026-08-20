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
    expect("checkpointHistory" in editor).toBe(false);
    expect("applyDocument" in editor).toBe(false);

    expect(editor.EditorLayout).toBeDefined();
    expect(editor.EditorMode).toBeDefined();
    expect(editor.EditorLocale).toBeDefined();
    expect(editor.EditorThemeMode).toBeDefined();
    expect(editor.MaterialMergeStrategy).toBeDefined();
    expect(editor.CanvasSizeMode).toBeDefined();
    expect(editor.EditorSchemaVersion).toBeDefined();
    expect(editor.createBuiltinMaterials).toBeTypeOf("function");
    expect(editor.builtinMaterials).toBeDefined();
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
    expect(editor.createTopologyBranchCommand).toBeTypeOf("function");
    expect(editor.createTopologyConnectionCommand).toBeTypeOf("function");
    expect(editor.createReconnectTopologyConnectionCommand).toBeTypeOf("function");
    expect(editor.createRerouteConnectionCommand).toBeTypeOf("function");
  });
});
