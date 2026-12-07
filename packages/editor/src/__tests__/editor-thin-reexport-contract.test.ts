import { describe, expect, it } from "vitest";

import * as core from "@ek-aiot/2d-editor-core";

import * as createStageModule from "../canvas/createStage";
import * as httpPollingConnector from "../runtime/connectors/httpPolling";
import * as webSocketConnector from "../runtime/connectors/webSocket";
import * as protocolV1 from "../runtime/protocolV1";
import * as protocolV1Client from "../runtime/protocolV1Client";
import * as requiredBindingKeys from "../runtime/requiredBindingKeys";
import * as interactionTypes from "../types/interaction";
import * as schemaTypes from "../types/schema";
import * as domUtils from "../utils/dom";
import * as editorDocumentCodec from "../utils/editorDocumentCodec";
import * as nodeTypes from "../utils/nodeTypes";
import * as renderUtils from "../utils/render";

describe("editor thin re-export contract", () => {
  it("createStage/runtime/types/utils 路径导出与 core 保持同一实现源", () => {
    expect(createStageModule.createStage).toBe(core.createStage);

    expect(protocolV1.BINDING_VALUES_PROTOCOL_V1).toBe(core.BINDING_VALUES_PROTOCOL_V1);
    expect(protocolV1.parseBindingValuesServerMessageV1).toBe(
      core.parseBindingValuesServerMessageV1,
    );
    expect(protocolV1.reduceBindingValuesByServerMessageV1).toBe(
      core.reduceBindingValuesByServerMessageV1,
    );
    expect(protocolV1Client.stringifyBindingValuesClientMessageV1).toBe(
      core.stringifyBindingValuesClientMessageV1,
    );
    expect(httpPollingConnector.createHttpPollingBindingValuesConnector).toBe(
      core.createHttpPollingBindingValuesConnector,
    );
    expect(webSocketConnector.createWebSocketBindingValuesConnector).toBe(
      core.createWebSocketBindingValuesConnector,
    );
    expect(requiredBindingKeys.collectRequiredBindingKeys).toBe(core.collectRequiredBindingKeys);

    expect(interactionTypes.EditorMode).toBe(core.EditorMode);
    expect(interactionTypes.EditorLayout).toBe(core.EditorLayout);
    expect(interactionTypes.EditorTool).toBe(core.EditorTool);
    expect(schemaTypes.CanvasSizeMode).toBe(core.CanvasSizeMode);
    expect(schemaTypes.CanvasUnderlayKind).toBe(core.CanvasUnderlayKind);
    expect(schemaTypes.MaterialCategory).toBe(core.MaterialCategory);
    expect(schemaTypes.EditorSchemaVersion).toBe(core.EditorSchemaVersion);

    expect(editorDocumentCodec.parseEditorDocumentJson).toBe(core.parseEditorDocumentJson);
    expect(nodeTypes.MULTI_LINE_TEXT_TYPE).toBe(core.MULTI_LINE_TEXT_TYPE);
    expect(nodeTypes.SINGLE_LINE_TEXT_TYPE).toBe(core.SINGLE_LINE_TEXT_TYPE);
    expect(nodeTypes.isSingleLineTextType).toBe(core.isSingleLineTextType);
    expect(nodeTypes.isTextNodeType).toBe(core.isTextNodeType);
    expect(nodeTypes.normalizeTextForNodeType).toBe(core.normalizeTextForNodeType);
    expect(renderUtils.MIN_NODE_SIZE).toBe(core.MIN_NODE_SIZE);
    expect(renderUtils.fallbackRenderTypeForNodeType).toBe(core.fallbackRenderTypeForNodeType);
    expect(renderUtils.requiresMaterialDefinition).toBe(core.requiresMaterialDefinition);
    expect(renderUtils.shouldKeepRatioForRenderType).toBe(core.shouldKeepRatioForRenderType);
    expect(domUtils.isEditableTarget).toBe(core.isEditableTarget);
  });
});
