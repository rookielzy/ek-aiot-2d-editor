import { inject, provide, type InjectionKey } from "vue";

import type { EditorCssVars, EditorUiThemeTokens } from "./resolveEditorUiTheme";
import type {
  BindingCatalog,
  BindingValidationSession,
  BindingValues,
  ConnectionPortCatalog,
  ConnectionPortEditTarget,
  CoreDataService,
  DataCredentialDescriptor,
  DataServiceState,
  ObservedBindingIndex,
  UnderlayImportSnapshot,
} from "@ek-aiot/2d-editor-core";
import type {
  EditorLocale,
  EditorMessages,
  EditorThemeMode,
  ResolvedEditorTheme,
} from "../types/ui";

export interface EditorUnderlayUiRuntime {
  readonly enabled: boolean;
  readonly snapshot: UnderlayImportSnapshot;
  readonly importFile: (file: File) => Promise<boolean>;
  readonly removeUnderlay: () => void;
}

export interface EditorDataSourcesUiRuntime {
  readonly service: CoreDataService;
  readonly state: DataServiceState;
  readonly revision: string;
  readonly credentials: readonly DataCredentialDescriptor[];
  readonly openDataSourcesPanel: () => void;
  readonly publishObservedBindingValues: (values: BindingValues) => void;
}

export interface EditorUiRuntime {
  themeMode: EditorThemeMode;
  resolvedTheme: ResolvedEditorTheme;
  locale: EditorLocale;
  messages: EditorMessages;
  themeTokens: EditorUiThemeTokens;
  cssVars: EditorCssVars;
  bindingCatalog?: BindingCatalog | null;
  bindingCatalogEpoch?: number;
  observedBindingIndex?: ObservedBindingIndex | null;
  bindingValidation?: BindingValidationSession | null;
  connectionPortCatalog?: ConnectionPortCatalog;
  connectionPortEditTarget: ConnectionPortEditTarget | null;
  setConnectionPortEditTarget: (target: ConnectionPortEditTarget | null) => void;
  underlay?: EditorUnderlayUiRuntime | null;
  dataSources?: EditorDataSourcesUiRuntime | null;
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
