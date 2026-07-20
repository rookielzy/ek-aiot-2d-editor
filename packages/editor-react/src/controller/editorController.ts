import {
  EditorMode,
  createHeadlessEditor,
  type BindingValues,
  type CommandManagerLifecycleResult,
  type CommandManagerNavigationResult,
  type CommandManagerResetOptions,
  type CopySelectedNodesResult,
  type CreateHeadlessSessionOptions,
  type DeepReadonly,
  type DocumentChangeEvent,
  type DocumentCommand,
  type DocumentCommandExecutionResult,
  type EditorDocument,
  type EditorTool,
  type HeadlessEditorSnapshot,
  type HeadlessHotkeyAction,
  type JsonValue,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

export type EditorControllerListener = () => void;
export type EditorControllerDocumentChangeListener = (event: DocumentChangeEvent) => void;

type ReadonlyNode = DeepReadonly<NodeInstance>;
type ReadonlyMaterial = DeepReadonly<MaterialItem>;
type ReadonlyBindingValues = DeepReadonly<BindingValues>;

export type EditorControllerStageProjection = {
  readonly canvas: HeadlessEditorSnapshot["document"]["canvas"];
  readonly nodes: HeadlessEditorSnapshot["document"]["nodes"];
  readonly selectedNodeIds: HeadlessEditorSnapshot["session"]["selectedNodeIds"];
  readonly activeTool: HeadlessEditorSnapshot["session"]["activeTool"];
  readonly snapping: HeadlessEditorSnapshot["session"]["snapping"];
  readonly materials: HeadlessEditorSnapshot["session"]["materials"];
};

export type EditorControllerSnapshot = {
  readonly revision: number;
  readonly documentRevision: number;
  readonly document: HeadlessEditorSnapshot["document"];
  readonly session: HeadlessEditorSnapshot["session"];
  readonly mode: EditorMode;
  readonly bindingValues: ReadonlyBindingValues;
  readonly materials: HeadlessEditorSnapshot["session"]["materials"];
  readonly capabilities: HeadlessEditorSnapshot["capabilities"];
  readonly selectedNodeIds: HeadlessEditorSnapshot["session"]["selectedNodeIds"];
  readonly selectedNodes: readonly ReadonlyNode[];
  readonly singleSelectedNode: ReadonlyNode | null;
  readonly singleSelectedMaterial: ReadonlyMaterial | null;
  readonly stageProjection: EditorControllerStageProjection;
};

export type CreateEditorControllerOptions = {
  readonly initialDocument?: EditorDocument;
  readonly initialSession?: CreateHeadlessSessionOptions;
  readonly initialMode?: EditorMode;
  readonly initialBindingValues?: BindingValues;
};

export type EditorControllerActions = {
  execute: <TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
  ) => DocumentCommandExecutionResult<TOutput>;
  undo: () => CommandManagerNavigationResult;
  redo: () => CommandManagerNavigationResult;
  resetDocument: (
    document: EditorDocument,
    options: CommandManagerResetOptions,
  ) => CommandManagerLifecycleResult;
  breakMerge: () => void;
  setSelectedNodeIds: (nodeIds: readonly string[]) => boolean;
  clearSelection: () => boolean;
  setActiveTool: (tool: EditorTool) => boolean;
  setSnappingEnabled: (enabled: boolean) => boolean;
  setSnappingThresholdPx: (thresholdPx: number) => boolean;
  copySelectedNodes: () => CopySelectedNodesResult;
  pasteClipboard: () => ReturnType<ReturnType<typeof createHeadlessEditor>["pasteClipboard"]>;
  dispatchHotkeyAction: (action: HeadlessHotkeyAction) => void;
};

export type EditorController = {
  subscribe: (listener: EditorControllerListener) => () => void;
  subscribeDocumentChanges: (listener: EditorControllerDocumentChangeListener) => () => void;
  getSnapshot: () => EditorControllerSnapshot;
  exportDocument: () => EditorDocument;
  setMode: (mode: EditorMode) => boolean;
  setBindingValues: (values: BindingValues) => boolean;
  setMaterials: (materials: readonly DeepReadonly<MaterialItem>[]) => boolean;
  actions: EditorControllerActions;
};

function normalizeMode(mode: EditorMode | undefined): EditorMode {
  if (mode === EditorMode.EDIT || mode === EditorMode.PREVIEW || mode === EditorMode.DISPLAY) {
    return mode;
  }
  return EditorMode.EDIT;
}

function cloneBindingValues(values: BindingValues | undefined): ReadonlyBindingValues {
  return Object.freeze({ ...(values ?? {}) });
}

function areBindingValuesEqual(left: ReadonlyBindingValues, right: ReadonlyBindingValues): boolean {
  if (left === right) return true;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(right, key) && Object.is(left[key], right[key]),
  );
}

function buildSnapshot(
  revision: number,
  facadeSnapshot: HeadlessEditorSnapshot,
  mode: EditorMode,
  bindingValues: ReadonlyBindingValues,
): EditorControllerSnapshot {
  const nodeById = new Map<string, ReadonlyNode>();
  for (const node of facadeSnapshot.document.nodes) nodeById.set(node.id, node);

  const selectedNodes: ReadonlyNode[] = [];
  for (const id of facadeSnapshot.session.selectedNodeIds) {
    const node = nodeById.get(id);
    if (node) selectedNodes.push(node);
  }
  Object.freeze(selectedNodes);

  const singleSelectedNode = selectedNodes.length === 1 ? (selectedNodes[0] ?? null) : null;
  const materials = facadeSnapshot.session.materials;
  const singleSelectedMaterial = singleSelectedNode
    ? (materials.find((material) => material.type === singleSelectedNode.type) ?? null)
    : null;
  const stageProjection: EditorControllerStageProjection = Object.freeze({
    canvas: facadeSnapshot.document.canvas,
    nodes: facadeSnapshot.document.nodes,
    selectedNodeIds: facadeSnapshot.session.selectedNodeIds,
    activeTool: facadeSnapshot.session.activeTool,
    snapping: facadeSnapshot.session.snapping,
    materials,
  });

  return Object.freeze({
    revision,
    documentRevision: facadeSnapshot.documentRevision,
    document: facadeSnapshot.document,
    session: facadeSnapshot.session,
    mode,
    bindingValues,
    materials,
    capabilities: facadeSnapshot.capabilities,
    selectedNodeIds: facadeSnapshot.session.selectedNodeIds,
    selectedNodes,
    singleSelectedNode,
    singleSelectedMaterial,
    stageProjection,
  });
}

export function createEditorController(
  options: CreateEditorControllerOptions = {},
): EditorController {
  const facade = createHeadlessEditor({
    ...(options.initialDocument === undefined ? {} : { initialDocument: options.initialDocument }),
    ...(options.initialSession === undefined ? {} : { initialSession: options.initialSession }),
  });
  let mode = normalizeMode(options.initialMode);
  let bindingValues = cloneBindingValues(options.initialBindingValues);
  let revision = 0;
  let pendingDocumentEvent: DocumentChangeEvent | null = null;
  let cachedSnapshot = buildSnapshot(revision, facade.getSnapshot(), mode, bindingValues);

  const snapshotListeners = new Set<EditorControllerListener>();
  const documentListeners = new Set<EditorControllerDocumentChangeListener>();

  function notifySnapshotListeners(listeners: readonly EditorControllerListener[]): void {
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // A consumer listener cannot roll back or block an already committed transition.
      }
    }
  }

  function publishCombinedSnapshot(): void {
    revision += 1;
    cachedSnapshot = buildSnapshot(revision, facade.getSnapshot(), mode, bindingValues);

    const event = pendingDocumentEvent;
    pendingDocumentEvent = null;
    const currentDocumentListeners = event ? [...documentListeners] : [];
    const currentSnapshotListeners = [...snapshotListeners];

    if (event) {
      for (const listener of currentDocumentListeners) {
        try {
          listener(event);
        } catch {
          // Document observers are isolated from the committed snapshot and each other.
        }
      }
    }
    notifySnapshotListeners(currentSnapshotListeners);
  }

  facade.subscribeDocumentChanges((event) => {
    pendingDocumentEvent = event;
  });
  facade.subscribe(publishCombinedSnapshot);

  function publishViewState(): void {
    revision += 1;
    cachedSnapshot = buildSnapshot(revision, facade.getSnapshot(), mode, bindingValues);
    notifySnapshotListeners([...snapshotListeners]);
  }

  function subscribe(listener: EditorControllerListener): () => void {
    snapshotListeners.add(listener);
    return () => {
      snapshotListeners.delete(listener);
    };
  }

  function subscribeDocumentChanges(listener: EditorControllerDocumentChangeListener): () => void {
    documentListeners.add(listener);
    return () => {
      documentListeners.delete(listener);
    };
  }

  function setMode(nextMode: EditorMode): boolean {
    const normalized = normalizeMode(nextMode);
    if (normalized === mode) return false;
    mode = normalized;
    publishViewState();
    return true;
  }

  function setBindingValues(nextValues: BindingValues): boolean {
    const normalized = cloneBindingValues(nextValues);
    if (areBindingValuesEqual(bindingValues, normalized)) return false;
    bindingValues = normalized;
    publishViewState();
    return true;
  }

  const actions: EditorControllerActions = {
    execute: (command) => facade.execute(command),
    undo: () => facade.undo(),
    redo: () => facade.redo(),
    resetDocument: (document, resetOptions) => facade.resetDocument(document, resetOptions),
    breakMerge: () => facade.breakMerge(),
    setSelectedNodeIds: (nodeIds) => facade.setSelectedNodeIds(nodeIds),
    clearSelection: () => facade.clearSelection(),
    setActiveTool: (tool) => facade.setActiveTool(tool),
    setSnappingEnabled: (enabled) => facade.setSnappingEnabled(enabled),
    setSnappingThresholdPx: (thresholdPx) => facade.setSnappingThresholdPx(thresholdPx),
    copySelectedNodes: () => facade.copySelectedNodes(),
    pasteClipboard: () => facade.pasteClipboard(),
    dispatchHotkeyAction: (action) => facade.dispatchHotkeyAction(action),
  };

  return {
    subscribe,
    subscribeDocumentChanges,
    getSnapshot: () => cachedSnapshot,
    exportDocument: () => facade.exportDocument(),
    setMode,
    setBindingValues,
    setMaterials: (materials) => facade.setMaterials(materials),
    actions,
  };
}
