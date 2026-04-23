export interface HeadlessCapabilities {
  canUndo: boolean;
  canRedo: boolean;
  canPaste: boolean;
  hasSelection: boolean;
  hasMultiSelection: boolean;
  selectedCount: number;
}

type UnknownRecord = Record<string, unknown>;

function toRecord(value: unknown): UnknownRecord | null {
  if (!value || typeof value !== "object") return null;
  return value as UnknownRecord;
}

function getArrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

export function selectCanUndo(state: unknown): boolean {
  const stateRecord = toRecord(state);
  const historyRecord = toRecord(stateRecord?.history);
  return getArrayLength(historyRecord?.past) > 0;
}

export function selectCanRedo(state: unknown): boolean {
  const stateRecord = toRecord(state);
  const historyRecord = toRecord(stateRecord?.history);
  return getArrayLength(historyRecord?.future) > 0;
}

export function selectCanPaste(state: unknown): boolean {
  const stateRecord = toRecord(state);
  const clipboardRecord = toRecord(stateRecord?.clipboard);
  return getArrayLength(clipboardRecord?.nodes) > 0;
}

export function selectSelectionCount(state: unknown): number {
  const stateRecord = toRecord(state);
  return getArrayLength(stateRecord?.selectedNodeIds);
}

export function selectHeadlessCapabilities(state: unknown): HeadlessCapabilities {
  const selectedCount = selectSelectionCount(state);
  return {
    canUndo: selectCanUndo(state),
    canRedo: selectCanRedo(state),
    canPaste: selectCanPaste(state),
    hasSelection: selectedCount > 0,
    hasMultiSelection: selectedCount > 1,
    selectedCount,
  };
}
