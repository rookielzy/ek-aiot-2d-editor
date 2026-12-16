import { describe, expect, it } from "vitest";

import * as core from "@ek-aiot/2d-editor-core";

import * as editorIndex from "../index";
import type {
  ConnectionPortCatalog,
  ConnectionPortEditIntent,
  ConnectionPortPlacementProposal,
  ConnectionRerouteRequestPayload,
  ConnectionRouteWaypointsCommitPayload,
  CreateStageOptions,
  CreateTopologyConnectionCommitPayload,
  DataCredentialDescriptor,
  DataRequestExecutor,
  EditorShellDataService,
  TopologyReconnectCommitPayload,
} from "../index";
import * as requiredBindingKeys from "../runtime/requiredBindingKeys";

describe("editor index export parity", () => {
  it("exposes canonical topology stage intents to hosts", () => {
    const observed: Array<
      | CreateTopologyConnectionCommitPayload
      | TopologyReconnectCommitPayload
      | ConnectionRouteWaypointsCommitPayload
      | ConnectionRerouteRequestPayload
    > = [];
    const options: CreateStageOptions = {
      onTopologyConnectionCreateCommit: (payload) => observed.push(payload),
      onTopologyReconnectCommit: (payload) => observed.push(payload),
      onConnectionRouteWaypointsCommit: (payload) => observed.push(payload),
      onConnectionRerouteRequest: (payload) => observed.push(payload),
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
    expect(editorIndex.createAddInstanceConnectionPortCommand).toBe(
      core.createAddInstanceConnectionPortCommand,
    );
    expect(editorIndex.createUpdateInstanceConnectionPortCommand).toBe(
      core.createUpdateInstanceConnectionPortCommand,
    );
    expect(editorIndex.createDeleteInstanceConnectionPortCommand).toBe(
      core.createDeleteInstanceConnectionPortCommand,
    );
    expect(editorIndex.resolveConnectionPortCatalog(catalog)).toEqual(
      core.resolveConnectionPortCatalog(catalog),
    );
  });

  it("exposes data source runtime types and core single-source helpers", () => {
    const credentials: DataCredentialDescriptor[] = [
      { ref: "cred-1", label: "Token", available: true },
    ];
    const executor: DataRequestExecutor = async () => ({ status: 200, body: "[]" });
    const facet: EditorShellDataService | null = null;
    expect(credentials).toHaveLength(1);
    expect(executor).toBeTypeOf("function");
    expect(facet).toBeNull();

    expect(editorIndex.EditorShell).toBeDefined();
    expect(editorIndex.createEditorStore).toBeTypeOf("function");
    expect(editorIndex.DEFAULT_EDITOR_STORE_ID).toBeDefined();
    expect(editorIndex.EditorLocale).toBeDefined();
    expect(editorIndex.EditorThemeMode).toBeDefined();
    expect(editorIndex.MaterialMergeStrategy).toBeDefined();
    expect("checkpointHistory" in editorIndex).toBe(false);
    expect("applyDocument" in editorIndex).toBe(false);
    expect("createRuntimeHttpDatasetConnector" in editorIndex).toBe(false);
    expect("parseBindingValuesServerMessageV1" in editorIndex).toBe(false);

    expect(editorIndex.collectRequiredBindingKeys).toBe(
      requiredBindingKeys.collectRequiredBindingKeys,
    );
    expect(editorIndex.collectRequiredBindingKeys).toBe(core.collectRequiredBindingKeys);
    expect(editorIndex.createStage).toBe(core.createStage);
    expect(editorIndex.createPromoteVisualConnectionCommand).toBe(
      core.createPromoteVisualConnectionCommand,
    );
    expect(editorIndex.createDefaultConnectionPortCatalog).toBe(
      core.createDefaultConnectionPortCatalog,
    );
    expect(editorIndex.resolveConnectionPortCatalog).toBe(core.resolveConnectionPortCatalog);
    expect(editorIndex.isInstanceConnectionPortEditableNode).toBe(
      core.isInstanceConnectionPortEditableNode,
    );
    expect(editorIndex.createTopologyBranchCommand).toBe(core.createTopologyBranchCommand);
    expect(editorIndex.createTopologyConnectionCommand).toBe(core.createTopologyConnectionCommand);
    expect(editorIndex.createReconnectTopologyConnectionCommand).toBe(
      core.createReconnectTopologyConnectionCommand,
    );
    expect(editorIndex.createRerouteConnectionCommand).toBe(core.createRerouteConnectionCommand);
    expect(editorIndex.classifyTopologyConnectionPort).toBe(core.classifyTopologyConnectionPort);
    expect(editorIndex.FIRST_ENABLED_CONNECTION_CATEGORY).toBe("process-piping");

    expect(editorIndex.CoreDataService).toBe(core.CoreDataService);
    expect(editorIndex.createCoreDataService).toBe(core.createCoreDataService);
    expect(editorIndex.createEmptyDataSources).toBe(core.createEmptyDataSources);
    expect(editorIndex.projectDataSourceRuntimeValues).toBe(core.projectDataSourceRuntimeValues);
    expect(editorIndex.collectBoundDataConnectionIds).toBe(core.collectBoundDataConnectionIds);
    expect(editorIndex.deviceRealtimeToCatalogProperties).toBe(
      core.deviceRealtimeToCatalogProperties,
    );
    expect(editorIndex.createCreateDataConnectionCommand).toBe(
      core.createCreateDataConnectionCommand,
    );
    expect(editorIndex.createUpdateDataConnectionCommand).toBe(
      core.createUpdateDataConnectionCommand,
    );
    expect(editorIndex.createDuplicateDataConnectionCommand).toBe(
      core.createDuplicateDataConnectionCommand,
    );
    expect(editorIndex.createDeleteDataConnectionCommand).toBe(
      core.createDeleteDataConnectionCommand,
    );
    expect(editorIndex.createSaveDataDeviceEndpointCommand).toBe(
      core.createSaveDataDeviceEndpointCommand,
    );
    expect(editorIndex.createSetNodeDeviceBindingCommand).toBe(
      core.createSetNodeDeviceBindingCommand,
    );
    expect(editorIndex.createClearNodeDeviceBindingCommand).toBe(
      core.createClearNodeDeviceBindingCommand,
    );
    expect(editorIndex.DataSourceCommandErrorCode).toBe(core.DataSourceCommandErrorCode);
    expect(editorIndex.DATA_DEVICE_ENDPOINT_KINDS).toBe(core.DATA_DEVICE_ENDPOINT_KINDS);

    expect(editorIndex.CanvasUnderlayKind).toBe(core.CanvasUnderlayKind);
    expect(editorIndex.resolveUnderlayWorldSize).toBe(core.resolveUnderlayWorldSize);
    expect(editorIndex.createSetCanvasUnderlayCommand).toBe(core.createSetCanvasUnderlayCommand);
    expect(editorIndex.createRemoveCanvasUnderlayCommand).toBe(
      core.createRemoveCanvasUnderlayCommand,
    );
    expect(editorIndex.createUpdateCanvasUnderlayCommand).toBe(
      core.createUpdateCanvasUnderlayCommand,
    );
    expect(editorIndex.UNDERLAY_DATA_URL_WARNING_BYTES).toBe(core.UNDERLAY_DATA_URL_WARNING_BYTES);
    expect(editorIndex.UnderlayRendererErrorCode).toBe(core.UnderlayRendererErrorCode);
    expect(editorIndex.UnderlayRendererError).toBe(core.UnderlayRendererError);
    expect(editorIndex.isUnderlayRendererError).toBe(core.isUnderlayRendererError);
  });
});
