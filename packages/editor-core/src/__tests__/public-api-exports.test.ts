import { describe, expect, it } from "vitest";

import { CONTENT_COMMAND_FACTORY_NAMES } from "../commands/__tests__/content-command.fixtures";
import { SPATIAL_COMMAND_FACTORY_NAMES } from "../commands/__tests__/spatial-command.fixtures";
import * as core from "../index";

describe("public api exports", () => {
  it("暴露 core v0.1 约定的 stage/types/runtime/utils 能力", () => {
    expect(core.buildDataBindingPositionPatch).toBeTypeOf("function");
    expect(core.createStage).toBeTypeOf("function");
    expect(core.DEFAULT_STAGE_UI_THEME).toBeDefined();
    expect(core.DEFAULT_STAGE_UI_MESSAGES).toBeDefined();

    expect(core.CanvasSizeMode).toBeDefined();
    expect(core.EditorMode).toBeDefined();
    expect(core.EditorTool).toBeDefined();
    expect(core.MaterialCategory).toBeDefined();
    expect(core.createBuiltinMaterials).toBeTypeOf("function");
    expect(core.DEFAULT_MATERIAL_ICON_URLS).toBeDefined();

    expect(core.parseEditorDocumentJson).toBeTypeOf("function");
    expect(core.collectRequiredBindingKeys).toBeTypeOf("function");
    expect(core.CoreDataService).toBeTypeOf("function");
    expect(core.createCoreDataService).toBeTypeOf("function");
    expect(core.createEmptyDataSources).toBeTypeOf("function");
    expect(core.DATA_DEVICE_ENDPOINT_KINDS).toEqual(["deviceList", "deviceRealtime"]);
    expect(core.DATA_DEVICE_RUNNING_STATUS_KEY).toBe("runningStatus");
    expect(core.buildDataQueryRequest).toBeTypeOf("function");
    expect(core.evaluateDataResponse).toBeTypeOf("function");
    expect(core.validateDeviceEndpointResponse).toBeTypeOf("function");
    expect(core.projectEditBindingOverlays).toBeTypeOf("function");
    expect(core.projectDataSourceRuntimeValues).toBeTypeOf("function");
    expect(core.discoverDeviceRealtimeProperties).toBeTypeOf("function");
    expect(core.buildDataSourcesWorkspaceModel).toBeTypeOf("function");
    expect(core.buildDataConfigProblems).toBeTypeOf("function");
    expect(core.classifyDataConfigProblems).toBeTypeOf("function");
    expect(core.buildSaveDataConnectionCommand).toBeTypeOf("function");
    expect(core.buildDeleteDataConnectionCommand).toBeTypeOf("function");
    expect(core.buildSaveNodeDeviceBindingCommand).toBeTypeOf("function");
    expect(core.buildDeleteNodeDeviceBindingCommand).toBeTypeOf("function");
    expect(core.DataSourceCommandErrorCode).toBeDefined();
    expect(core.createDefaultCanvasConfig).toBeTypeOf("function");
    expect(core.UnderlayRendererErrorCode).toBeDefined();
    expect(core.UnderlayRendererError).toBeTypeOf("function");
    expect(core.isUnderlayRendererError).toBeTypeOf("function");
    expect(core.UNDERLAY_DATA_URL_WARNING_BYTES).toBe(10 * 1024 * 1024);
    expect(core.createUnderlayImportSession).toBeTypeOf("function");
    expect(core.formatUnderlayImportError).toBeTypeOf("function");
    expect(core.formatUnderlayImportNotice).toBeTypeOf("function");
  });

  it("不暴露 UI、dnd 或 store 相关符号", () => {
    const forbidden = [
      "EditorShell",
      "createEditorStore",
      "DEFAULT_EDITOR_STORE_ID",
      "useEditorStore",
      "EditorLocale",
      "EditorThemeMode",
      "MaterialMergeStrategy",
      "resolveBuiltInMaterial",
      "MATERIALS",
      "createMaterialDndPayload",
      "mountCustomEffectForm",
      "attachMotionMenu",
      "showMotionManager",
      "attachSceneEditor",
      "attachSequenceEditor",
      "attachTravelEditor",
      "attachTimeline",
      "simulationPanelClass",
      "editKeys",
      "mountSvgImport",
      "mountSvgPartEditor",
      "mountBitmapEditor",
      "openFrameEditor",
      "mountVersionEditor",
    ];

    const api = core as Record<string, unknown>;
    for (const key of forbidden) {
      expect(api[key]).toBeUndefined();
    }
  });

  it("公开受控 document writer 并移除 legacy writable API", () => {
    expect(core.CommandManager).toBeTypeOf("function");
    expect(core.createHeadlessEditor).toBeTypeOf("function");
    expect(core.createAddInstanceConnectionPortCommand).toBeTypeOf("function");
    expect(core.createUpdateInstanceConnectionPortCommand).toBeTypeOf("function");
    expect(core.createDeleteInstanceConnectionPortCommand).toBeTypeOf("function");
    expect(core.createTopologyBranchCommand).toBeTypeOf("function");
    expect(core.createTopologyConnectionCommand).toBeTypeOf("function");
    expect(core.createReconnectTopologyConnectionCommand).toBeTypeOf("function");
    expect(core.createRerouteConnectionCommand).toBeTypeOf("function");
    for (const name of [...CONTENT_COMMAND_FACTORY_NAMES, ...SPATIAL_COMMAND_FACTORY_NAMES]) {
      expect(core[name]).toBeTypeOf("function");
    }

    for (const name of [
      "createHeadlessState",
      "applyHeadlessDocument",
      "exportHeadlessDocument",
      "checkpointHistory",
      "captureHistoryCheckpoint",
      "undoHistory",
      "redoHistory",
      "executeHeadlessHotkeyAction",
      "resolveHotkeyCapabilitiesFromState",
    ] as const) {
      expect(core).not.toHaveProperty(name);
    }
  });
});
