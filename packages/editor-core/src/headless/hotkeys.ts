import { isEditableTarget as defaultIsEditableTarget } from "../utils/dom";

import { copySelectedNodes, deleteSelectedNodes, pasteClipboard } from "./clipboard";
import { redoHistory, undoHistory } from "./history";
import { nudgeSelectedNodes, setSelectedNodesVisible } from "./nodesVisual";
import { selectHeadlessCapabilities } from "./selectors";
import type { HeadlessState } from "./state";

const NUDGE_STEP = 2;
const NUDGE_FINE_STEP = 0.5;
const NUDGE_ACCELERATED_MULTIPLIER = 10;

export interface HeadlessHotkeyCapabilities {
  canUndo: boolean;
  canRedo: boolean;
  canPaste: boolean;
  selectedCount: number;
}

export type HeadlessHotkeyAction =
  | { kind: "copy-selected" }
  | { kind: "paste-clipboard" }
  | { kind: "delete-selected" }
  | { kind: "undo" }
  | { kind: "redo" }
  | { kind: "set-selected-visible"; visible: boolean }
  | { kind: "nudge"; dx: number; dy: number };

export interface HeadlessHotkeyEvent {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  cancelable: boolean;
  target: EventTarget | null;
  preventDefault?: () => void;
}

export interface ResolveHeadlessHotkeyOptions {
  capabilities: HeadlessHotkeyCapabilities;
  enabled?: boolean;
  hasTextSelection?: boolean;
  isEditableTarget?: boolean;
}

export interface ResolvedHeadlessHotkey {
  matched: boolean;
  preventDefault: boolean;
  action: HeadlessHotkeyAction | null;
}

export interface DispatchHeadlessHotkeyOptions {
  enabled?: () => boolean;
  hasTextSelection?: () => boolean;
  isEditableTarget?: (target: EventTarget | null) => boolean;
}

export interface DispatchHeadlessHotkeyResult extends ResolvedHeadlessHotkey {
  executed: boolean;
}

export interface CreateWindowHotkeysControllerOptions extends DispatchHeadlessHotkeyOptions {
  state: HeadlessState;
  window?: Window | null;
}

export interface WindowHotkeysController {
  start: () => void;
  stop: () => void;
  isActive: () => boolean;
}

function noMatchResult(): ResolvedHeadlessHotkey {
  return {
    matched: false,
    preventDefault: false,
    action: null,
  };
}

function resolveNudgeDistance(event: HeadlessHotkeyEvent): number {
  const base = event.altKey ? NUDGE_FINE_STEP : NUDGE_STEP;
  return event.shiftKey ? base * NUDGE_ACCELERATED_MULTIPLIER : base;
}

function resolveNudgeAction(
  event: HeadlessHotkeyEvent,
): Extract<HeadlessHotkeyAction, { kind: "nudge" }> | null {
  const distance = resolveNudgeDistance(event);

  switch (event.key.toLowerCase()) {
    case "arrowup":
      return { kind: "nudge", dx: 0, dy: -distance };
    case "arrowdown":
      return { kind: "nudge", dx: 0, dy: distance };
    case "arrowleft":
      return { kind: "nudge", dx: -distance, dy: 0 };
    case "arrowright":
      return { kind: "nudge", dx: distance, dy: 0 };
    default:
      return null;
  }
}

export function resolveHotkeyCapabilitiesFromState(
  state: HeadlessState,
): HeadlessHotkeyCapabilities {
  const capabilities = selectHeadlessCapabilities(state);
  return {
    canUndo: capabilities.canUndo,
    canRedo: capabilities.canRedo,
    canPaste: capabilities.canPaste,
    selectedCount: capabilities.selectedCount,
  };
}

export function resolveHeadlessHotkey(
  event: HeadlessHotkeyEvent,
  options: ResolveHeadlessHotkeyOptions,
): ResolvedHeadlessHotkey {
  if (options.enabled === false) return noMatchResult();
  if (options.isEditableTarget) return noMatchResult();

  const key = event.key.toLowerCase();
  const { capabilities } = options;

  const nudgeAction = !event.metaKey && !event.ctrlKey ? resolveNudgeAction(event) : null;
  if (nudgeAction) {
    return {
      matched: true,
      preventDefault: true,
      action: capabilities.selectedCount > 0 ? nudgeAction : null,
    };
  }

  if (key === "delete") {
    if (capabilities.selectedCount === 0) return noMatchResult();
    return {
      matched: true,
      preventDefault: true,
      action: { kind: "delete-selected" },
    };
  }

  const plainHotkey = !event.metaKey && !event.ctrlKey && !event.altKey;
  if (plainHotkey && key === "h") {
    if (capabilities.selectedCount < 2) return noMatchResult();
    return {
      matched: true,
      preventDefault: true,
      action: { kind: "set-selected-visible", visible: event.shiftKey },
    };
  }

  const modifierPressed = event.metaKey || event.ctrlKey;
  if (modifierPressed && key === "c") {
    if (options.hasTextSelection) return noMatchResult();
    if (capabilities.selectedCount === 0) return noMatchResult();
    return {
      matched: true,
      preventDefault: true,
      action: { kind: "copy-selected" },
    };
  }

  if (modifierPressed && key === "v") {
    if (!capabilities.canPaste) return noMatchResult();
    return {
      matched: true,
      preventDefault: true,
      action: { kind: "paste-clipboard" },
    };
  }

  if (event.metaKey) {
    if (key === "z" && !event.shiftKey) {
      if (!capabilities.canUndo) return noMatchResult();
      return {
        matched: true,
        preventDefault: true,
        action: { kind: "undo" },
      };
    }

    if (key === "z" && event.shiftKey) {
      if (!capabilities.canRedo) return noMatchResult();
      return {
        matched: true,
        preventDefault: true,
        action: { kind: "redo" },
      };
    }

    return noMatchResult();
  }

  if (!event.ctrlKey) return noMatchResult();

  if (key === "z" && !event.shiftKey) {
    if (!capabilities.canUndo) return noMatchResult();
    return {
      matched: true,
      preventDefault: true,
      action: { kind: "undo" },
    };
  }

  const redoHit = key === "y" || (key === "z" && event.shiftKey);
  if (!redoHit || !capabilities.canRedo) return noMatchResult();
  return {
    matched: true,
    preventDefault: true,
    action: { kind: "redo" },
  };
}

export function executeHeadlessHotkeyAction(
  state: HeadlessState,
  action: HeadlessHotkeyAction,
): void {
  switch (action.kind) {
    case "copy-selected":
      copySelectedNodes(state);
      return;
    case "paste-clipboard":
      pasteClipboard(state);
      return;
    case "delete-selected":
      deleteSelectedNodes(state);
      return;
    case "undo":
      undoHistory(state);
      return;
    case "redo":
      redoHistory(state);
      return;
    case "set-selected-visible":
      setSelectedNodesVisible(state, action.visible);
      return;
    case "nudge":
      nudgeSelectedNodes(state, { dx: action.dx, dy: action.dy });
      return;
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export function hasWindowTextSelection(targetWindow?: Window): boolean {
  const resolvedWindow = targetWindow ?? (typeof window !== "undefined" ? window : undefined);
  if (!resolvedWindow) return false;

  const selection = resolvedWindow.getSelection();
  if (!selection) return false;
  return selection.toString().trim().length > 0;
}

export function dispatchHeadlessHotkey(
  state: HeadlessState,
  event: HeadlessHotkeyEvent,
  options: DispatchHeadlessHotkeyOptions = {},
): DispatchHeadlessHotkeyResult {
  const enabled = options.enabled ? options.enabled() : true;
  const isEditableTarget = options.isEditableTarget ?? defaultIsEditableTarget;

  const resolved = resolveHeadlessHotkey(event, {
    enabled,
    hasTextSelection: options.hasTextSelection ? options.hasTextSelection() : false,
    isEditableTarget: isEditableTarget(event.target),
    capabilities: resolveHotkeyCapabilitiesFromState(state),
  });

  if (!resolved.matched) {
    return {
      matched: false,
      preventDefault: false,
      action: null,
      executed: false,
    };
  }

  let prevented = false;
  if (resolved.preventDefault && event.cancelable && typeof event.preventDefault === "function") {
    event.preventDefault();
    prevented = true;
  }

  if (!resolved.action) {
    return {
      matched: true,
      preventDefault: prevented,
      action: null,
      executed: false,
    };
  }

  executeHeadlessHotkeyAction(state, resolved.action);
  return {
    matched: true,
    preventDefault: prevented,
    action: resolved.action,
    executed: true,
  };
}

function resolveWindow(explicitWindow: Window | null | undefined): Window | undefined {
  if (explicitWindow === null) return undefined;
  if (typeof explicitWindow !== "undefined") return explicitWindow;
  if (typeof window === "undefined") return undefined;
  return window;
}

export function createWindowHotkeysController(
  options: CreateWindowHotkeysControllerOptions,
): WindowHotkeysController {
  const targetWindow = resolveWindow(options.window);
  let active = false;

  const hasTextSelection = options.hasTextSelection ?? (() => hasWindowTextSelection(targetWindow));
  const onKeyDown = (event: KeyboardEvent) => {
    dispatchHeadlessHotkey(options.state, event, {
      enabled: options.enabled,
      hasTextSelection,
      isEditableTarget: options.isEditableTarget,
    });
  };

  return {
    start: () => {
      if (active) return;
      if (!targetWindow) return;
      targetWindow.addEventListener("keydown", onKeyDown);
      active = true;
    },
    stop: () => {
      if (!active) return;
      if (!targetWindow) return;
      targetWindow.removeEventListener("keydown", onKeyDown);
      active = false;
    },
    isActive: () => active,
  };
}
