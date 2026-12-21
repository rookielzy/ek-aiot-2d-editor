import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  EditorMode,
  buildDataBindingPositionPatch,
  createStage,
  type EditorTool,
  type MaterialItem,
  type CreateTopologyConnectionCommitPayload,
  type ConnectionRouteWaypointsCommitPayload,
  type ConnectionPortEditIntent,
  type ConnectionPortEditTarget,
  type MoveNodesCommandInput,
  type NodeInstance,
  type PipePoint,
  type ResolveUnderlaySrc,
  type CreateStageOptions,
  type SelectedBindingTarget,
  type EditBindingOverlaysPayload,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
  type TransformNodesCommandInput,
  type TopologyReconnectCommitPayload,
  type UnderlayRenderer,
} from "@ek-aiot/2d-editor-core";
import type { CSSProperties, DragEvent } from "react";
import { useEffect, useMemo, useRef } from "react";

import {
  registerEditorControllerStageCancel,
  setEditorControllerActiveToolFromStage,
} from "./controller/editorController";
import { useEditorController, useEditorSnapshot } from "./hooks/useEditorController";
import { getMaterialDragPayload } from "./utils/materialDnd";
import { syncStageFromControllerSnapshot, type StageSyncAppliedState } from "./utils/stageSync";

export type CanvasHostProps = {
  motionPaused?: boolean;
  hostAlarms?: import("@ek-aiot/2d-editor-core").HostAlarms;
  motionViewer?: import("@ek-aiot/2d-editor-core").MotionViewer;
  className?: string;
  style?: CSSProperties;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  onStageHandleChange?: (handle: StageHandle | null) => void;
  selectedBinding?: SelectedBindingTarget;
  editBindingOverlays?: EditBindingOverlaysPayload | null;
  onBindingSelectionChange?: CreateStageOptions["onBindingSelectionChange"];
  onBindingPositionCommit?: CreateStageOptions["onBindingPositionCommit"];
  connectionPortEditTarget?: ConnectionPortEditTarget | null;
  onConnectionPortEditIntent?: (intent: ConnectionPortEditIntent) => void;
  underlayRenderer?: UnderlayRenderer | null;
  resolveUnderlaySrc?: ResolveUnderlaySrc | null;
};

function clampSize(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.round(value));
}

type StageVisualPatch = { id: string; patch: Partial<NodeInstance["visual"]> };

const MOVE_FIELDS = new Set(["x", "y"]);
const TRANSFORM_FIELDS = new Set(["x", "y", "width", "height", "rotation", "scaleX", "scaleY"]);

type ClassifiedVisualPatches =
  | { kind: "move"; patches: MoveNodesCommandInput }
  | { kind: "transform"; patches: TransformNodesCommandInput };

function classifyVisualPatches(
  patches: readonly StageVisualPatch[],
): ClassifiedVisualPatches | null {
  let requiresTransform = false;
  for (const item of patches) {
    for (const field of Object.keys(item.patch)) {
      if (!TRANSFORM_FIELDS.has(field)) return null;
      if (!MOVE_FIELDS.has(field)) requiresTransform = true;
    }
  }

  if (!requiresTransform) {
    return {
      kind: "move",
      patches: patches.map(({ id, patch }) => ({
        id,
        patch: {
          ...(patch.x === undefined ? {} : { x: patch.x }),
          ...(patch.y === undefined ? {} : { y: patch.y }),
        },
      })),
    };
  }

  return {
    kind: "transform",
    patches: patches.map(({ id, patch }) => ({
      id,
      patch: {
        ...(patch.x === undefined ? {} : { x: patch.x }),
        ...(patch.y === undefined ? {} : { y: patch.y }),
        ...(patch.width === undefined ? {} : { width: patch.width }),
        ...(patch.height === undefined ? {} : { height: patch.height }),
        ...(patch.rotation === undefined ? {} : { rotation: patch.rotation }),
        ...(patch.scaleX === undefined ? {} : { scaleX: patch.scaleX }),
        ...(patch.scaleY === undefined ? {} : { scaleY: patch.scaleY }),
      },
    })),
  };
}

function cloneResolvedMaterial(material: MaterialItem): MaterialItem {
  return {
    ...material,
    defaultVisual: { ...material.defaultVisual },
  };
}

export function CanvasHost(props: CanvasHostProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();

  const resolvedUiTheme = props.uiTheme ?? DEFAULT_STAGE_UI_THEME;
  const resolvedUiMessages = props.uiMessages ?? DEFAULT_STAGE_UI_MESSAGES;

  const bindingProps = useRef(props);
  bindingProps.current = props;
  const stageHandleChangeRef = useRef(props.onStageHandleChange);
  stageHandleChangeRef.current = props.onStageHandleChange;
  const connectionPortEditIntentRef = useRef(props.onConnectionPortEditIntent);
  connectionPortEditIntentRef.current = props.onConnectionPortEditIntent;
  const resolveUnderlaySrcRef = useRef(props.resolveUnderlaySrc ?? undefined);
  resolveUnderlaySrcRef.current = props.resolveUnderlaySrc ?? undefined;
  const hasResolveUnderlaySrc = Boolean(props.resolveUnderlaySrc);
  const underlayRenderer = props.underlayRenderer ?? undefined;

  const controllerRef = useRef(controller);
  controllerRef.current = controller;

  const modeRef = useRef(snapshot.mode);
  modeRef.current = snapshot.mode;

  const uiThemeRef = useRef(resolvedUiTheme);
  uiThemeRef.current = resolvedUiTheme;

  const uiMessagesRef = useRef(resolvedUiMessages);
  uiMessagesRef.current = resolvedUiMessages;

  const stageRef = useRef<StageHandle | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const appliedRef = useRef<StageSyncAppliedState | null>(null);
  const materialsRef = useRef<MaterialItem[]>([]);

  function syncLatestCanonical(force: { canvas?: boolean; nodes?: boolean }): void {
    appliedRef.current =
      syncStageFromControllerSnapshot({
        stage: stageRef.current,
        selectedBinding: bindingProps.current.selectedBinding,
        editBindingOverlays: bindingProps.current.editBindingOverlays,
        snapshot: controllerRef.current.getSnapshot(),
        uiTheme: uiThemeRef.current,
        uiMessages: uiMessagesRef.current,
        previousApplied: appliedRef.current,
        materialsRef,
        forceCanvas: force.canvas,
        forceNodes: force.nodes,
      }) ?? null;
  }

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
        const intent = classifyVisualPatches(patches);
        if (!intent) {
          syncLatestCanonical({ nodes: true });
          return;
        }
        const result =
          intent.kind === "move"
            ? controllerRef.current.actions.moveNodes(intent.patches)
            : controllerRef.current.actions.transformNodes(intent.patches);
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onNodeTextPatch: (payload: { id: string; text: string }) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const result = controllerRef.current.actions.patchNodeText(payload);
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onPipeDrawCommit: (payload: { pointsWorld: PipePoint[] }) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const result = controllerRef.current.actions.addPipeFromWorldPoints({
          points: payload.pointsWorld,
        });
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onPipeEditCommit: (payload: { id: string; pointsWorld: PipePoint[] }) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const result = controllerRef.current.actions.patchPipeFromWorldPoints({
          id: payload.id,
          pointsWorld: payload.pointsWorld,
        });
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onTopologyConnectionCreateCommit: (payload: CreateTopologyConnectionCommitPayload) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const result = controllerRef.current.actions.createTopologyConnection(payload);
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onTopologyReconnectCommit: (payload: TopologyReconnectCommitPayload) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const result = controllerRef.current.actions.reconnectTopologyConnection(payload);
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onConnectionRouteWaypointsCommit: (payload: ConnectionRouteWaypointsCommitPayload) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const result = controllerRef.current.actions.rerouteConnection(payload);
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onConnectionRerouteRequest: (payload: ConnectionRouteWaypointsCommitPayload) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        const result = controllerRef.current.actions.rerouteConnection(payload);
        if (result.status !== "changed") syncLatestCanonical({ nodes: true });
      },
      onConnectionPortEditIntent: (intent: ConnectionPortEditIntent) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        if (intent.kind !== "update-geometry") {
          connectionPortEditIntentRef.current?.(intent);
          return;
        }
        try {
          controllerRef.current.actions.patchInstanceConnectionPort({
            nodeId: intent.nodeId,
            portId: intent.portId,
            patch: intent.patch,
          });
        } catch {
          // The final canonical sync below also handles command exceptions.
        }
        try {
          connectionPortEditIntentRef.current?.(intent);
        } finally {
          syncLatestCanonical({ nodes: true });
        }
      },
      onToolRequest: (tool: EditorTool) => {
        if (modeRef.current !== EditorMode.EDIT) return;
        setEditorControllerActiveToolFromStage(controllerRef.current, tool);
      },
    } as const;
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let active = true;
    let selectingFromStage = false;
    const isCurrentStage = () => active && controllerRef.current === controller;

    const resolveUnderlaySrc: ResolveUnderlaySrc | undefined = hasResolveUnderlaySrc
      ? (src) => {
          const resolver = resolveUnderlaySrcRef.current;
          return resolver ? resolver(src) : Promise.resolve(src);
        }
      : undefined;

    const stage = createStage(container, {
      mode: snapshot.mode,
      uiTheme: resolvedUiTheme,
      uiMessages: resolvedUiMessages,
      underlayRenderer,
      resolveUnderlaySrc,
      resolveMaterialByType: (type) => {
        const material = materialsRef.current.find((item) => item.type === type);
        return material ? cloneResolvedMaterial(material) : null;
      },
      onSelectionChange: (ids) => {
        if (!isCurrentStage()) return;
        selectingFromStage = true;
        try {
          stageCallbacks.onSelectionChange(ids);
        } finally {
          selectingFromStage = false;
        }
      },
      onBindingSelectionChange(target) {
        if (isCurrentStage() && (modeRef.current === EditorMode.EDIT || !target))
          bindingProps.current.onBindingSelectionChange?.(target);
      },
      onBindingPositionCommit(payload) {
        if (!isCurrentStage() || controller.getSnapshot().mode !== EditorMode.EDIT) return;
        const patch = buildDataBindingPositionPatch(
          controller.getSnapshot().document.nodes,
          payload,
        );
        if (!patch) return syncLatestCanonical({ nodes: true });
        const result = controller.actions.patchNodeDataBinding(patch);
        if (result.status !== "changed") return syncLatestCanonical({ nodes: true });
        bindingProps.current.onBindingPositionCommit?.(payload);
      },
      onNodesVisualPatch: (patches) => {
        if (isCurrentStage()) stageCallbacks.onNodesVisualPatch(patches);
      },
      onNodeTextPatch: (payload) => {
        if (isCurrentStage()) stageCallbacks.onNodeTextPatch(payload);
      },
      onPipeDrawCommit: (payload) => {
        if (isCurrentStage()) stageCallbacks.onPipeDrawCommit(payload);
      },
      onPipeEditCommit: (payload) => {
        if (isCurrentStage()) stageCallbacks.onPipeEditCommit(payload);
      },
      onTopologyConnectionCreateCommit: (payload) => {
        if (isCurrentStage()) stageCallbacks.onTopologyConnectionCreateCommit(payload);
      },
      onTopologyReconnectCommit: (payload) => {
        if (isCurrentStage()) stageCallbacks.onTopologyReconnectCommit(payload);
      },
      onConnectionRouteWaypointsCommit: (payload) => {
        if (isCurrentStage()) stageCallbacks.onConnectionRouteWaypointsCommit(payload);
      },
      onConnectionRerouteRequest: (payload) => {
        if (isCurrentStage()) stageCallbacks.onConnectionRerouteRequest(payload);
      },
      onConnectionPortEditIntent: (intent) => {
        if (isCurrentStage()) stageCallbacks.onConnectionPortEditIntent(intent);
      },
      onToolRequest: (tool) => {
        if (isCurrentStage()) stageCallbacks.onToolRequest(tool);
      },
    });

    stageRef.current = stage;
    const unregisterStageCancel = registerEditorControllerStageCancel(controller, () => {
      if (!selectingFromStage) stage.cancelActivePreview();
    });
    stageHandleChangeRef.current?.(stage);

    let resizeObserver: ResizeObserver | null = null;
    let resizeRaf = 0;

    function scheduleResize(): void {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        const currentContainer = containerRef.current;
        if (!isCurrentStage() || !currentContainer) return;
        stage.setSize({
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
      active = false;
      stage.cancelActivePreview();
      unregisterStageCancel();
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = 0;

      stageHandleChangeRef.current?.(null);
      stage.destroy();
      stageRef.current = null;
      appliedRef.current = null;
    };
  }, [controller, underlayRenderer, hasResolveUnderlaySrc]);

  useEffect(() => {
    stageRef.current?.setConnectionPortEditTarget(props.connectionPortEditTarget ?? null);
  }, [props.connectionPortEditTarget]);

  useEffect(() => {
    appliedRef.current =
      syncStageFromControllerSnapshot({
        stage: stageRef.current,
        selectedBinding: bindingProps.current.selectedBinding,
        editBindingOverlays: bindingProps.current.editBindingOverlays,
        snapshot,
        uiTheme: resolvedUiTheme,
        uiMessages: resolvedUiMessages,
        previousApplied: appliedRef.current,
        materialsRef,
      }) ?? null;
  }, [
    props.selectedBinding,
    props.editBindingOverlays,
    snapshot,
    resolvedUiTheme,
    resolvedUiMessages,
    underlayRenderer,
    hasResolveUnderlaySrc,
  ]);

  useEffect(() => {
    if (snapshot.mode !== EditorMode.EDIT)
      stageRef.current?.setMotionViewer(props.motionViewer ?? {}, props.hostAlarms ?? {});
    if (snapshot.mode === EditorMode.DISPLAY) {
      stageRef.current?.setMotionPaused(props.motionPaused === true);
    }
  }, [
    snapshot.mode,
    props.hostAlarms,
    props.motionViewer,
    props.motionPaused,
    controller,
    underlayRenderer,
    hasResolveUnderlaySrc,
  ]);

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

    controllerRef.current.actions.addNodeFromMaterial({
      materialType: payload.materialType,
      dropWorld: worldPoint,
      textMultiFallback: resolvedUiMessages.textMultiFallback,
      fallbackTextMultiFallback: DEFAULT_STAGE_UI_MESSAGES.textMultiFallback,
    });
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
