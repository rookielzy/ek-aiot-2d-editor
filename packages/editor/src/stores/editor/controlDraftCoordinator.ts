import type { EditorOwner } from "../editorStoreRuntime";
import type { ControlDraftProjectionDescriptor } from "./stageProjection";

export type { ControlDraftProjectionDescriptor } from "./stageProjection";

export type ControlDraftToken = {
  readonly owner: EditorOwner;
  readonly generation: number;
  readonly targetKey: string;
  readonly fieldKey: string;
  readonly baselineDocumentRevision: number;
  readonly baselineSource: object;
};

export type ControlDraftCommitResult = { readonly status: "changed" | "no-op" | "failed" };

type ActiveDraft = {
  readonly token: ControlDraftToken;
  readonly restore: () => void;
  dirty: boolean;
  projection: ControlDraftProjectionDescriptor | null;
};

export type ControlDraftCoordinatorAdapter = {
  readonly getDocumentRevision: () => number;
  readonly getBaselineSource: () => object;
  readonly cancelStagePreview: () => void;
  readonly applyProjection: (descriptor: ControlDraftProjectionDescriptor) => boolean;
  readonly restoreProjection: (notify: boolean) => void;
  readonly finishCommit: (changed: boolean) => void;
};

export type ControlDraftCoordinator = {
  begin: (params: {
    readonly owner: EditorOwner;
    readonly targetKey: string;
    readonly fieldKey: string;
    readonly changed: boolean;
    readonly restore: () => void;
  }) => ControlDraftToken | null;
  preview: (token: ControlDraftToken, descriptor: ControlDraftProjectionDescriptor) => boolean;
  settle: (token: ControlDraftToken) => boolean;
  commit: <TResult extends ControlDraftCommitResult>(
    token: ControlDraftToken,
    commit: () => TResult,
  ) => TResult | undefined;
  cancel: (token: ControlDraftToken) => boolean;
  cancelActive: () => boolean;
  cancelOwner: (owner: EditorOwner) => boolean;
  isActive: (token: ControlDraftToken) => boolean;
};

function safelyRestore(restore: () => void): void {
  try {
    restore();
  } catch {
    // Display restoration must never leave a globally active stale token.
  }
}

function sameJsonValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => sameJsonValue(item, right[index]))
    );
  }
  const leftEntries = Object.entries(left);
  const rightEntries = Object.entries(right);
  return (
    leftEntries.length === rightEntries.length &&
    leftEntries.every(
      ([key, value]) =>
        Object.prototype.hasOwnProperty.call(right, key) &&
        sameJsonValue(value, (right as Record<string, unknown>)[key]),
    )
  );
}

export function createControlDraftCoordinator(
  adapter: ControlDraftCoordinatorAdapter,
): ControlDraftCoordinator {
  let nextGeneration = 1;
  let active: ActiveDraft | null = null;
  const isActive = (token: ControlDraftToken): boolean =>
    active?.token.generation === token.generation;
  const close = (token: ControlDraftToken, notify: boolean, restoreDisplay: boolean): boolean => {
    if (!isActive(token)) return false;
    const closing = active;
    active = null;
    adapter.restoreProjection(notify);
    if (restoreDisplay && closing) safelyRestore(closing.restore);
    return true;
  };
  const cancelActive = (): boolean => (active ? close(active.token, true, true) : false);

  return {
    begin: ({ owner, targetKey, fieldKey, changed, restore }) => {
      if (!changed) return null;
      adapter.cancelStagePreview();
      cancelActive();
      const token = Object.freeze({
        owner,
        generation: nextGeneration++,
        targetKey,
        fieldKey,
        baselineDocumentRevision: adapter.getDocumentRevision(),
        baselineSource: adapter.getBaselineSource(),
      });
      active = { token, restore, dirty: false, projection: null };
      return token;
    },
    preview: (token, descriptor) => {
      if (!isActive(token)) return false;
      if (active?.projection && sameJsonValue(active.projection, descriptor)) return true;
      if (!adapter.applyProjection(descriptor)) {
        close(token, true, true);
        return false;
      }
      if (active) {
        active.dirty = true;
        active.projection = descriptor;
      }
      return true;
    },
    settle: (token) => close(token, true, false),
    commit: (token, commit) => {
      if (!isActive(token)) return undefined;
      const closing = active;
      active = null;
      adapter.restoreProjection(false);
      try {
        const result = commit();
        const changed = result.status === "changed";
        adapter.finishCommit(changed);
        if (!changed && closing) safelyRestore(closing.restore);
        return result;
      } catch (error) {
        adapter.finishCommit(false);
        if (closing) safelyRestore(closing.restore);
        throw error;
      }
    },
    cancel: (token) => close(token, true, true),
    cancelActive,
    cancelOwner: (owner) =>
      active?.token.owner === owner ? close(active.token, true, true) : false,
    isActive,
  };
}
