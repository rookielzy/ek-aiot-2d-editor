import {
  shouldKeepRatioForRenderType,
  type DeepReadonly,
  type MaterialRenderType,
  type MoveNodesCommandPatch,
  type NodeInstance,
  type TransformNodesCommandPatch,
} from "@ek-aiot/2d-editor-core";
import { useMemo, useRef } from "react";

import type { ControlDraftCommitResult } from "../controller/controlDraftCoordinator";
import { formatNumberForInput, parseFiniteNumber } from "../utils/numberInput";
import { useControlDraftSession } from "./useControlDraftSession";

export type GeometryField = "x" | "y" | "width" | "height" | "rotation";

type ReadonlyNode = DeepReadonly<NodeInstance>;
type GeometryDraft = Record<GeometryField, string>;

const NO_OP_RESULT: ControlDraftCommitResult = Object.freeze({ status: "no-op" });

function formatGeometryField(node: ReadonlyNode | null, field: GeometryField): string {
  return node ? formatNumberForInput(node.visual[field]) : "";
}

function resolveAspectRatio(node: ReadonlyNode, renderType: MaterialRenderType | null): number {
  if (renderType === "circle" || renderType === "polygon") return 1;

  const width = node.visual.width;
  const height = node.visual.height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width === 0) return 1;

  const ratio = height / width;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

export function useGeometryDraft(params: {
  node: ReadonlyNode | null;
  renderType: MaterialRenderType | null;
  editable: boolean;
  moveNode: (nodeId: string, patch: MoveNodesCommandPatch["patch"]) => ControlDraftCommitResult;
  transformNode: (
    nodeId: string,
    patch: TransformNodesCommandPatch["patch"],
  ) => ControlDraftCommitResult;
}) {
  const nodeRef = useRef(params.node);
  nodeRef.current = params.node;
  const renderTypeRef = useRef(params.renderType);
  renderTypeRef.current = params.renderType;

  const targetKey = `node:${params.node?.id ?? "none"}:render:${params.renderType ?? "none"}`;
  const enabled = params.editable && params.node !== null;

  function commitField(field: GeometryField, raw: string): ControlDraftCommitResult {
    const node = nodeRef.current;
    const nextValue = parseFiniteNumber(raw);
    if (!node || nextValue === null) return NO_OP_RESULT;

    if (field === "x" || field === "y") {
      return params.moveNode(node.id, { [field]: nextValue });
    }

    if (
      (field === "width" || field === "height") &&
      shouldKeepRatioForRenderType(renderTypeRef.current)
    ) {
      const ratio = resolveAspectRatio(node, renderTypeRef.current);
      return params.transformNode(
        node.id,
        field === "width"
          ? { width: nextValue, height: nextValue * ratio }
          : { height: nextValue, width: nextValue / ratio },
      );
    }

    return params.transformNode(node.id, { [field]: nextValue });
  }

  const xSession = useControlDraftSession({
    targetKey,
    fieldKey: "geometry.x",
    enabled,
    canonicalValue: formatGeometryField(params.node, "x"),
    commit: (value) => commitField("x", value),
  });
  const ySession = useControlDraftSession({
    targetKey,
    fieldKey: "geometry.y",
    enabled,
    canonicalValue: formatGeometryField(params.node, "y"),
    commit: (value) => commitField("y", value),
  });
  const widthSession = useControlDraftSession({
    targetKey,
    fieldKey: "geometry.width",
    enabled,
    canonicalValue: formatGeometryField(params.node, "width"),
    commit: (value) => commitField("width", value),
  });
  const heightSession = useControlDraftSession({
    targetKey,
    fieldKey: "geometry.height",
    enabled,
    canonicalValue: formatGeometryField(params.node, "height"),
    commit: (value) => commitField("height", value),
  });
  const rotationSession = useControlDraftSession({
    targetKey,
    fieldKey: "geometry.rotation",
    enabled,
    canonicalValue: formatGeometryField(params.node, "rotation"),
    commit: (value) => commitField("rotation", value),
  });

  const keepRatio = useMemo(
    () => shouldKeepRatioForRenderType(params.renderType),
    [params.renderType],
  );
  const draft: GeometryDraft = {
    x: xSession.value,
    y: ySession.value,
    width: widthSession.value,
    height: heightSession.value,
    rotation: rotationSession.value,
  };
  if (keepRatio && params.node) {
    const ratio = resolveAspectRatio(params.node, params.renderType);
    if (widthSession.active) {
      const width = parseFiniteNumber(widthSession.value);
      if (width !== null) draft.height = formatNumberForInput(width * ratio);
    } else if (heightSession.active) {
      const height = parseFiniteNumber(heightSession.value);
      if (height !== null) draft.width = formatNumberForInput(height / ratio);
    }
  }

  function sessionFor(field: GeometryField) {
    switch (field) {
      case "x":
        return xSession;
      case "y":
        return ySession;
      case "width":
        return widthSession;
      case "height":
        return heightSession;
      case "rotation":
        return rotationSession;
    }
  }

  return {
    draft,
    keepRatio,
    onFocus: (field: GeometryField) => sessionFor(field).begin(),
    onInput: (field: GeometryField, raw: string) => sessionFor(field).input(raw),
    onBlur: (field: GeometryField) => sessionFor(field).commit(),
    onKeyDown: (field: GeometryField, event: React.KeyboardEvent<HTMLInputElement>) =>
      sessionFor(field).onKeyDown(event),
  };
}
