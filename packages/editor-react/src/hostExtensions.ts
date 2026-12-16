import type {
  DataDeviceRealtimeDeviceState,
  DataNodeDeviceRealtimeState,
  DataNodeDeviceRealtimeSubscriber,
  EditorDocument,
  EditorMode,
  NodeDeviceBinding,
  NodeInstance,
} from "@ek-aiot/2d-editor-core";
import type { EditorControllerActions } from "./controller/editorController";
import type { ReactEditorMessages } from "./i18n/messages";

/** Read-only live telemetry & binding query facet exposed to host extensions and shell refs. */
export type ReactEditorDataServiceFacet = {
  readonly getDeviceRealtime: (
    connectionId: string,
    deviceId: string,
  ) => DataDeviceRealtimeDeviceState;
  readonly getNodeDeviceRealtime: (nodeId: string) => DataNodeDeviceRealtimeState;
  readonly subscribeNodeDeviceRealtime: (
    nodeId: string,
    subscriber: DataNodeDeviceRealtimeSubscriber,
  ) => () => void;
  readonly listNodeDeviceBindings: () => NodeDeviceBinding[];
  readonly findBoundNodeIdsByDevice: (connectionId: string, deviceId: string) => string[];
};

/** Instance-local read context. Run synchronous edits through the live mode guard. */
export type ReactEditorShellContext = {
  readonly edit: <Result>(
    operation: (actions: EditorControllerActions) => Result,
  ) => Result | undefined;
  readonly document: EditorDocument;
  readonly selectedNodeIds: readonly string[];
  readonly selectedNodes: readonly NodeInstance[];
  readonly mode: EditorMode;
  readonly editable: boolean;
  readonly messages: ReactEditorMessages;
  readonly theme: "light" | "dark";
  readonly dataService: ReactEditorDataServiceFacet;
};

export type ReactEditorToolbarAction = {
  readonly id: string;
  readonly label: string | ((context: ReactEditorShellContext) => string);
  /** Defaults to edit mode. Explicitly opt read-only business actions into other modes. */
  readonly modes?: readonly EditorMode[];
  readonly disabled?: boolean | ((context: ReactEditorShellContext) => boolean);
  readonly onInvoke: (context: ReactEditorShellContext) => void;
};

/** Each supplied field is controlled; omitted fields retain responsive shell behavior. */
export type ReactEditorShellPanels = { resources?: boolean; properties?: boolean };
