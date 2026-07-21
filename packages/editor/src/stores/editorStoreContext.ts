import { inject, provide, type InjectionKey } from "vue";

import { useEditorStore, type EditorStore } from "./editor.store";
import type { EditorOwner } from "./editorStoreRuntime";
import { getEditorStoreRuntime } from "./editorStoreRuntime";

const editorStoreKey: InjectionKey<EditorStore> = Symbol("EditorStore");
const editorOwnerKey: InjectionKey<EditorOwner> = Symbol("EditorOwner");

export function provideEditorStore(store: EditorStore): void {
  provide(editorStoreKey, store);
}

export function useEditorScopedStore(): EditorStore {
  const injectedStore = inject(editorStoreKey, null);
  return injectedStore ?? useEditorStore();
}

export function provideEditorOwner(owner: EditorOwner): void {
  provide(editorOwnerKey, owner);
}

export function useEditorScopedOwner(): EditorOwner {
  return inject(editorOwnerKey, null) ?? {};
}

export function disposeEditorOwner(store: EditorStore, owner: EditorOwner): void {
  const runtime = getEditorStoreRuntime(store);
  runtime?.cancelOwnerControlDrafts(owner);
  runtime?.cancelOwnerStagePreviews(owner);
}
