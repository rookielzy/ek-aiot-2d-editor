import {
  EditorTool,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../types/interaction";
import {
  CanvasSizeMode,
  EditorSchemaVersion,
  type CanvasConfig,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type RuntimeHttpDataset,
} from "../types/schema";
import { cloneAndFreezeJsonValue } from "../commands/documentValue";
import type { DeepReadonly } from "../commands/types";

import type { HeadlessDocumentWritableState } from "./document";
import {
  applyHeadlessDocument,
  cloneCanvasConfig,
  cloneNodeInstance,
  cloneRuntimeHttpDatasets,
} from "./document";
import { createDefaultHistoryState, type HeadlessHistoryState } from "./history";
import { setMaterials } from "./materials";
import { setSelectedNodeIds } from "./selection";
import { createDefaultSnappingConfig, normalizeSnappingConfig } from "./snapping";

export interface HeadlessSessionClipboardSnapshot {
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
  readonly pasteCount: number;
}

export interface HeadlessSessionSnapshot {
  readonly materials: readonly DeepReadonly<MaterialItem>[];
  readonly selectedNodeIds: readonly string[];
  readonly activeTool: EditorToolValue;
  readonly snapping: DeepReadonly<SnappingConfig>;
  readonly clipboard: HeadlessSessionClipboardSnapshot;
}

export interface CreateHeadlessSessionOptions {
  readonly materials?: readonly MaterialItem[];
  readonly selectedNodeIds?: readonly string[];
  readonly activeTool?: EditorToolValue;
  readonly snapping?: SnappingConfig;
}

/** Package-private mutable backing. Public consumers receive HeadlessSessionSnapshot instead. */
export interface HeadlessSessionMutableState {
  materials: readonly DeepReadonly<MaterialItem>[];
  selectedNodeIds: readonly string[];
  activeTool: EditorToolValue;
  snapping: SnappingConfig;
  clipboard: HeadlessSessionClipboardSnapshot;
}

const sessionSnapshotCache = new WeakMap<HeadlessSessionMutableState, HeadlessSessionSnapshot>();

export function cloneAndFreezeHeadlessSessionValue<TValue>(value: TValue): DeepReadonly<TValue> {
  const isolated = cloneAndFreezeJsonValue(value);
  if (!isolated.ok) {
    throw new TypeError(
      `Invalid headless session value at ${isolated.error.path}: ${isolated.error.category}`,
    );
  }
  return isolated.value as DeepReadonly<TValue>;
}

export function areHeadlessSessionValuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((value, index) => areHeadlessSessionValuesEqual(value, right[index]));
  }

  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) {
    return false;
  }

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).filter((key) => leftRecord[key] !== undefined);
  const rightKeys = Object.keys(rightRecord).filter((key) => rightRecord[key] !== undefined);
  if (leftKeys.length !== rightKeys.length) return false;

  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(rightRecord, key) &&
      areHeadlessSessionValuesEqual(leftRecord[key], rightRecord[key]),
  );
}

export function invalidateHeadlessSessionSnapshot(state: HeadlessSessionMutableState): void {
  sessionSnapshotCache.delete(state);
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
    tool === EditorTool.EDIT_PIPE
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
    clipboard: Object.freeze({ nodes: Object.freeze([]), pasteCount: 0 }),
  };

  if (Array.isArray(options.materials)) setMaterials(state, options.materials);
  return state;
}

export function getHeadlessSessionSnapshot(
  state: HeadlessSessionMutableState,
): HeadlessSessionSnapshot {
  const cached = sessionSnapshotCache.get(state);
  if (cached) return cached;

  const snapshot: HeadlessSessionSnapshot = Object.freeze({
    materials: state.materials,
    selectedNodeIds: state.selectedNodeIds,
    activeTool: state.activeTool,
    snapping: state.snapping,
    clipboard: state.clipboard,
  });
  sessionSnapshotCache.set(state, snapshot);
  return snapshot;
}

export interface HeadlessClipboardState {
  nodes: NodeInstance[];
  pasteCount: number;
}

export interface HeadlessState extends HeadlessDocumentWritableState {
  materials: MaterialItem[];
  activeTool: EditorToolValue;
  snapping: SnappingConfig;
  history: HeadlessHistoryState;
  clipboard: HeadlessClipboardState;
}

export interface CreateHeadlessStateOptions {
  initialDocument?: EditorDocument;
  initialState?: Partial<
    Pick<
      HeadlessState,
      | "materials"
      | "canvas"
      | "nodes"
      | "runtimeDatasets"
      | "selectedNodeIds"
      | "activeTool"
      | "snapping"
    >
  >;
}

export function createDefaultCanvasConfig(): CanvasConfig {
  return {
    sizeMode: CanvasSizeMode.FIT,
    fixedSize: {
      width: 1920,
      height: 1080,
    },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  };
}

export { createDefaultSnappingConfig } from "./snapping";

export function createDefaultClipboardState(): HeadlessClipboardState {
  return {
    nodes: [],
    pasteCount: 0,
  };
}

function cloneInitialNodes(nodes: NodeInstance[] | undefined): NodeInstance[] {
  if (!Array.isArray(nodes)) return [];
  return nodes.map((node) => cloneNodeInstance(node));
}

function cloneInitialRuntimeDatasets(
  runtimeDatasets: RuntimeHttpDataset[] | undefined,
): RuntimeHttpDataset[] {
  return cloneRuntimeHttpDatasets(runtimeDatasets);
}

export function createHeadlessState(options: CreateHeadlessStateOptions = {}): HeadlessState {
  const state: HeadlessState = {
    materials: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    runtimeDatasets: [],
    selectedNodeIds: [],
    activeTool: EditorTool.SELECT,
    snapping: createDefaultSnappingConfig(),
    history: createDefaultHistoryState(),
    clipboard: createDefaultClipboardState(),
  };

  if (options.initialState?.materials) {
    setMaterials(state, options.initialState.materials);
  }

  if (options.initialState?.canvas) {
    state.canvas = cloneCanvasConfig(options.initialState.canvas);
  }

  if (options.initialState?.nodes) {
    state.nodes = cloneInitialNodes(options.initialState.nodes);
  }

  if (options.initialState?.runtimeDatasets) {
    state.runtimeDatasets = cloneInitialRuntimeDatasets(options.initialState.runtimeDatasets);
  }

  if (options.initialDocument) {
    applyHeadlessDocument(state, options.initialDocument);
  } else if (
    options.initialState?.nodes ||
    options.initialState?.canvas ||
    options.initialState?.runtimeDatasets
  ) {
    // 通过 apply 统一归一化语义，确保与 document 导入行为一致。
    applyHeadlessDocument(state, {
      schemaVersion: EditorSchemaVersion,
      canvas: state.canvas,
      nodes: state.nodes,
      runtimeDatasets: state.runtimeDatasets,
    });
  }

  if (Array.isArray(options.initialState?.selectedNodeIds)) {
    setSelectedNodeIds(state, options.initialState.selectedNodeIds);
  }

  state.activeTool = normalizeInitialTool(options.initialState?.activeTool);
  state.snapping = normalizeSnappingConfig(options.initialState?.snapping);

  return state;
}
