export * from "../commands";
export type { SequenceStep } from "../types/scenario";
export { planSequence, sequenceFrames } from "../runtime/sequence";
export {
  connectionPortAngleToOutward,
  connectionPortOutwardToAngle,
  connectionPortPercentToPosition,
  connectionPortPositionToPercent,
  deriveInitialConnectionPortOutward,
  projectConnectionPortPose,
  unprojectConnectionPortPosition,
} from "../geometry/connectionPortProjection";
export type {
  ConnectionPortNodeTransform,
  ConnectionPortProjectionInput,
  ConnectionPortWorldPose,
} from "../geometry/connectionPortProjection";
export {
  CONNECTION_ROUTER_GEOMETRY_EPSILON,
  DEFAULT_CONNECTION_ROUTE_CLEARANCE,
  DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
  ConnectionRouteMode,
  connectionRouter,
} from "../geometry/connectionRouter";
export type {
  ConnectionRouteBounds,
  ConnectionRouteCrossing,
  ConnectionRouteDiagnostics,
  ConnectionRouteEndpoint,
  ConnectionRouteError,
  ConnectionRouteErrorDetails,
  ConnectionRouteFailure,
  ConnectionRouteHardObstacle,
  ConnectionRouteInput,
  ConnectionRouteResult,
  ConnectionRouteSoftRoute,
  ConnectionRouteSuccess,
  ConnectionRouteWaypoint,
  ConnectionRouter,
  ConnectionRoutingOptions,
} from "../geometry/connectionRouter";

export { createHeadlessEditor } from "./editor";
export type {
  CreateHeadlessEditorOptions,
  HeadlessEditor,
  HeadlessEditorDocumentChangeListener,
  HeadlessEditorListener,
  HeadlessEditorListenerError,
  HeadlessEditorListenerErrorObserver,
  HeadlessEditorMutationOperation,
  HeadlessEditorSnapshot,
} from "./editor";

export { selectClipboardSubgraph, createReuseSequenceCommand } from "./clipboard";
export type { ClipboardSubgraph, CopySelectedNodesResult } from "./clipboard";
export type {
  CreateHeadlessSessionOptions,
  HeadlessSessionClipboardSnapshot,
  HeadlessSessionSnapshot,
} from "./state";

export {
  selectCanPaste,
  selectCanRedo,
  selectCanUndo,
  selectHeadlessCapabilities,
  selectSelectionCount,
} from "./selectors";
export type { HeadlessCapabilities, HeadlessDocumentCapabilityProjection } from "./selectors";

export {
  createWindowHotkeysController,
  dispatchHeadlessHotkey,
  hasWindowTextSelection,
  resolveHeadlessHotkey,
} from "./hotkeys";
export type {
  CreateWindowHotkeysControllerOptions,
  DispatchHeadlessHotkeyOptions,
  DispatchHeadlessHotkeyResult,
  HeadlessHotkeyAction,
  HeadlessHotkeyCapabilities,
  HeadlessHotkeyEvent,
  ResolveHeadlessHotkeyOptions,
  ResolvedHeadlessHotkey,
  WindowHotkeysController,
} from "./hotkeys";

export { createPathSampler } from "../runtime/pathTravel";
