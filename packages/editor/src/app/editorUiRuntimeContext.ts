import { inject, provide, type InjectionKey } from "vue";

import type {
  EditorLocale,
  EditorMessages,
  EditorThemeMode,
  ResolvedEditorTheme,
} from "../types/ui";

export interface EditorUiRuntime {
  themeMode: EditorThemeMode;
  resolvedTheme: ResolvedEditorTheme;
  locale: EditorLocale;
  messages: EditorMessages;
}

const editorUiRuntimeKey: InjectionKey<EditorUiRuntime> = Symbol("EditorUiRuntime");

export function provideEditorUiRuntime(runtime: EditorUiRuntime): void {
  provide(editorUiRuntimeKey, runtime);
}

export function useEditorUiRuntime(): EditorUiRuntime {
  const runtime = inject(editorUiRuntimeKey, null);
  if (!runtime) throw new Error("缺少 Editor UI Runtime 上下文");
  return runtime;
}
