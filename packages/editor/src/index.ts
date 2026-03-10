export { default as EditorShell } from "./app/EditorShell.vue";

export { EditorLayout, EditorMode } from "./types/interaction";
export { CanvasSizeMode, EditorSchemaVersion, MaterialCategory } from "./types/schema";
export type {
  EditorLayout as EditorLayoutType,
  EditorMode as EditorModeType,
} from "./types/interaction";
export type {
  BindingRuntimeValue,
  BindingValues,
} from "./types/runtime";
export type {
  CanvasConfig,
  CanvasGridConfig,
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
} from "./types/schema";

export { useEditorStore } from "./stores/editor.store";
