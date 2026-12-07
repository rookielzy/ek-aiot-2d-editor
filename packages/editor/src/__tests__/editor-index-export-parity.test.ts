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
  TopologyReconnectCommitPayload,
} from "../index";
import * as protocolV1 from "../runtime/protocolV1";
import * as protocolV1Client from "../runtime/protocolV1Client";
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

  it("保留 editor 壳层导出并确保 runtime 导出与 core 单源一致", () => {
    expect(editorIndex.EditorShell).toBeDefined();
    expect(editorIndex.createEditorStore).toBeTypeOf("function");
    expect(editorIndex.DEFAULT_EDITOR_STORE_ID).toBeDefined();
    expect(editorIndex.EditorLocale).toBeDefined();
    expect(editorIndex.EditorThemeMode).toBeDefined();
    expect(editorIndex.MaterialMergeStrategy).toBeDefined();
    expect("checkpointHistory" in editorIndex).toBe(false);
    expect("applyDocument" in editorIndex).toBe(false);

    expect(editorIndex.parseBindingValuesServerMessageV1).toBe(
      protocolV1.parseBindingValuesServerMessageV1,
    );
    expect(editorIndex.reduceBindingValuesByServerMessageV1).toBe(
      protocolV1.reduceBindingValuesByServerMessageV1,
    );
    expect(editorIndex.stringifyBindingValuesClientMessageV1).toBe(
      protocolV1Client.stringifyBindingValuesClientMessageV1,
    );
    expect(editorIndex.collectRequiredBindingKeys).toBe(
      requiredBindingKeys.collectRequiredBindingKeys,
    );
    expect(editorIndex.createRuntimeHttpDatasetConnector).toBe(
      core.createRuntimeHttpDatasetConnector,
    );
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
    expect(editorIndex.mapRuntimeDatasetResponse).toBe(core.mapRuntimeDatasetResponse);
    expect(editorIndex.buildRuntimeDatasetFetchRequest).toBe(core.buildRuntimeDatasetFetchRequest);
    expect(editorIndex.createTopologyBranchCommand).toBe(core.createTopologyBranchCommand);
    expect(editorIndex.createTopologyConnectionCommand).toBe(core.createTopologyConnectionCommand);
    expect(editorIndex.createReconnectTopologyConnectionCommand).toBe(
      core.createReconnectTopologyConnectionCommand,
    );
    expect(editorIndex.createRerouteConnectionCommand).toBe(core.createRerouteConnectionCommand);
    expect(editorIndex.classifyTopologyConnectionPort).toBe(core.classifyTopologyConnectionPort);
    expect(editorIndex.FIRST_ENABLED_CONNECTION_CATEGORY).toBe("process-piping");

    expect(editorIndex.parseBindingValuesServerMessageV1).toBe(
      core.parseBindingValuesServerMessageV1,
    );
    expect(editorIndex.reduceBindingValuesByServerMessageV1).toBe(
      core.reduceBindingValuesByServerMessageV1,
    );
    expect(editorIndex.stringifyBindingValuesClientMessageV1).toBe(
      core.stringifyBindingValuesClientMessageV1,
    );
    expect(editorIndex.collectRequiredBindingKeys).toBe(core.collectRequiredBindingKeys);
    expect(editorIndex.createRuntimeHttpDatasetConnector).toBe(
      core.createRuntimeHttpDatasetConnector,
    );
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
