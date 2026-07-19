import type { CommandManagerSnapshot } from "../commands/commandManager";

import type { HeadlessSessionSnapshot, HeadlessState } from "./state";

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

type LegacyHeadlessCapabilityState = Pick<
  HeadlessState,
  "history" | "clipboard" | "selectedNodeIds"
>;

function isLegacyCapabilityState(
  value: HeadlessDocumentCapabilityProjection | LegacyHeadlessCapabilityState,
): value is LegacyHeadlessCapabilityState {
  return "history" in value;
}

export function selectCanUndo(capabilities: HeadlessDocumentCapabilityProjection): boolean;
/** @deprecated Temporary package-private compatibility for legacy headless writers. */
export function selectCanUndo(state: LegacyHeadlessCapabilityState): boolean;
export function selectCanUndo(
  value: HeadlessDocumentCapabilityProjection | LegacyHeadlessCapabilityState,
): boolean {
  return isLegacyCapabilityState(value) ? value.history.past.length > 0 : value.canUndo;
}

export function selectCanRedo(capabilities: HeadlessDocumentCapabilityProjection): boolean;
/** @deprecated Temporary package-private compatibility for legacy headless writers. */
export function selectCanRedo(state: LegacyHeadlessCapabilityState): boolean;
export function selectCanRedo(
  value: HeadlessDocumentCapabilityProjection | LegacyHeadlessCapabilityState,
): boolean {
  return isLegacyCapabilityState(value) ? value.history.future.length > 0 : value.canRedo;
}

export function selectCanPaste(session: HeadlessSessionSnapshot): boolean;
/** @deprecated Temporary package-private compatibility for legacy headless writers. */
export function selectCanPaste(state: LegacyHeadlessCapabilityState): boolean;
export function selectCanPaste(
  value: HeadlessSessionSnapshot | LegacyHeadlessCapabilityState,
): boolean {
  return value.clipboard.nodes.length > 0;
}

export function selectSelectionCount(session: HeadlessSessionSnapshot): number;
/** @deprecated Temporary package-private compatibility for legacy headless writers. */
export function selectSelectionCount(state: LegacyHeadlessCapabilityState): number;
export function selectSelectionCount(
  value: HeadlessSessionSnapshot | LegacyHeadlessCapabilityState,
): number {
  return value.selectedNodeIds.length;
}

export function selectHeadlessCapabilities(
  session: HeadlessSessionSnapshot,
  documentCapabilities: HeadlessDocumentCapabilityProjection,
): HeadlessCapabilities;
/** @deprecated Temporary package-private compatibility for legacy headless writers. */
export function selectHeadlessCapabilities(
  state: LegacyHeadlessCapabilityState,
): HeadlessCapabilities;
export function selectHeadlessCapabilities(
  sessionOrLegacy: HeadlessSessionSnapshot | LegacyHeadlessCapabilityState,
  documentCapabilities?: HeadlessDocumentCapabilityProjection,
): HeadlessCapabilities {
  const selectedCount = selectSelectionCount(sessionOrLegacy as LegacyHeadlessCapabilityState);
  const canUndo = documentCapabilities
    ? selectCanUndo(documentCapabilities)
    : selectCanUndo(sessionOrLegacy as LegacyHeadlessCapabilityState);
  const canRedo = documentCapabilities
    ? selectCanRedo(documentCapabilities)
    : selectCanRedo(sessionOrLegacy as LegacyHeadlessCapabilityState);

  return Object.freeze({
    canUndo,
    canRedo,
    canPaste: selectCanPaste(sessionOrLegacy as LegacyHeadlessCapabilityState),
    hasSelection: selectedCount > 0,
    hasMultiSelection: selectedCount > 1,
    selectedCount,
  });
}
