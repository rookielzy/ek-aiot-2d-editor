import type { CommandManagerSnapshot } from "../commands/commandManager";

import type { HeadlessSessionSnapshot } from "./state";

export interface HeadlessCapabilities {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canPaste: boolean;
  readonly hasSelection: boolean;
  readonly hasMultiSelection: boolean;
  readonly selectedCount: number;
}

export type HeadlessDocumentCapabilityProjection = Pick<
  CommandManagerSnapshot,
  "canUndo" | "canRedo"
>;

export function selectCanUndo(value: HeadlessDocumentCapabilityProjection): boolean {
  return value.canUndo;
}

export function selectCanRedo(value: HeadlessDocumentCapabilityProjection): boolean {
  return value.canRedo;
}

export function selectCanPaste(value: HeadlessSessionSnapshot): boolean {
  return value.clipboard.nodes.length > 0;
}

export function selectSelectionCount(value: HeadlessSessionSnapshot): number {
  return value.selectedNodeIds.length;
}

export function selectHeadlessCapabilities(
  session: HeadlessSessionSnapshot,
  documentCapabilities: HeadlessDocumentCapabilityProjection,
): HeadlessCapabilities;
export function selectHeadlessCapabilities(
  session: HeadlessSessionSnapshot,
  documentCapabilities: HeadlessDocumentCapabilityProjection,
): HeadlessCapabilities {
  const selectedCount = selectSelectionCount(session);

  return Object.freeze({
    canUndo: selectCanUndo(documentCapabilities),
    canRedo: selectCanRedo(documentCapabilities),
    canPaste: selectCanPaste(session),
    hasSelection: selectedCount > 0,
    hasMultiSelection: selectedCount > 1,
    selectedCount,
  });
}
