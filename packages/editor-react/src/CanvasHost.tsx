import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  EditorMode,
  createStage,
  type EditorTool,
  type MaterialItem,
  type NodeInstance,
  type PipePoint,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
} from "@ek-aiot/2d-editor-core";
import type { CSSProperties, DragEvent } from "react";
import { useEffect, useMemo, useRef } from "react";

import { useEditorController, useEditorSnapshot } from "./hooks/useEditorController";
import { getMaterialDragPayload } from "./utils/materialDnd";
import { syncStageFromControllerSnapshot, type StageSyncAppliedState } from "./utils/stageSync";

export type CanvasHostProps = {
  className?: string;
  style?: CSSProperties;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  onStageHandleChange?: (handle: StageHandle | null) => void;
};

function clampSize(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.round(value));
}

export function CanvasHost(props: CanvasHostProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();

  const resolvedUiTheme = props.uiTheme ?? DEFAULT_STAGE_UI_THEME;
  const resolvedUiMessages = props.uiMessages ?? DEFAULT_STAGE_UI_MESSAGES;

  const stageHandleChangeRef = useRef(props.onStageHandleChange);
  stageHandleChangeRef.current = props.onStageHandleChange;

  const controllerRef = useRef(controller);
  controllerRef.current = controller;

  const modeRef = useRef(snapshot.mode);
  modeRef.current = snapshot.mode;

  const stageRef = useRef<StageHandle | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const appliedRef = useRef<StageSyncAppliedState | null>(null);
  const materialsRef = useRef<MaterialItem[]>(snapshot.materials);

  const stageCallbacks = useMemo(() => {
    return {
      onSelectionChange: (ids: string[]) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        controllerRef.current.actions.setSelectedNodeIds(ids);
      },
      onNodesVisualPatch: (
        patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
      ) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        controllerRef.current.actions.patchNodesVisual(patches);
      },
      onNodeTextPatch: (payload: { id: string; text: string }) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        controllerRef.current.actions.patchNodeText(payload);
      },
      onPipeDrawCommit: (payload: { pointsWorld: PipePoint[] }) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const pipeId = controllerRef.current.actions.addPipeFromWorldPoints({
          points: payload.pointsWorld,
        });
        if (!pipeId) return;
        controllerRef.current.actions.setSelectedNodeIds([pipeId]);
      },
      onPipeEditCommit: (payload: { id: string; pointsWorld: PipePoint[] }) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        controllerRef.current.actions.patchPipeFromWorldPoints({
          id: payload.id,
          pointsWorld: payload.pointsWorld,
        });
      },
      onToolRequest: (tool: EditorTool) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        controllerRef.current.actions.setActiveTool(tool);
      },
    } as const;
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const stage = createStage(container, {
      mode: snapshot.mode,
      uiTheme: resolvedUiTheme,
      uiMessages: resolvedUiMessages,
      resolveMaterialByType: (type) => {
        return materialsRef.current.find((item) => item.type === type) ?? null;
      },
      ...stageCallbacks,
    });

    stageRef.current = stage;
    stageHandleChangeRef.current?.(stage);

    let resizeObserver: ResizeObserver | null = null;
    let resizeRaf = 0;

    function scheduleResize(): void {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        const currentContainer = containerRef.current;
        const currentStage = stageRef.current;
        if (!currentContainer || !currentStage) return;
        currentStage.setSize({
          width: clampSize(currentContainer.clientWidth),
          height: clampSize(currentContainer.clientHeight),
        });
      });
    }

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => scheduleResize());
      resizeObserver.observe(container);
      scheduleResize();
    } else {
      scheduleResize();
    }

    return () => {
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = 0;

      stageHandleChangeRef.current?.(null);
      stage.destroy();
      stageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    appliedRef.current =
      syncStageFromControllerSnapshot({
        stage: stageRef.current,
        snapshot,
        uiTheme: resolvedUiTheme,
        uiMessages: resolvedUiMessages,
        previousApplied: appliedRef.current,
        materialsRef,
      }) ?? null;
  }, [snapshot, resolvedUiTheme, resolvedUiMessages]);

  const rootClassName = ["ek-editor-react-canvas-host", props.className].filter(Boolean).join(" ");

  function onCanvasDragOver(event: DragEvent<HTMLDivElement>): void {
    if (modeRef.current !== EditorMode.EDIT) return;
    event.preventDefault();
    const dataTransfer = event.dataTransfer;
    if (!dataTransfer) return;
    dataTransfer.dropEffect = "copy";
  }

  function onCanvasDrop(event: DragEvent<HTMLDivElement>): void {
    if (modeRef.current !== EditorMode.EDIT) return;
    event.preventDefault();
    const dataTransfer = event.dataTransfer;
    const stage = stageRef.current;
    if (!dataTransfer || !stage) return;

    const payload = getMaterialDragPayload(dataTransfer);
    if (!payload) return;

    const worldPoint = stage.clientToWorldPoint({
      x: event.clientX,
      y: event.clientY,
    });
    if (!worldPoint) return;

    const nodeId = controllerRef.current.actions.addNodeFromMaterial({
      materialType: payload.materialType,
      dropWorld: worldPoint,
      textMultiFallback: resolvedUiMessages.textMultiFallback,
      fallbackTextMultiFallback: DEFAULT_STAGE_UI_MESSAGES.textMultiFallback,
    });
    if (!nodeId) return;
    controllerRef.current.actions.setSelectedNodeIds([nodeId]);
  }

  const style: CSSProperties = {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    ...props.style,
  };

  return (
    <div
      ref={containerRef}
      className={rootClassName}
      style={style}
      onDragOver={onCanvasDragOver}
      onDrop={onCanvasDrop}
    />
  );
}
