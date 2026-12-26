import { useCallback, useRef, useState } from "react";
import {
  allowsIllustration,
  isIllustrativeRotation,
  type DocumentChangeEvent,
  type MotionPreview,
  type RotationRule,
} from "@ek-aiot/2d-editor-core";

import type { IsolatedMotionPreviewState, IsolatedPreviewControlAction } from "../motionNavigation";

export interface UseMotionIsolatedPreviewOptions {
  readonly isEditable: () => boolean;
  readonly applyStagePreview: (preview: MotionPreview | null, action?: "trigger" | "stop") => void;
  readonly onPreviewStart?: () => void;
}

export interface MotionIsolatedPreviewController {
  readonly isolatedPreview: IsolatedMotionPreviewState | null;
  readonly setIsolatedPreview: (
    next: IsolatedMotionPreviewState | null,
    action?: "trigger" | "stop",
  ) => void;
  readonly controlIsolatedPreview: (action: IsolatedPreviewControlAction) => void;
  readonly setQuickRotationPreview: (nodeId: string, rotation: RotationRule | null) => void;
  readonly clearAll: () => void;
  readonly handleDocumentChange: (event: DocumentChangeEvent) => void;
  readonly handleSelectionChange: (selectedIds: readonly string[]) => void;
}

export function useMotionIsolatedPreview(
  options: UseMotionIsolatedPreviewOptions,
): MotionIsolatedPreviewController {
  const [isolatedPreview, setIsolatedPreviewState] = useState<IsolatedMotionPreviewState | null>(
    null,
  );
  const isolatedPreviewRef = useRef<IsolatedMotionPreviewState | null>(null);
  const quickPreviewNodeIdRef = useRef<string | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const clearQuickPreview = useCallback((): void => {
    if (quickPreviewNodeIdRef.current === null) return;
    quickPreviewNodeIdRef.current = null;
    if (!isolatedPreviewRef.current) {
      optionsRef.current.applyStagePreview(null);
    }
  }, []);

  const setIsolatedPreview = useCallback(
    (next: IsolatedMotionPreviewState | null, action?: "trigger" | "stop"): void => {
      if (next) {
        if (!optionsRef.current.isEditable()) return;
        quickPreviewNodeIdRef.current = null;
        optionsRef.current.onPreviewStart?.();
        isolatedPreviewRef.current = next;
        setIsolatedPreviewState(next);
        optionsRef.current.applyStagePreview(next.preview, action);
        return;
      }
      const hadActive =
        isolatedPreviewRef.current !== null || quickPreviewNodeIdRef.current !== null;
      isolatedPreviewRef.current = null;
      quickPreviewNodeIdRef.current = null;
      setIsolatedPreviewState(null);
      if (hadActive) {
        optionsRef.current.applyStagePreview(null);
      }
    },
    [],
  );

  const controlIsolatedPreview = useCallback((action: IsolatedPreviewControlAction): void => {
    const active = isolatedPreviewRef.current;
    if (!active || !optionsRef.current.isEditable()) return;
    if (action === "reset") {
      optionsRef.current.applyStagePreview(null);
      optionsRef.current.applyStagePreview(active.preview);
      return;
    }
    if (action === "trigger" || action === "stop") {
      optionsRef.current.applyStagePreview(active.preview, action);
      return;
    }
    const nextPreview: MotionPreview = {
      ...active.preview,
      ...(action.paused !== undefined ? { paused: action.paused } : {}),
      ...(action.scope !== undefined ? { scope: action.scope } : {}),
    };
    const nextState: IsolatedMotionPreviewState = { ...active, preview: nextPreview };
    isolatedPreviewRef.current = nextState;
    setIsolatedPreviewState(nextState);
    optionsRef.current.applyStagePreview(nextPreview);
  }, []);

  const setQuickRotationPreview = useCallback(
    (nodeId: string, rotation: RotationRule | null): void => {
      if (!optionsRef.current.isEditable()) {
        clearQuickPreview();
        return;
      }
      if (isolatedPreviewRef.current) return;
      if (rotation?.enabled) {
        optionsRef.current.onPreviewStart?.();
        quickPreviewNodeIdRef.current = nodeId;
        optionsRef.current.applyStagePreview({
          nodeId,
          rotation,
          scope: "rule",
          paused: false,
          rate: 1,
          sample: rotation.feedback?.running,
        });
        return;
      }
      if (quickPreviewNodeIdRef.current === nodeId) {
        quickPreviewNodeIdRef.current = null;
        optionsRef.current.applyStagePreview(null);
      }
    },
    [clearQuickPreview],
  );

  const clearAll = useCallback((): void => {
    setIsolatedPreview(null);
  }, [setIsolatedPreview]);

  const handleDocumentChange = useCallback(
    (event: DocumentChangeEvent): void => {
      const active = isolatedPreviewRef.current;
      if (!active) {
        if (quickPreviewNodeIdRef.current) {
          const nodeExists = event.document.nodes.some(
            (item) => item.id === quickPreviewNodeIdRef.current,
          );
          if (
            event.kind === "lifecycle" ||
            event.commandType === "document.replace" ||
            !nodeExists
          ) {
            clearQuickPreview();
          }
        }
        return;
      }
      const targetNode = event.document.nodes.find((item) => item.id === active.nodeId);
      const preview = active.preview;
      const illustrativeDisallowed =
        !allowsIllustration(event.document.canvas.motion?.purpose) &&
        (("transform" in preview && Boolean(preview.transform)) ||
          ("rotation" in preview &&
            preview.rotation !== undefined &&
            isIllustrativeRotation(preview.rotation)));
      if (
        event.kind === "lifecycle" ||
        event.commandType === "document.replace" ||
        !targetNode ||
        illustrativeDisallowed
      ) {
        setIsolatedPreview(null);
      }
    },
    [clearQuickPreview, setIsolatedPreview],
  );

  const handleSelectionChange = useCallback(
    (selectedIds: readonly string[]): void => {
      const active = isolatedPreviewRef.current;
      if (active && (selectedIds.length !== 1 || selectedIds[0] !== active.nodeId)) {
        setIsolatedPreview(null);
      }
      if (
        quickPreviewNodeIdRef.current &&
        (selectedIds.length !== 1 || selectedIds[0] !== quickPreviewNodeIdRef.current)
      ) {
        clearQuickPreview();
      }
    },
    [clearQuickPreview, setIsolatedPreview],
  );

  return {
    isolatedPreview,
    setIsolatedPreview,
    controlIsolatedPreview,
    setQuickRotationPreview,
    clearAll,
    handleDocumentChange,
    handleSelectionChange,
  };
}
