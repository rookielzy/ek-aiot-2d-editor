import {
  EditorTool,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../types/interaction";
import type { MaterialItem } from "../types/schema";

import { setMaterials } from "./materials";
import type { HeadlessSessionMutableState } from "./sessionInternals";
import { normalizeSnappingConfig } from "./snapping";

export { getHeadlessSessionSnapshot } from "./sessionInternals";
export type {
  HeadlessSessionClipboardSnapshot,
  HeadlessSessionMutableState,
  HeadlessSessionSnapshot,
} from "./sessionInternals";

export interface CreateHeadlessSessionOptions {
  readonly materials?: readonly MaterialItem[];
  readonly selectedNodeIds?: readonly string[];
  readonly activeTool?: EditorToolValue;
  readonly snapping?: SnappingConfig;
}

function normalizeInitialSelectedNodeIds(ids: readonly string[] | undefined): readonly string[] {
  if (!Array.isArray(ids)) return Object.freeze([] as string[]);

  const seen = new Set<string>();
  const selectedNodeIds: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    selectedNodeIds.push(id);
  }
  return Object.freeze(selectedNodeIds);
}

function normalizeInitialTool(tool: EditorToolValue | undefined): EditorToolValue {
  if (
    tool === EditorTool.SELECT ||
    tool === EditorTool.DRAW_PIPE ||
    tool === EditorTool.EDIT_PIPE ||
    tool === EditorTool.CONNECT_TOPOLOGY
  ) {
    return tool;
  }
  return EditorTool.SELECT;
}

export function createHeadlessSessionState(
  options: CreateHeadlessSessionOptions = {},
): HeadlessSessionMutableState {
  const state: HeadlessSessionMutableState = {
    materials: Object.freeze([]),
    selectedNodeIds: normalizeInitialSelectedNodeIds(options.selectedNodeIds),
    activeTool: normalizeInitialTool(options.activeTool),
    snapping: normalizeSnappingConfig(options.snapping),
    clipboard: Object.freeze({
      nodes: Object.freeze([]),
      topologicalConnections: Object.freeze([]),
      pasteCount: 0,
    }),
  };

  if (Array.isArray(options.materials)) setMaterials(state, options.materials);
  return state;
}
