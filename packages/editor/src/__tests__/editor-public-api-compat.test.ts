import { describe, expect, it } from "vitest";

import * as editor from "../index";

describe("editor public api compatibility", () => {
  it("保留既有壳层并导出新的数据源 runtime/command/types API", () => {
    expect(editor.EditorShell).toBeDefined();
    expect(editor.DEFAULT_EDITOR_STORE_ID).toBeDefined();
    expect(editor.createEditorStore).toBeTypeOf("function");
    expect(editor.useEditorStore).toBeTypeOf("function");

    const useStore = editor.createEditorStore("compat-test-store");
    expect(useStore).toBeTypeOf("function");
    expect("checkpointHistory" in editor).toBe(false);
    expect("applyDocument" in editor).toBe(false);
    expect("RuntimeHttpDatasetMethod" in editor).toBe(false);
    expect("RuntimeHttpDatasetMappingMode" in editor).toBe(false);
    expect("BINDING_VALUES_PROTOCOL_V1" in editor).toBe(false);
    expect("createRuntimeHttpDatasetConnector" in editor).toBe(false);

    expect(editor.EditorLayout).toBeDefined();
    expect(editor.EditorMode).toBeDefined();
    expect(editor.EditorLocale).toBeDefined();
    expect(editor.EditorThemeMode).toBeDefined();
    expect(editor.MaterialMergeStrategy).toBeDefined();
    expect(editor.CanvasSizeMode).toBeDefined();
    expect(editor.EditorSchemaVersion).toBe(5);
    expect(editor.createBuiltinMaterials).toBeTypeOf("function");
    expect(editor.builtinMaterials).toBeDefined();
    expect(editor.MaterialCategory).toBeDefined();
    expect(editor.DATA_DEVICE_ENDPOINT_KINDS).toEqual(["deviceList", "deviceRealtime"]);

    expect(editor.collectRequiredBindingKeys).toBeTypeOf("function");
    expect(editor.createCoreDataService).toBeTypeOf("function");
    expect(editor.createEmptyDataSources).toBeTypeOf("function");
    expect(editor.buildDataQueryRequest).toBeTypeOf("function");
    expect(editor.projectDataSourceRuntimeValues).toBeTypeOf("function");
    expect(editor.createCreateDataConnectionCommand).toBeTypeOf("function");
    expect(editor.createUpdateDataConnectionCommand).toBeTypeOf("function");
    expect(editor.createDuplicateDataConnectionCommand).toBeTypeOf("function");
    expect(editor.createDeleteDataConnectionCommand).toBeTypeOf("function");
    expect(editor.createSaveDataDeviceEndpointCommand).toBeTypeOf("function");
    expect(editor.createSetNodeDeviceBindingCommand).toBeTypeOf("function");
    expect(editor.createClearNodeDeviceBindingCommand).toBeTypeOf("function");
    expect(editor.createTopologyBranchCommand).toBeTypeOf("function");
    expect(editor.createTopologyConnectionCommand).toBeTypeOf("function");
    expect(editor.createReconnectTopologyConnectionCommand).toBeTypeOf("function");
    expect(editor.createRerouteConnectionCommand).toBeTypeOf("function");
  });
});
