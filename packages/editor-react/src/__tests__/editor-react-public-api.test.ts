import { readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

import * as core from "@ek-aiot/2d-editor-core";

import * as api from "../index";
import type {
  ConnectionPortCatalog,
  ConnectionPortEditIntent,
  ConnectionPortPlacementProposal,
  CreateStageOptions,
  CreateTopologyConnectionCommitPayload,
} from "../index";

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = `${dir}/${entry}`;
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (entry === "__tests__") continue;
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (fullPath.endsWith(".ts") || fullPath.endsWith(".tsx")) files.push(fullPath);
  }
  return files;
}

describe("editor-react public api", () => {
  it("exposes canonical topology stage intents to React hosts", () => {
    const observed: CreateTopologyConnectionCommitPayload[] = [];
    const options: CreateStageOptions = {
      onTopologyConnectionCreateCommit: (payload) => observed.push(payload),
    };

    expect(options).toBeDefined();
  });

  it("exposes canonical instance-port commands, stage intents and catalog contracts", () => {
    const observed: Array<ConnectionPortEditIntent | ConnectionPortPlacementProposal> = [];
    const options: CreateStageOptions = {
      onConnectionPortEditIntent: (intent) => observed.push(intent),
    };
    const catalog: ConnectionPortCatalog = {
      categories: [{ id: "process-piping", label: "Process piping" }],
      media: [
        { id: "water", label: "Water" },
        { id: "steam", label: "Steam" },
      ],
    };

    expect(options).toBeDefined();
    expect(api.createAddInstanceConnectionPortCommand).toBe(
      core.createAddInstanceConnectionPortCommand,
    );
    expect(api.createUpdateInstanceConnectionPortCommand).toBe(
      core.createUpdateInstanceConnectionPortCommand,
    );
    expect(api.createDeleteInstanceConnectionPortCommand).toBe(
      core.createDeleteInstanceConnectionPortCommand,
    );
    expect(api.resolveConnectionPortCatalog(catalog)).toEqual(
      core.resolveConnectionPortCatalog(catalog),
    );
  });

  it("暴露 React shell/toolbar/hotkeys/controller 入口，并保持 Vue/Pinia-free", () => {
    const record = api as Record<string, unknown>;

    expect(record.ReactEditorShell).toBeTypeOf("function");
    expect(record.EditorToolbar).toBeTypeOf("function");
    expect(record.CanvasHost).toBeTypeOf("function");
    expect(record.createEditorController).toBeTypeOf("function");
    expect(record.createStage).toBe(core.createStage);
    expect(record.classifyTopologyConnectionPort).toBe(core.classifyTopologyConnectionPort);
    expect(record.createPromoteVisualConnectionCommand).toBe(
      core.createPromoteVisualConnectionCommand,
    );
    expect(record.createDefaultConnectionPortCatalog).toBe(core.createDefaultConnectionPortCatalog);
    expect(record.resolveConnectionPortCatalog).toBe(core.resolveConnectionPortCatalog);
    expect(record.isInstanceConnectionPortEditableNode).toBe(
      core.isInstanceConnectionPortEditableNode,
    );
    expect(record.createTopologyBranchCommand).toBe(core.createTopologyBranchCommand);
    expect(record.EditorSchemaVersion).toBe(core.EditorSchemaVersion);
    expect(record.FIRST_ENABLED_CONNECTION_CATEGORY).toBe("process-piping");
    expect(record.createReactEditorToolPort).toBeTypeOf("function");
    expect(record.EditorControllerProvider).toBeTypeOf("function");
    expect(record.useEditorController).toBeTypeOf("function");
    expect(record.useEditorSnapshot).toBeTypeOf("function");
    expect(record.useEditorHotkeys).toBeTypeOf("function");
    expect(record.createCoreDataService).toBe(core.createCoreDataService);
    expect(record.CoreDataService).toBe(core.CoreDataService);
    expect(record.createEmptyDataSources).toBe(core.createEmptyDataSources);
    expect(record.DataSourceCommandErrorCode).toBe(core.DataSourceCommandErrorCode);
    expect(record.createCreateDataConnectionCommand).toBe(core.createCreateDataConnectionCommand);
    expect(record.createUpdateDataConnectionCommand).toBe(core.createUpdateDataConnectionCommand);
    expect(record.createDuplicateDataConnectionCommand).toBe(
      core.createDuplicateDataConnectionCommand,
    );
    expect(record.createDeleteDataConnectionCommand).toBe(core.createDeleteDataConnectionCommand);
    expect(record.createSaveDataDeviceEndpointCommand).toBe(
      core.createSaveDataDeviceEndpointCommand,
    );
    expect(record.createSetNodeDeviceBindingCommand).toBe(core.createSetNodeDeviceBindingCommand);
    expect(record.createClearNodeDeviceBindingCommand).toBe(
      core.createClearNodeDeviceBindingCommand,
    );
    expect(record.projectDataSourceRuntimeValues).toBe(core.projectDataSourceRuntimeValues);
    expect(record.deviceRealtimeToCatalogProperties).toBe(core.deviceRealtimeToCatalogProperties);
    expect(record.collectBoundDataConnectionIds).toBe(core.collectBoundDataConnectionIds);
    expect(record.buildDataSourcesWorkspaceModel).toBe(core.buildDataSourcesWorkspaceModel);
    expect(record.setMaterialDragPayload).toBeTypeOf("function");
    expect(record.getMaterialDragPayload).toBeTypeOf("function");
    expect(record.MATERIAL_DND_MIME_TYPE).toBeTypeOf("string");
    expect(record.createBuiltinMaterials).toBeTypeOf("function");
    expect(record.resolveReactEditorMaterials).toBeTypeOf("function");
    expect(record.MaterialMergeStrategy).toBeTypeOf("object");
    expect(record.createTopologyConnectionCommand).toBeTypeOf("function");
    expect(record.createReconnectTopologyConnectionCommand).toBeTypeOf("function");
    expect(record.createRerouteConnectionCommand).toBeTypeOf("function");
    expect(record.CanvasUnderlayKind).toBe(core.CanvasUnderlayKind);
    expect(record.resolveUnderlayWorldSize).toBe(core.resolveUnderlayWorldSize);
    expect(record.createSetCanvasUnderlayCommand).toBe(core.createSetCanvasUnderlayCommand);
    expect(record.createRemoveCanvasUnderlayCommand).toBe(core.createRemoveCanvasUnderlayCommand);
    expect(record.createUpdateCanvasUnderlayCommand).toBe(core.createUpdateCanvasUnderlayCommand);
    expect(record.UNDERLAY_DATA_URL_WARNING_BYTES).toBe(core.UNDERLAY_DATA_URL_WARNING_BYTES);
    expect(record.UnderlayRendererErrorCode).toBe(core.UnderlayRendererErrorCode);
    expect(record.UnderlayRendererError).toBe(core.UnderlayRendererError);
    expect(record.isUnderlayRendererError).toBe(core.isUnderlayRendererError);

    const forbidden = [
      "EditorShell",
      "createEditorStore",
      "useEditorStore",
      "DEFAULT_EDITOR_STORE_ID",
      "EditorControllerContext",
      "ApplyDocumentHistoryPolicy",
      "ApplyDocumentHistoryPolicyType",
      "EditorDocumentChangeMeta",
      "applyDocument",
      "initialHeadlessState",
      "HeadlessState",
      "registerEditorControllerStageCancel",
      "cancelEditorControllerStagePreview",
      "useGeometryDraft",
      "useRuntimeRuleDraft",
      "createRuntimeHttpDatasetConnector",
      "RuntimeHttpDatasetMethod",
      "RuntimeHttpDatasetMappingMode",
    ];
    for (const key of forbidden) {
      expect(record[key]).toBeUndefined();
    }
  });

  it("React package source 不导入 Vue、Pinia 或 Vue 壳层包", () => {
    const srcDir = `${process.cwd()}/src`;
    const files = collectSourceFiles(srcDir);
    const forbiddenImportPattern = /from\s+["'](?:vue|pinia|@ek-aiot\/2d-editor)["']/;

    const offenders = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return forbiddenImportPattern.test(text);
    });

    expect(offenders).toEqual([]);
  });

  it("root types 使用判别式 document event，production source 不保留 legacy shell contract", () => {
    const srcDir = `${process.cwd()}/src`;
    const indexSource = readFileSync(`${srcDir}/index.ts`, "utf8");
    const productionSource = collectSourceFiles(srcDir)
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");

    expect(indexSource).toContain(
      'export type { DocumentChangeEvent } from "@ek-aiot/2d-editor-core"',
    );
    for (const legacySymbol of [
      "EditorDocumentChangeMeta",
      "ApplyDocumentHistoryPolicy",
      "initialHeadlessState",
    ]) {
      expect(productionSource).not.toContain(legacySymbol);
    }
  });
});
