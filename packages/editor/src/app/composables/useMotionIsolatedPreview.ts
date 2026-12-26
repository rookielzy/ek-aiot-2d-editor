import { shallowRef, type ShallowRef } from "vue";
import {
  allowsIllustration,
  isIllustrativeRotation,
  type DocumentChangeEvent,
  type MotionPreview,
  type RotationRule,
} from "@ek-aiot/2d-editor-core";

import type { IsolatedMotionPreviewState } from "../rotationEditor";

export type IsolatedPreviewControlAction =
  | "trigger"
  | "stop"
  | "reset"
  | { readonly paused?: boolean; readonly scope?: MotionPreview["scope"] };

export interface UseMotionIsolatedPreviewOptions {
  readonly isEditable: () => boolean;
  readonly applyStagePreview: (preview: MotionPreview | null, action?: "trigger" | "stop") => void;
  readonly onPreviewStart?: () => void;
}

export interface MotionIsolatedPreviewController {
  readonly isolatedPreview: ShallowRef<IsolatedMotionPreviewState | null>;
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
  const isolatedPreview = shallowRef<IsolatedMotionPreviewState | null>(null);
  let quickPreviewNodeId: string | null = null;

  function clearQuickPreview(): void {
    if (quickPreviewNodeId === null) return;
    quickPreviewNodeId = null;
    if (!isolatedPreview.value) {
      options.applyStagePreview(null);
    }
  }

  function setIsolatedPreview(
    next: IsolatedMotionPreviewState | null,
    action?: "trigger" | "stop",
  ): void {
    if (next) {
      if (!options.isEditable()) return;
      quickPreviewNodeId = null;
      options.onPreviewStart?.();
      isolatedPreview.value = next;
      options.applyStagePreview(next.preview, action);
      return;
    }
    const hadActive = isolatedPreview.value !== null || quickPreviewNodeId !== null;
    isolatedPreview.value = null;
    quickPreviewNodeId = null;
    if (hadActive) {
      options.applyStagePreview(null);
    }
  }

  function controlIsolatedPreview(action: IsolatedPreviewControlAction): void {
    const active = isolatedPreview.value;
    if (!active || !options.isEditable()) return;
    if (action === "reset") {
      options.applyStagePreview(null);
      options.applyStagePreview(active.preview);
      return;
    }
    if (action === "trigger" || action === "stop") {
      options.applyStagePreview(active.preview, action);
      return;
    }
    const nextPreview: MotionPreview = {
      ...active.preview,
      ...(action.paused !== undefined ? { paused: action.paused } : {}),
      ...(action.scope !== undefined ? { scope: action.scope } : {}),
    };
    isolatedPreview.value = { ...active, preview: nextPreview };
    options.applyStagePreview(nextPreview);
  }

  function setQuickRotationPreview(nodeId: string, rotation: RotationRule | null): void {
    if (!options.isEditable()) {
      clearQuickPreview();
      return;
    }
    if (isolatedPreview.value) return;
    if (rotation?.enabled) {
      options.onPreviewStart?.();
      quickPreviewNodeId = nodeId;
      options.applyStagePreview({
        nodeId,
        rotation,
        scope: "rule",
        paused: false,
        rate: 1,
        sample: rotation.feedback?.running,
      });
      return;
    }
    if (quickPreviewNodeId === nodeId) {
      quickPreviewNodeId = null;
      options.applyStagePreview(null);
    }
  }

  function clearAll(): void {
    setIsolatedPreview(null);
  }

  function handleDocumentChange(event: DocumentChangeEvent): void {
    const active = isolatedPreview.value;
    if (!active) {
      if (quickPreviewNodeId) {
        const nodeExists = event.document.nodes.some((item) => item.id === quickPreviewNodeId);
        if (event.kind === "lifecycle" || event.commandType === "document.replace" || !nodeExists) {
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
  }

  function handleSelectionChange(selectedIds: readonly string[]): void {
    if (
      isolatedPreview.value &&
      (selectedIds.length !== 1 || selectedIds[0] !== isolatedPreview.value.nodeId)
    ) {
      setIsolatedPreview(null);
    }
    if (quickPreviewNodeId && (selectedIds.length !== 1 || selectedIds[0] !== quickPreviewNodeId)) {
      clearQuickPreview();
    }
  }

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
