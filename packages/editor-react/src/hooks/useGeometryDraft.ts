import {
  shouldKeepRatioForRenderType,
  type MaterialRenderType,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { formatNumberForInput, parseFiniteNumber } from "../utils/numberInput";

export type GeometryField = "x" | "y" | "width" | "height" | "rotation";

type GeometryDraft = Record<GeometryField, string>;

const EMPTY_DRAFT: GeometryDraft = {
  x: "",
  y: "",
  width: "",
  height: "",
  rotation: "",
};

function createDraftFromNode(node: NodeInstance | null): GeometryDraft {
  if (!node) return { ...EMPTY_DRAFT };
  return {
    x: formatNumberForInput(node.visual.x),
    y: formatNumberForInput(node.visual.y),
    width: formatNumberForInput(node.visual.width),
    height: formatNumberForInput(node.visual.height),
    rotation: formatNumberForInput(node.visual.rotation),
  };
}

function resolveAspectRatio(node: NodeInstance, renderType: MaterialRenderType | null): number {
  if (renderType === "circle" || renderType === "polygon") return 1;

  const width = node.visual.width;
  const height = node.visual.height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width === 0) return 1;

  const ratio = height / width;
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return ratio;
}

export function useGeometryDraft(params: {
  node: NodeInstance | null;
  renderType: MaterialRenderType | null;
  editable: boolean;
  patchVisual: (patch: Partial<NodeInstance["visual"]>) => void;
}) {
  const [draft, setDraft] = useState<GeometryDraft>(() => createDraftFromNode(params.node));
  const draftRef = useRef(draft);
  const editingFieldRef = useRef<GeometryField | null>(null);

  const nodeRef = useRef(params.node);
  nodeRef.current = params.node;

  const renderTypeRef = useRef(params.renderType);
  renderTypeRef.current = params.renderType;

  const keepRatio = useMemo(
    () => shouldKeepRatioForRenderType(params.renderType),
    [params.renderType],
  );

  const syncDraftFromNode = useCallback((node: NodeInstance | null) => {
    const next = createDraftFromNode(node);
    draftRef.current = next;
    setDraft(next);
  }, []);

  useEffect(() => {
    editingFieldRef.current = null;
    syncDraftFromNode(params.node);
  }, [params.node?.id, syncDraftFromNode]);

  useEffect(() => {
    if (editingFieldRef.current !== null) return;
    syncDraftFromNode(params.node);
  }, [params.node, syncDraftFromNode]);

  useEffect(() => {
    if (params.editable) return;
    editingFieldRef.current = null;
    syncDraftFromNode(params.node);
  }, [params.editable, params.node, syncDraftFromNode]);

  function onFocus(field: GeometryField): void {
    editingFieldRef.current = field;
  }

  function onInput(field: GeometryField, raw: string): void {
    setDraft((prev) => {
      const next = { ...prev, [field]: raw };
      const node = nodeRef.current;
      if (!node || (field !== "width" && field !== "height")) {
        draftRef.current = next;
        return next;
      }
      if (!shouldKeepRatioForRenderType(renderTypeRef.current)) {
        draftRef.current = next;
        return next;
      }

      const value = parseFiniteNumber(raw);
      if (value === null) {
        draftRef.current = next;
        return next;
      }

      const ratio = resolveAspectRatio(node, renderTypeRef.current);
      if (field === "width") next.height = formatNumberForInput(value * ratio);
      else next.width = formatNumberForInput(value / ratio);
      draftRef.current = next;
      return next;
    });
  }

  function commitField(field: GeometryField): void {
    const node = nodeRef.current;
    if (!node) return;

    const nextValue = parseFiniteNumber(draftRef.current[field]);
    if (nextValue === null) {
      syncDraftFromNode(node);
      return;
    }

    const patch: Partial<NodeInstance["visual"]> = {};
    if (field === "x" || field === "y" || field === "rotation") {
      patch[field] = nextValue;
    } else if (shouldKeepRatioForRenderType(renderTypeRef.current)) {
      const ratio = resolveAspectRatio(node, renderTypeRef.current);
      if (field === "width") {
        patch.width = nextValue;
        patch.height = nextValue * ratio;
      } else {
        patch.height = nextValue;
        patch.width = nextValue / ratio;
      }
    } else {
      patch[field] = nextValue;
    }

    params.patchVisual(patch);
  }

  function onBlur(field: GeometryField): void {
    editingFieldRef.current = null;
    const node = nodeRef.current;
    if (!node) return;
    if (!params.editable) {
      syncDraftFromNode(node);
      return;
    }
    commitField(field);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      syncDraftFromNode(nodeRef.current);
    }
  }

  return { draft, keepRatio, onFocus, onInput, onBlur, onKeyDown };
}
