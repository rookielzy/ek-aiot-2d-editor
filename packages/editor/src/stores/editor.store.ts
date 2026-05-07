import { defineStore } from "pinia";

import { createBuiltinMaterials } from "../materials";
import {
  type CanvasConfig,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type RuntimeHttpDataset,
} from "../types/schema";
import {
  EditorTool,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../types/interaction";

import * as editorActions from "./editor/actions";
import {
  createDefaultCanvas,
  createDefaultClipboard,
  createDefaultHistory,
  createDefaultSnappingConfig,
} from "./editor/factories";

export interface EditorState {
  materials: MaterialItem[];
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  runtimeDatasets: RuntimeHttpDataset[];
  selectedNodeIds: string[];
  activeTool: EditorToolValue;
  snapping: SnappingConfig;
  history: EditorHistoryState;
  clipboard: EditorClipboardState;
}

export interface EditorHistoryState {
  past: EditorDocument[];
  future: EditorDocument[];
  lastMergeKey: string | null;
  lastRecordedAt: number;
}

export interface EditorClipboardState {
  nodes: NodeInstance[];
  pasteCount: number;
}

export const DEFAULT_EDITOR_STORE_ID = "editor";

function normalizeEditorStoreId(storeId?: string | null): string {
  if (typeof storeId !== "string") return DEFAULT_EDITOR_STORE_ID;
  const trimmedStoreId = storeId.trim();
  return trimmedStoreId.length > 0 ? trimmedStoreId : DEFAULT_EDITOR_STORE_ID;
}

function createEditorStoreDefinition(storeId: string) {
  return defineStore(storeId, {
    state: (): EditorState => ({
      materials: createBuiltinMaterials(),
      canvas: createDefaultCanvas(),
      nodes: [],
      runtimeDatasets: [],
      selectedNodeIds: [],
      activeTool: EditorTool.SELECT,
      snapping: createDefaultSnappingConfig(),
      history: createDefaultHistory(),
      clipboard: createDefaultClipboard(),
    }),
    getters: {
      canUndo: (state) => state.history.past.length > 0,
      canRedo: (state) => state.history.future.length > 0,
      canPaste: (state) => state.clipboard.nodes.length > 0,
    },
    actions: {
      ...editorActions,
    },
  });
}

export type EditorStoreDefinition = ReturnType<typeof createEditorStoreDefinition>;
export type EditorStore = ReturnType<EditorStoreDefinition>;

const editorStoreDefinitionCache = new Map<string, EditorStoreDefinition>();

export function createEditorStore(storeId?: string | null): EditorStoreDefinition {
  const resolvedStoreId = normalizeEditorStoreId(storeId);
  const cachedStoreDefinition = editorStoreDefinitionCache.get(resolvedStoreId);
  if (cachedStoreDefinition) return cachedStoreDefinition;

  const storeDefinition = createEditorStoreDefinition(resolvedStoreId);
  editorStoreDefinitionCache.set(resolvedStoreId, storeDefinition);
  return storeDefinition;
}

export const useEditorStore = createEditorStore(DEFAULT_EDITOR_STORE_ID);
