import { describe, expect, it } from "vitest";

import { CONTENT_COMMAND_FACTORY_NAMES } from "../commands/__tests__/content-command.fixtures";
import { SPATIAL_COMMAND_FACTORY_NAMES } from "../commands/__tests__/spatial-command.fixtures";
import * as core from "../index";

describe("public api exports", () => {
  it("暴露 core v0.1 约定的 stage/types/runtime/utils 能力", () => {
    expect(core.createStage).toBeTypeOf("function");
    expect(core.DEFAULT_STAGE_UI_THEME).toBeDefined();
    expect(core.DEFAULT_STAGE_UI_MESSAGES).toBeDefined();

    expect(core.CanvasSizeMode).toBeDefined();
    expect(core.EditorMode).toBeDefined();
    expect(core.EditorTool).toBeDefined();
    expect(core.MaterialCategory).toBeDefined();

    expect(core.parseEditorDocumentJson).toBeTypeOf("function");
    expect(core.collectRequiredBindingKeys).toBeTypeOf("function");
    expect(core.parseBindingValuesServerMessageV1).toBeTypeOf("function");
    expect(core.stringifyBindingValuesClientMessageV1).toBeTypeOf("function");
    expect(core.createHttpPollingBindingValuesConnector).toBeTypeOf("function");
    expect(core.createWebSocketBindingValuesConnector).toBeTypeOf("function");
    expect(core.RuntimeHttpDatasetMethod).toBeDefined();
    expect(core.RuntimeHttpDatasetMappingMode).toBeDefined();
    expect(core.buildRuntimeDatasetFetchRequest).toBeTypeOf("function");
    expect(core.mapRuntimeDatasetResponse).toBeTypeOf("function");
    expect(core.findRuntimeDatasetKeyConflicts).toBeTypeOf("function");
    expect(core.mergeRuntimeDatasetBindingValues).toBeTypeOf("function");
    expect(core.createRuntimeHttpDatasetConnector).toBeTypeOf("function");
  });

  it("不暴露 UI/materials/dnd/store 相关符号", () => {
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
      "CommandManager",
      ...CONTENT_COMMAND_FACTORY_NAMES,
      ...SPATIAL_COMMAND_FACTORY_NAMES,
    ];

    const api = core as Record<string, unknown>;
    for (const key of forbidden) {
      expect(api[key]).toBeUndefined();
    }
  });
});
