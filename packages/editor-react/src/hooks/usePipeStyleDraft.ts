import type { NodeInstance, PipeFlowControlValue, PipeGeometryData } from "@ek-aiot/2d-editor-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { formatNumberForInput, parseFiniteNumber } from "../utils/numberInput";

export type FlowDraftField = "bindingKey" | "activeValues" | "reverseValues";
export type SpeedDraftField = "speed" | "speedBindingKey";
type PipeStyleDraftPatch = Partial<
  Pick<
    PipeGeometryData,
    | "flowBindingKey"
    | "flowActiveValues"
    | "flowReverseValues"
    | "flowSpeed"
    | "flowSpeedBindingKey"
  >
>;

type FlowDraft = Record<FlowDraftField, string>;
type SpeedDraft = Record<SpeedDraftField, string>;

const EMPTY_FLOW_DRAFT: FlowDraft = {
  bindingKey: "",
  activeValues: "",
  reverseValues: "",
};

const EMPTY_SPEED_DRAFT: SpeedDraft = {
  speed: "",
  speedBindingKey: "",
};

function resolvePipeGeometry(node: NodeInstance | null): PipeGeometryData | null {
  const geometry = node?.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;
  return geometry;
}

function formatFlowValueList(values: PipeFlowControlValue[] | undefined): string {
  if (!values || values.length === 0) return "";
  return values.map((value) => String(value)).join(", ");
}

function createFlowDraft(node: NodeInstance | null): FlowDraft {
  const geometry = resolvePipeGeometry(node);
  if (!geometry) return { ...EMPTY_FLOW_DRAFT };
  return {
    bindingKey: geometry.flowBindingKey ?? "",
    activeValues: formatFlowValueList(geometry.flowActiveValues),
    reverseValues: formatFlowValueList(geometry.flowReverseValues),
  };
}

function createSpeedDraft(node: NodeInstance | null): SpeedDraft {
  const geometry = resolvePipeGeometry(node);
  if (!geometry) return { ...EMPTY_SPEED_DRAFT };
  return {
    speed: formatNumberForInput(geometry.flowSpeed ?? Number.NaN),
    speedBindingKey: geometry.flowSpeedBindingKey ?? "",
  };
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
  node: NodeInstance | null;
  editable: boolean;
  patchPipeGeometryStyle: (patch: PipeStyleDraftPatch) => void;
}) {
  const [flowDraft, setFlowDraft] = useState<FlowDraft>(() => createFlowDraft(params.node));
  const [speedDraft, setSpeedDraft] = useState<SpeedDraft>(() => createSpeedDraft(params.node));
  const flowEditingFieldRef = useRef<FlowDraftField | null>(null);
  const speedEditingFieldRef = useRef<SpeedDraftField | null>(null);

  const nodeRef = useRef(params.node);
  nodeRef.current = params.node;

  const pipeGeometry = resolvePipeGeometry(params.node);
  const flowEnabled = pipeGeometry?.flowEnabled ?? false;
  const directionConfigEnabled = Boolean(pipeGeometry) && flowEnabled && params.editable;
  const speedMode = pipeGeometry?.flowSpeedMode === "value" ? "value" : "fixed";

  const syncFlowDraft = useCallback((node: NodeInstance | null) => {
    setFlowDraft(createFlowDraft(node));
  }, []);

  const syncSpeedDraft = useCallback((node: NodeInstance | null) => {
    setSpeedDraft(createSpeedDraft(node));
  }, []);

  useEffect(() => {
    flowEditingFieldRef.current = null;
    speedEditingFieldRef.current = null;
    syncFlowDraft(params.node);
    syncSpeedDraft(params.node);
  }, [params.node?.id, syncFlowDraft, syncSpeedDraft]);

  useEffect(() => {
    if (flowEditingFieldRef.current !== null || speedEditingFieldRef.current !== null) return;
    syncFlowDraft(params.node);
    syncSpeedDraft(params.node);
  }, [params.node, syncFlowDraft, syncSpeedDraft]);

  useEffect(() => {
    if (params.editable) return;
    flowEditingFieldRef.current = null;
    speedEditingFieldRef.current = null;
    syncFlowDraft(params.node);
    syncSpeedDraft(params.node);
  }, [params.editable, params.node, syncFlowDraft, syncSpeedDraft]);

  function commitFlowField(field: FlowDraftField): void {
    if (!directionConfigEnabled) {
      syncFlowDraft(nodeRef.current);
      return;
    }

    if (field === "bindingKey") {
      params.patchPipeGeometryStyle({ flowBindingKey: flowDraft.bindingKey });
    } else if (field === "activeValues") {
      params.patchPipeGeometryStyle({
        flowActiveValues: parsePipeFlowValueList(flowDraft.activeValues),
      });
    } else {
      params.patchPipeGeometryStyle({
        flowReverseValues: parsePipeFlowValueList(flowDraft.reverseValues),
      });
    }
  }

  function commitSpeedField(field: SpeedDraftField): void {
    if (!directionConfigEnabled) {
      syncSpeedDraft(nodeRef.current);
      return;
    }

    if (field === "speedBindingKey") {
      if (speedMode !== "value") return;
      params.patchPipeGeometryStyle({ flowSpeedBindingKey: speedDraft.speedBindingKey });
      return;
    }

    const trimmed = speedDraft.speed.trim();
    if (trimmed.length === 0) {
      params.patchPipeGeometryStyle({ flowSpeed: undefined });
      return;
    }

    const speed = parseFiniteNumber(trimmed);
    if (speed === null) {
      syncSpeedDraft(nodeRef.current);
      return;
    }
    params.patchPipeGeometryStyle({ flowSpeed: speed });
  }

  const api = useMemo(
    () => ({
      flowDraft,
      speedDraft,
      directionConfigEnabled,
      speedMode,
      onFlowFocus: (field: FlowDraftField) => {
        flowEditingFieldRef.current = field;
      },
      onFlowInput: (field: FlowDraftField, raw: string) => {
        setFlowDraft((prev) => ({ ...prev, [field]: raw }));
      },
      onFlowBlur: (field: FlowDraftField) => {
        flowEditingFieldRef.current = null;
        commitFlowField(field);
      },
      onFlowKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          syncFlowDraft(nodeRef.current);
        }
      },
      onSpeedFocus: (field: SpeedDraftField) => {
        speedEditingFieldRef.current = field;
      },
      onSpeedInput: (field: SpeedDraftField, raw: string) => {
        setSpeedDraft((prev) => ({ ...prev, [field]: raw }));
      },
      onSpeedBlur: (field: SpeedDraftField) => {
        speedEditingFieldRef.current = null;
        commitSpeedField(field);
      },
      onSpeedKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          syncSpeedDraft(nodeRef.current);
        }
      },
    }),
    [flowDraft, speedDraft, directionConfigEnabled, speedMode],
  );

  return api;
}
