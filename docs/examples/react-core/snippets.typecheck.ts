import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  MaterialCategory,
  createEmptyDataSources,
  type BindingValues,
  type DataCredentialDescriptor,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { CanvasHostLike } from "./canvas-host-like";
import { createDataSourceRuntimeBridge, createFetchDataRequestExecutor } from "./data-sources";
import {
  createStageBridgeCallbacks,
  createStageBridgeState,
  replaceDocumentInBridgeState,
  syncStageFromBridgeState,
} from "./stage-bridge";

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
  dataSources: createEmptyDataSources(),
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
          isBound: true,
          deviceId: "pump-1",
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

const hostBindingValues: BindingValues = {
  "pump-1:host_override": 24.5,
};

const credentials: readonly DataCredentialDescriptor[] = [
  { ref: "plant-api-key", label: "Plant IoT Key", available: true },
];

const executor = createFetchDataRequestExecutor({
  credentials: {
    "plant-api-key": "local-fixture-key",
  },
});

const dataSourceDocument: EditorDocument = {
  ...exampleDocument,
  dataSources: {
    connections: {
      "conn-1": {
        id: "conn-1",
        name: "Plant IoT",
        baseUrl: "http://127.0.0.1:4310",
        auth: {
          kind: "api-key",
          credentialRef: "plant-api-key",
          headerName: "X-API-Key",
        },
        headers: {},
        timeoutMs: 10_000,
        deviceEndpoints: {
          deviceList: {
            method: "GET",
            readOnly: true,
            path: "/api/devices",
            parameters: [],
          },
          deviceRealtime: {
            method: "GET",
            readOnly: true,
            path: "/api/devices/realtime",
            parameters: [],
          },
        },
      },
    },
    bindings: {
      "node-1": {
        nodeId: "node-1",
        connectionId: "conn-1",
        deviceId: "pump-1",
      },
    },
  },
};

const dataSourceBridge = createDataSourceRuntimeBridge({
  initialDocument: dataSourceDocument,
  executor,
  credentials,
  authRevision: 0,
  hostBindingValues,
  onUpdate(projected) {
    stageHandle.setBindingValues(
      projected.bindingValues,
      projected.nodeBindingValues,
      projected.nodeEnumLabels,
    );
  },
});

dataSourceBridge.start();
dataSourceBridge.setDocument(dataSourceDocument);
dataSourceBridge.setHostBindingValues(hostBindingValues);
dataSourceBridge.setAuthRevision(1);
dataSourceBridge.stop();
dataSourceBridge.dispose();

const hostProps = {
  document: exampleDocument,
  uiTheme: DEFAULT_STAGE_UI_THEME,
  uiMessages: DEFAULT_STAGE_UI_MESSAGES,
};

void hostProps;
void CanvasHostLike;
