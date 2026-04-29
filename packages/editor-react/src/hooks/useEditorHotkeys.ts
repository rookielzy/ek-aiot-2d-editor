import {
  EditorMode,
  isEditableTarget,
  resolveHeadlessHotkey,
  type HeadlessHotkeyCapabilities,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useRef } from "react";

import type { EditorController, EditorControllerSnapshot } from "../controller/editorController";
import { useEditorController, useEditorSnapshot } from "./useEditorController";

export type UseEditorHotkeysOptions = {
  enabled?: boolean | (() => boolean);
  window?: Window | null;
};

function resolveWindow(explicitWindow: Window | null | undefined): Window | undefined {
  if (explicitWindow === null) return undefined;
  if (explicitWindow) return explicitWindow;
  if (typeof window === "undefined") return undefined;
  return window;
}

function hasTextSelection(targetWindow: Window): boolean {
  const selection = targetWindow.getSelection();
  if (!selection) return false;
  return selection.toString().trim().length > 0;
}

function resolveEnabled(enabled: UseEditorHotkeysOptions["enabled"]): boolean {
  if (typeof enabled === "function") return enabled();
  return enabled !== false;
}

function toHotkeyCapabilities(snapshot: EditorControllerSnapshot): HeadlessHotkeyCapabilities {
  return {
    canUndo: snapshot.capabilities.canUndo,
    canRedo: snapshot.capabilities.canRedo,
    canPaste: snapshot.capabilities.canPaste,
    selectedCount: snapshot.capabilities.selectedCount,
  };
}

export function useEditorHotkeys(options: UseEditorHotkeysOptions = {}): void {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();

  const controllerRef = useRef<EditorController>(controller);
  controllerRef.current = controller;

  const snapshotRef = useRef<EditorControllerSnapshot>(snapshot);
  snapshotRef.current = snapshot;

  const enabledRef = useRef<UseEditorHotkeysOptions["enabled"]>(options.enabled);
  enabledRef.current = options.enabled;

  useEffect(() => {
    const targetWindow = resolveWindow(options.window);
    if (!targetWindow) return;
    const resolvedWindow = targetWindow;

    function onKeyDown(event: KeyboardEvent): void {
      const currentSnapshot = snapshotRef.current;
      const resolved = resolveHeadlessHotkey(event, {
        enabled: resolveEnabled(enabledRef.current) && currentSnapshot.mode === EditorMode.EDIT,
        hasTextSelection: hasTextSelection(resolvedWindow),
        isEditableTarget: isEditableTarget(event.target),
        capabilities: toHotkeyCapabilities(currentSnapshot),
      });

      if (!resolved.matched) return;
      if (resolved.preventDefault && event.cancelable) {
        event.preventDefault();
      }
      if (!resolved.action) return;

      controllerRef.current.actions.executeHotkeyAction(resolved.action);
    }

    resolvedWindow.addEventListener("keydown", onKeyDown);
    return () => {
      resolvedWindow.removeEventListener("keydown", onKeyDown);
    };
  }, [options.window]);
}
