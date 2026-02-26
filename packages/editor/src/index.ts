export { default as EditorShell } from "./app/EditorShell.vue";

export { CanvasSizeMode, EditorSchemaVersion, MaterialCategory } from "./types/schema";
export type {
  CanvasConfig,
  CanvasGridConfig,
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
} from "./types/schema";

export { useEditorStore } from "./stores/editor.store";
