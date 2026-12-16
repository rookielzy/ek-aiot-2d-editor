import { createHeadlessEditor, type DocumentChangeEvent } from "@ek-aiot/2d-editor-core";
import { computed, onScopeDispose, ref, shallowRef } from "vue";
import { defineStore } from "pinia";

import { createBuiltinMaterials } from "../materials";
import { createEditorActions } from "./editor/actions";
import { createControlDraftCoordinator } from "./editor/controlDraftCoordinator";
import {
  createControlDraftStageProjection,
  type ControlDraftStageProjection,
} from "./editor/stageProjection";
import {
  attachEditorStoreRuntime,
  createStageRegistrationRegistry,
  detachEditorStoreRuntime,
  type EditorOwner,
  type EditorStoreRuntime,
} from "./editorStoreRuntime";

export const DEFAULT_EDITOR_STORE_ID = "editor";

function normalizeEditorStoreId(storeId?: string | null): string {
  if (typeof storeId !== "string") return DEFAULT_EDITOR_STORE_ID;
  const trimmedStoreId = storeId.trim();
  return trimmedStoreId.length > 0 ? trimmedStoreId : DEFAULT_EDITOR_STORE_ID;
}

function createEditorStoreDefinition(storeId: string) {
  return defineStore(storeId, () => {
    const editor = createHeadlessEditor({
      initialSession: { materials: createBuiltinMaterials() },
    });
    const snapshot = shallowRef(editor.getSnapshot());
    const projectionRevision = ref(0);
    const activeStageProjection = shallowRef<ControlDraftStageProjection | null>(null);
    const documentListeners = new Set<(event: DocumentChangeEvent) => void>();
    const copiedBoundDeviceListeners = new Set<(deviceIds: readonly string[]) => void>();
    const stageRegistrations = createStageRegistrationRegistry();
    let pendingDocumentEvent: DocumentChangeEvent | null = null;
    let disposed = false;

    const controlDraftCoordinator = createControlDraftCoordinator({
      getDocumentRevision: () => snapshot.value.documentRevision,
      getBaselineSource: () => snapshot.value.document,
      cancelStagePreview: () => stageRegistrations.cancelAllStagePreviews(),
      applyProjection: (descriptor) => {
        const nextProjection = createControlDraftStageProjection(
          snapshot.value.document,
          descriptor,
        );
        if (!nextProjection) return false;
        activeStageProjection.value = nextProjection;
        projectionRevision.value += 1;
        return true;
      },
      restoreProjection: () => {
        if (!activeStageProjection.value) return;
        activeStageProjection.value = null;
        projectionRevision.value += 1;
      },
      finishCommit: () => undefined,
    });

    const runtime: EditorStoreRuntime = Object.freeze({
      editor,
      isDisposed: () => disposed,
      ...stageRegistrations,
      controlDraftCoordinator,
      cancelAllControlDrafts: () => controlDraftCoordinator.cancelActive(),
      cancelOwnerControlDrafts: (owner: EditorOwner) => controlDraftCoordinator.cancelOwner(owner),
      getStageProjection: () =>
        activeStageProjection.value ??
        Object.freeze({
          canvas: snapshot.value.document.canvas,
          nodes: snapshot.value.document.nodes,
        }),
      notifyCopiedBoundDevices: (deviceIds: readonly string[]) => {
        if (disposed || deviceIds.length === 0) return;
        const frozen = Object.freeze([...deviceIds]);
        for (const listener of [...copiedBoundDeviceListeners]) {
          try {
            listener(frozen);
          } catch {
            // Best-effort status notification.
          }
        }
      },
      subscribeCopiedBoundDevices: (listener: (deviceIds: readonly string[]) => void) => {
        if (disposed) return () => undefined;
        copiedBoundDeviceListeners.add(listener);
        return () => {
          copiedBoundDeviceListeners.delete(listener);
        };
      },
    });

    const unsubscribeDocument = editor.subscribeDocumentChanges((event) => {
      pendingDocumentEvent = event;
    });
    const unsubscribeSnapshot = editor.subscribe(() => {
      if (disposed) return;
      snapshot.value = editor.getSnapshot();
      const event = pendingDocumentEvent;
      pendingDocumentEvent = null;
      if (!event) return;
      for (const listener of [...documentListeners]) {
        try {
          listener(event);
        } catch {
          // A consumer callback must not prevent other subscribers from observing a committed document.
        }
      }
    });

    onScopeDispose(() => {
      if (disposed) return;
      disposed = true;
      pendingDocumentEvent = null;
      documentListeners.clear();
      copiedBoundDeviceListeners.clear();
      controlDraftCoordinator.cancelActive();
      stageRegistrations.clearStageRegistrations();
      unsubscribeDocument();
      unsubscribeSnapshot();
    });

    const actions = createEditorActions(runtime);
    const subscribeDocumentChanges = (listener: (event: DocumentChangeEvent) => void) => {
      if (disposed) return () => undefined;
      documentListeners.add(listener);
      return () => {
        documentListeners.delete(listener);
      };
    };

    const storeProjection = {
      projectionRevision,
      document: computed(() => snapshot.value.document),
      canvas: computed(() => snapshot.value.document.canvas),
      nodes: computed(() => snapshot.value.document.nodes),
      dataSources: computed(() => snapshot.value.document.dataSources),
      materials: computed(() => snapshot.value.session.materials),
      selectedNodeIds: computed(() => snapshot.value.session.selectedNodeIds),
      activeTool: computed(() => snapshot.value.session.activeTool),
      snapping: computed(() => snapshot.value.session.snapping),
      capabilities: computed(() => snapshot.value.capabilities),
      revision: computed(() => snapshot.value.revision),
      documentRevision: computed(() => snapshot.value.documentRevision),
      canUndo: computed(() => snapshot.value.capabilities.canUndo),
      canRedo: computed(() => snapshot.value.capabilities.canRedo),
      canPaste: computed(() => snapshot.value.capabilities.canPaste),
    };

    return {
      ...storeProjection,
      ...actions,
      subscribeDocumentChanges,
      // Pinia invokes no setup-store hook with the completed store instance. This action is called
      // by the definition wrapper immediately after creation and is intentionally not exported.
      _attachRuntime(store: object) {
        if (!disposed) attachEditorStoreRuntime(store, runtime);
      },
    };
  });
}

type EditorStoreInternal = ReturnType<ReturnType<typeof createEditorStoreDefinition>>;
export type EditorStore = Omit<EditorStoreInternal, "_attachRuntime">;

export interface EditorStoreDefinition {
  (pinia?: Parameters<ReturnType<typeof createEditorStoreDefinition>>[0]): EditorStore;
  $id: string;
}

const editorStoreDefinitionCache = new Map<string, EditorStoreDefinition>();

export function createEditorStore(storeId?: string | null): EditorStoreDefinition {
  const resolvedStoreId = normalizeEditorStoreId(storeId);
  const cachedStoreDefinition = editorStoreDefinitionCache.get(resolvedStoreId);
  if (cachedStoreDefinition) return cachedStoreDefinition;

  const useStore = createEditorStoreDefinition(resolvedStoreId);
  const definition = ((pinia?: Parameters<typeof useStore>[0]) => {
    const store = useStore(pinia);
    store._attachRuntime(store);
    // Public projections are derived from the facade. Pinia patching must never create a second
    // writable document-shaped state tree or alter the projection descriptor.
    store.$patch = (() => undefined) as typeof store.$patch;
    return store;
  }) as unknown as EditorStoreDefinition;
  definition.$id = resolvedStoreId;
  editorStoreDefinitionCache.set(resolvedStoreId, definition);
  return definition;
}

export const useEditorStore = createEditorStore(DEFAULT_EDITOR_STORE_ID);

export function disposeEditorStoreRuntime(store: object): void {
  detachEditorStoreRuntime(store);
}
