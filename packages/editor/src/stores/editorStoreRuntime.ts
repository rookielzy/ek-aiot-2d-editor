import type { HeadlessEditor } from "@ek-aiot/2d-editor-core";

import type { ControlDraftCoordinator } from "./editor/controlDraftCoordinator";
import type { ControlDraftStageProjection } from "./editor/stageProjection";
import type { EditorStore } from "./editor.store";

export type EditorOwner = object;

type StageRegistration = {
  readonly owner: EditorOwner;
  readonly cancel: () => void;
};

/** Internal association kept outside Pinia state and public store declarations. */
export interface EditorStoreRuntime {
  readonly editor: HeadlessEditor;
  readonly isDisposed: () => boolean;
  readonly cancelAllStagePreviews: () => void;
  readonly cancelOwnerStagePreviews: (owner: EditorOwner) => void;
  readonly registerStage: (owner: EditorOwner, cancel: () => void) => () => void;
  readonly clearStageRegistrations: () => void;
  /** Package-private control port; descriptors never enter Pinia state or the public store type. */
  readonly controlDraftCoordinator: ControlDraftCoordinator;
  readonly cancelAllControlDrafts: () => boolean;
  readonly cancelOwnerControlDrafts: (owner: EditorOwner) => boolean;
  readonly getStageProjection: () => ControlDraftStageProjection;
  readonly notifyCopiedBoundDevices: (deviceIds: readonly string[]) => void;
  readonly subscribeCopiedBoundDevices: (
    listener: (deviceIds: readonly string[]) => void,
  ) => () => void;
}

const runtimes = new WeakMap<object, EditorStoreRuntime>();

export function attachEditorStoreRuntime(store: object, runtime: EditorStoreRuntime): void {
  runtimes.set(store, runtime);
}

export function getEditorStoreRuntime(store: EditorStore): EditorStoreRuntime | undefined {
  return runtimes.get(store);
}

export function detachEditorStoreRuntime(store: object): void {
  runtimes.delete(store);
}

export function createStageRegistrationRegistry() {
  let nextRegistrationId = 0;
  const registrations = new Map<number, StageRegistration>();

  function cancelRegistration(registration: StageRegistration): void {
    try {
      registration.cancel();
    } catch {
      // Cancellation is best-effort: one stale Stage must not block the remaining registrations.
    }
  }

  function cancelAllStagePreviews(): void {
    for (const registration of registrations.values()) cancelRegistration(registration);
  }

  function cancelOwnerStagePreviews(owner: EditorOwner): void {
    for (const registration of registrations.values()) {
      if (registration.owner === owner) cancelRegistration(registration);
    }
  }

  function registerStage(owner: EditorOwner, cancel: () => void): () => void {
    const registrationId = nextRegistrationId;
    nextRegistrationId += 1;
    registrations.set(registrationId, { owner, cancel });
    let unregistered = false;
    return () => {
      if (unregistered) return;
      unregistered = true;
      registrations.delete(registrationId);
    };
  }

  function clearStageRegistrations(): void {
    cancelAllStagePreviews();
    registrations.clear();
  }

  return {
    cancelAllStagePreviews,
    cancelOwnerStagePreviews,
    registerStage,
    clearStageRegistrations,
  } as const;
}
