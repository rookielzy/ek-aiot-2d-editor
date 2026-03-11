import { inject, provide, type InjectionKey } from "vue";

import { useEditorStore, type EditorStore } from "./editor.store";

const editorStoreKey: InjectionKey<EditorStore> = Symbol("EditorStore");

export function provideEditorStore(store: EditorStore): void {
  provide(editorStoreKey, store);
}

export function useEditorScopedStore(): EditorStore {
  const injectedStore = inject(editorStoreKey, null);
  return injectedStore ?? useEditorStore();
}
