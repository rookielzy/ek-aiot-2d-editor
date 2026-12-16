import { cloneAndFreezeJsonValue } from "../commands/documentValue";
import type { DeepReadonly } from "../commands/types";
import type { EditorDataSources } from "../data-sources/types";
import type { EditorTool, SnappingConfig } from "../types/interaction";
import type { MaterialItem, NodeInstance, TopologicalConnection } from "../types/schema";

export interface HeadlessSessionClipboardSnapshot {
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
  readonly topologicalConnections: readonly DeepReadonly<TopologicalConnection>[];
  readonly dataSources?: DeepReadonly<EditorDataSources>;
  readonly pasteCount: number;
}

export interface HeadlessSessionSnapshot {
  readonly materials: readonly DeepReadonly<MaterialItem>[];
  readonly selectedNodeIds: readonly string[];
  readonly activeTool: EditorTool;
  readonly snapping: DeepReadonly<SnappingConfig>;
  readonly clipboard: HeadlessSessionClipboardSnapshot;
}

export interface HeadlessSessionMutableState {
  materials: readonly DeepReadonly<MaterialItem>[];
  selectedNodeIds: readonly string[];
  activeTool: EditorTool;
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
