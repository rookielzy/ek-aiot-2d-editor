import type {
  DeepReadonly,
  NodeInstance,
  PipeFlowControlValue,
  PipeGeometryData,
  PipeStylePatch,
} from "@ek-aiot/2d-editor-core";

import type { ControlDraftCommitResult } from "../controller/controlDraftCoordinator";
import { formatNumberForInput, parseFiniteNumber } from "../utils/numberInput";
import { useControlDraftSession } from "./useControlDraftSession";

export type FlowDraftField = "bindingKey" | "activeValues" | "reverseValues";
export type SpeedDraftField = "speed" | "speedBindingKey";

type ReadonlyNode = DeepReadonly<NodeInstance>;
type ReadonlyPipeGeometry = DeepReadonly<PipeGeometryData>;

const NO_OP_RESULT: ControlDraftCommitResult = Object.freeze({ status: "no-op" });

function resolvePipeGeometry(node: ReadonlyNode | null): ReadonlyPipeGeometry | null {
  const geometry = node?.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;
  return geometry;
}

function formatFlowValueList(values: readonly PipeFlowControlValue[] | undefined): string {
  if (!values || values.length === 0) return "";
  return values.map((value) => String(value)).join(", ");
}

export function parsePipeFlowValueList(raw: string): PipeFlowControlValue[] {
  const parts = raw
    .split(/[,，]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  return parts.map((token) => {
    const lowered = token.toLowerCase();
    if (lowered === "true") return true;
    if (lowered === "false") return false;
    return parseFiniteNumber(token) ?? token;
  });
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

  const bindingKeySession = useControlDraftSession({
    targetKey,
    fieldKey: "pipe.flowBindingKey",
    enabled: directionConfigEnabled,
    canonicalValue: geometry?.flowBindingKey ?? "",
    commit: (value) => commit({ flowBindingKey: value }),
  });
  const activeValuesSession = useControlDraftSession({
    targetKey,
    fieldKey: "pipe.flowActiveValues",
    enabled: directionConfigEnabled,
    canonicalValue: formatFlowValueList(geometry?.flowActiveValues),
    commit: (value) => commit({ flowActiveValues: parsePipeFlowValueList(value) }),
  });
  const reverseValuesSession = useControlDraftSession({
    targetKey,
    fieldKey: "pipe.flowReverseValues",
    enabled: directionConfigEnabled,
    canonicalValue: formatFlowValueList(geometry?.flowReverseValues),
    commit: (value) => commit({ flowReverseValues: parsePipeFlowValueList(value) }),
  });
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
  const speedBindingKeySession = useControlDraftSession({
    targetKey,
    fieldKey: "pipe.flowSpeedBindingKey",
    enabled: directionConfigEnabled && speedMode === "value",
    canonicalValue: geometry?.flowSpeedBindingKey ?? "",
    commit: (value) => commit({ flowSpeedBindingKey: value }),
  });

  function flowSession(field: FlowDraftField) {
    switch (field) {
      case "bindingKey":
        return bindingKeySession;
      case "activeValues":
        return activeValuesSession;
      case "reverseValues":
        return reverseValuesSession;
    }
  }

  function speedDraftSession(field: SpeedDraftField) {
    return field === "speed" ? speedSession : speedBindingKeySession;
  }

  return {
    flowDraft: {
      bindingKey: bindingKeySession.value,
      activeValues: activeValuesSession.value,
      reverseValues: reverseValuesSession.value,
    },
    speedDraft: {
      speed: speedSession.value,
      speedBindingKey: speedBindingKeySession.value,
    },
    directionConfigEnabled,
    speedMode,
    onFlowFocus: (field: FlowDraftField) => flowSession(field).begin(),
    onFlowInput: (field: FlowDraftField, raw: string) => flowSession(field).input(raw),
    onFlowBlur: (field: FlowDraftField) => flowSession(field).commit(),
    onFlowKeyDown: (field: FlowDraftField, event: React.KeyboardEvent<HTMLInputElement>) =>
      flowSession(field).onKeyDown(event),
    onSpeedFocus: (field: SpeedDraftField) => speedDraftSession(field).begin(),
    onSpeedInput: (field: SpeedDraftField, raw: string) => speedDraftSession(field).input(raw),
    onSpeedBlur: (field: SpeedDraftField) => speedDraftSession(field).commit(),
    onSpeedKeyDown: (field: SpeedDraftField, event: React.KeyboardEvent<HTMLInputElement>) =>
      speedDraftSession(field).onKeyDown(event),
  };
}
