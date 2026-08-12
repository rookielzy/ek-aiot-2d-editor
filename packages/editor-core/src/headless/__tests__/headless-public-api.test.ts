import { describe, expect, it } from "vitest";

import { CONTENT_COMMAND_FACTORY_NAMES } from "../../commands/__tests__/content-command.fixtures";
import { SPATIAL_COMMAND_FACTORY_NAMES } from "../../commands/__tests__/spatial-command.fixtures";
import * as core from "../../index";
import * as headless from "../index";
import type {
  CommandManager as RootCommandManager,
  CreateHeadlessEditorOptions as RootCreateHeadlessEditorOptions,
  HeadlessEditor as RootHeadlessEditor,
  HeadlessEditorSnapshot as RootHeadlessEditorSnapshot,
  HeadlessSessionSnapshot as RootHeadlessSessionSnapshot,
} from "../../index";
import type {
  CommandManager as HeadlessCommandManager,
  CreateHeadlessEditorOptions as HeadlessCreateHeadlessEditorOptions,
  HeadlessEditor as HeadlessEditorContract,
  HeadlessEditorSnapshot as HeadlessEditorSnapshotContract,
  HeadlessSessionSnapshot as HeadlessSessionSnapshotContract,
} from "../index";
// @ts-expect-error legacy writable state is not exported from the package root
import type { HeadlessState as RootLeakedHeadlessState } from "../../index";
// @ts-expect-error legacy writable state is not exported from headless
import type { HeadlessState as HeadlessLeakedHeadlessState } from "../index";
// @ts-expect-error writable document adapters are not exported from the package root
import type { HeadlessDocumentWritableState as RootLeakedWritableDocument } from "../../index";
// @ts-expect-error writable document adapters are not exported from headless
import type { HeadlessDocumentWritableState as HeadlessLeakedWritableDocument } from "../index";
// @ts-expect-error legacy history backing is not exported from the package root
import type { HeadlessHistoryState as RootLeakedHistoryState } from "../../index";
// @ts-expect-error legacy history backing is not exported from headless
import type { HeadlessHistoryState as HeadlessLeakedHistoryState } from "../index";
// @ts-expect-error command history internals are not exported from headless
import type { CommandHistoryLedger as HeadlessLeakedCommandHistoryLedger } from "../index";
// @ts-expect-error command executors are not exported from headless
import type { InternalDocumentCommandExecutor as HeadlessLeakedCommandExecutor } from "../index";

type AssertPublicTypeSurface = [
  RootCommandManager,
  HeadlessCommandManager,
  RootCreateHeadlessEditorOptions,
  HeadlessCreateHeadlessEditorOptions,
  RootHeadlessEditor,
  HeadlessEditorContract,
  RootHeadlessEditorSnapshot,
  HeadlessEditorSnapshotContract,
  RootHeadlessSessionSnapshot,
  HeadlessSessionSnapshotContract,
];
void (undefined as unknown as AssertPublicTypeSurface);

type AssertLegacyTypesStayPrivate = [
  RootLeakedHeadlessState,
  HeadlessLeakedHeadlessState,
  RootLeakedWritableDocument,
  HeadlessLeakedWritableDocument,
  RootLeakedHistoryState,
  HeadlessLeakedHistoryState,
  HeadlessLeakedCommandHistoryLedger,
  HeadlessLeakedCommandExecutor,
];
void (undefined as unknown as AssertLegacyTypesStayPrivate);

function assertReadonlyPublicSnapshots(
  rootSnapshot: RootHeadlessEditorSnapshot,
  headlessSnapshot: HeadlessEditorSnapshotContract,
): void {
  // @ts-expect-error combined snapshot revision is readonly
  rootSnapshot.revision = 1;
  // @ts-expect-error canonical document collections are readonly
  rootSnapshot.document.nodes = [];
  // @ts-expect-error transient session selection is readonly
  headlessSnapshot.session.selectedNodeIds = [];
  // @ts-expect-error clipboard projection is readonly
  headlessSnapshot.session.clipboard.nodes = [];
}
void assertReadonlyPublicSnapshots;

const PUBLIC_RUNTIME_NAMES = [
  "CommandManager",
  "createHeadlessEditor",
  "createDefaultCanvasConfig",
  "projectConnectionPortPose",
  "resolveHeadlessHotkey",
  "dispatchHeadlessHotkey",
  "createWindowHotkeysController",
  "hasWindowTextSelection",
  "selectCanUndo",
  "selectCanRedo",
  "selectCanPaste",
  "selectHeadlessCapabilities",
  "selectSelectionCount",
  ...CONTENT_COMMAND_FACTORY_NAMES,
  ...SPATIAL_COMMAND_FACTORY_NAMES,
] as const;

const LEGACY_FORBIDDEN_RUNTIME_NAMES = [
  "HeadlessState",
  "createHeadlessState",
  "createDefaultClipboardState",
  "createDefaultHistoryState",
  "applyHeadlessDocument",
  "exportHeadlessDocument",
  "captureHistoryCheckpoint",
  "checkpointHistory",
  "clearHistory",
  "undoHistory",
  "redoHistory",
  "resetHistoryMergeMeta",
  "HISTORY_MAX",
  "MERGE_WINDOW_MS",
  "setMaterials",
  "clearSelection",
  "setSelectedNodeIds",
  "setActiveTool",
  "setCanvasBackgroundColor",
  "setCanvasFixedSize",
  "setCanvasSizeMode",
  "setGridColor",
  "setGridEnabled",
  "setGridOpacity",
  "setGridSize",
  "setGridStrokeWidth",
  "setSnappingEnabled",
  "setSnappingThresholdPx",
  "addNodeFromMaterial",
  "createNodeFromMaterial",
  "createDefaultDataBindingItem",
  "patchNodeDeviceInfo",
  "patchNodeText",
  "addNodeDataBinding",
  "patchNodeDataBinding",
  "removeNodeDataBinding",
  "addNodeVisualRule",
  "patchNodeVisualRule",
  "removeNodeVisualRule",
  "addRuntimeHttpDataset",
  "createDefaultRuntimeHttpDataset",
  "duplicateRuntimeHttpDataset",
  "patchRuntimeHttpDataset",
  "removeRuntimeHttpDataset",
  "reorderRuntimeHttpDataset",
  "setRuntimeHttpDatasetEnabled",
  "patchNodesVisual",
  "nudgeSelectedNodes",
  "setSelectedNodesVisible",
  "alignSelectedNodes",
  "distributeSelectedNodes",
  "matchSelectedSizes",
  "applyLayerPatches",
  "applyLayerReorder",
  "applyLayerStepMove",
  "bringSelectedForward",
  "bringSelectedToFront",
  "sendSelectedBackward",
  "sendSelectedToBack",
  "addPipeFromWorldPoints",
  "normalizePipeWorldPoints",
  "patchPipeFromWorldPoints",
  "patchPipeGeometryStyle",
  "copySelectedNodes",
  "pasteClipboard",
  "deleteSelectedNodes",
  "executeHeadlessHotkeyAction",
  "resolveHotkeyCapabilitiesFromState",
] as const;

describe("headless public api", () => {
  it("从 root 与 headless 公开 Manager、facade、commands、selectors 与 port hotkeys", () => {
    for (const name of PUBLIC_RUNTIME_NAMES) {
      expect(core[name]).toBeTypeOf("function");
      expect(headless[name]).toBeTypeOf("function");
    }
  });

  it("从 root 与 headless 同时移除 legacy writable surface", () => {
    for (const name of LEGACY_FORBIDDEN_RUNTIME_NAMES) {
      expect(core).not.toHaveProperty(name);
      expect(headless).not.toHaveProperty(name);
    }
  });

  it("继续隐藏 command internals", () => {
    const internalNames = [
      "CommandIssuer",
      "CommandExecutor",
      "CommandHistoryLedger",
      "DocumentCommandHistoryEntry",
      "DocumentCommandOutcome",
      "ResolvedDocumentCommand",
      "prepareDocumentReplacement",
      "assignDocumentReplacement",
      "resolveNodesWithAddedMaterial",
      "resolveNodesWithText",
      "resolveNodesWithDeviceInfo",
      "resolveNodesWithAddedDataBinding",
      "resolveNodesWithUpdatedVisualRule",
      "projectPasteNodesIntent",
      "resolveNodesWithPastedNodes",
      "resolveNodesWithDeletedTargets",
    ] as const;

    for (const name of internalNames) {
      expect(core).not.toHaveProperty(name);
      expect(headless).not.toHaveProperty(name);
    }
  });
});
