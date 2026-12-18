import type {
  DeepReadonly,
  NodeInstance,
  PipeGeometryData,
  PipeStylePatch,
} from "@ek-aiot/2d-editor-core";

import type { ControlDraftCommitResult } from "../controller/controlDraftCoordinator";
import { formatNumberForInput, parseFiniteNumber } from "../utils/numberInput";
import { useControlDraftSession } from "./useControlDraftSession";

type ReadonlyNode = DeepReadonly<NodeInstance>;
type ReadonlyPipeGeometry = DeepReadonly<PipeGeometryData>;

const NO_OP_RESULT: ControlDraftCommitResult = Object.freeze({ status: "no-op" });

function resolvePipeGeometry(node: ReadonlyNode | null): ReadonlyPipeGeometry | null {
  const geometry = node?.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;
  return geometry;
}

export function usePipeStyleDraft(params: {
  node: ReadonlyNode | null;
  editable: boolean;
  patchPipeGeometryStyle: (nodeId: string, patch: PipeStylePatch) => ControlDraftCommitResult;
}) {
  const geometry = resolvePipeGeometry(params.node);
  const flowEnabled = geometry?.flowEnabled ?? false;
  const directionConfigEnabled = Boolean(geometry) && flowEnabled && params.editable;
  const speedMode = geometry?.flowSpeedMode === "value" ? "value" : "fixed";
  const targetKey = `pipe:${params.node?.id ?? "none"}`;

  function commit(patch: PipeStylePatch): ControlDraftCommitResult {
    const nodeId = params.node?.id;
    return nodeId ? params.patchPipeGeometryStyle(nodeId, patch) : NO_OP_RESULT;
  }

  const speedSession = useControlDraftSession({
    targetKey,
    fieldKey: "pipe.flowSpeed",
    enabled: directionConfigEnabled,
    canonicalValue: formatNumberForInput(geometry?.flowSpeed ?? Number.NaN),
    commit: (value) => {
      const trimmed = value.trim();
      if (trimmed.length === 0) return commit({ flowSpeed: undefined });
      const speed = parseFiniteNumber(trimmed);
      return speed === null ? NO_OP_RESULT : commit({ flowSpeed: speed });
    },
  });

  return {
    speedDraft: {
      speed: speedSession.value,
    },
    directionConfigEnabled,
    speedMode,
    onSpeedFocus: () => speedSession.begin(),
    onSpeedInput: (raw: string) => speedSession.input(raw),
    onSpeedBlur: () => speedSession.commit(),
    onSpeedKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => speedSession.onKeyDown(event),
  };
}
