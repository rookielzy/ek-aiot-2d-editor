import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  MaterialCategory,
  type BindingValues,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { CanvasHostLike } from "./canvas-host-like";
import {
  createStageBridgeCallbacks,
  createStageBridgeState,
  replaceDocumentInBridgeState,
  syncStageFromBridgeState,
} from "./stage-bridge";
import {
  createHttpDatasetRuntimeBindingBridge,
  createHttpRuntimeBindingBridge,
  createWebSocketRuntimeBindingBridge,
} from "./runtime-connectors";

const exampleMaterials: MaterialItem[] = [
  {
    type: "basic_rect",
    name: "Basic Rect",
    category: MaterialCategory.BASIC_SHAPE,
    thumbnail: "/materials/basic-rect.svg",
    defaultVisual: {
      width: 160,
      height: 100,
      renderType: "rect",
    },
  },
];

void exampleMaterials;

const exampleDocument: EditorDocument = {
  schemaVersion: EditorSchemaVersion,
  topologicalConnections: [],
  canvas: {
    sizeMode: "fit",
    fixedSize: { width: 1920, height: 1080 },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  },
  nodes: [
    {
      id: "node-1",
      type: "rect",
      name: "Demo Node",
      visual: {
        x: 120,
        y: 80,
        width: 180,
        height: 110,
        rotation: 0,
        zIndex: 1,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        fill: "#dbeafe",
        stroke: "#1d4ed8",
        strokeWidth: 2,
      },
      businessData: {
        deviceInfo: {
          isBound: false,
        },
        dataBindings: [],
      },
    },
  ],
};

const initialBridgeState = createStageBridgeState({
  document: exampleDocument,
  mode: EditorMode.EDIT,
  tool: EditorTool.SELECT,
});

const replacedBridgeState = replaceDocumentInBridgeState(initialBridgeState, exampleDocument);

const callbacks = createStageBridgeCallbacks({
  setBridgeState(update) {
    const next = update(replacedBridgeState);
    void next;
  },
});

callbacks.onSelectionChange?.(["node-1"]);
callbacks.onToolRequest?.(EditorTool.SELECT);
callbacks.onPipeDrawCommit?.({
  pointsWorld: [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
  ],
});

declare const stageHandle: StageHandle;
syncStageFromBridgeState(stageHandle, null, replacedBridgeState);

const initialValues: BindingValues = {
  "device-1:temp": 24.5,
};

const httpBridge = createHttpRuntimeBindingBridge({
  url: "/api/runtime/bindings",
  initialDocument: exampleDocument,
  onUpdate(values) {
    const merged: BindingValues = {
      ...initialValues,
      ...values,
    };
    void merged;
  },
});

httpBridge.setDocument(exampleDocument);
httpBridge.stop();

const wsBridge = createWebSocketRuntimeBindingBridge({
  url: () => "wss://example.com/runtime",
  initialDocument: exampleDocument,
  onUpdate(values) {
    void values;
  },
});

wsBridge.stop();

const datasetBridge = createHttpDatasetRuntimeBindingBridge({
  initialDocument: {
    ...exampleDocument,
    runtimeDatasets: [
      {
        id: "dataset-1",
        name: "Runtime API",
        enabled: true,
        request: {
          method: "POST",
          url: "https://example.com/runtime/${tenant}",
          query: [],
          headers: [
            { id: "header-1", key: "Authorization", value: "Bearer ${token}", enabled: true },
          ],
          bodyJson: "{}",
          includeRequiredKeys: true,
          requiredKeysParamName: "keys",
          intervalMs: 5000,
          timeoutMs: 3000,
        },
        mapping: { mode: "v1" },
      },
    ],
  },
  variables: { tenant: "acme", token: "runtime-token" },
  onUpdate(values) {
    void values;
  },
});

datasetBridge.setVariables({ tenant: "acme", token: "next-token" });
datasetBridge.stop();

const hostProps = {
  document: exampleDocument,
  uiTheme: DEFAULT_STAGE_UI_THEME,
  uiMessages: DEFAULT_STAGE_UI_MESSAGES,
};

void hostProps;
void CanvasHostLike;
