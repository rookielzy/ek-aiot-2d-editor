import {
  type BindingValues,
  type EditorDocument,
  EditorLayout,
  type EditorLayoutType,
  type EditorMode,
  type MaterialItem,
  collectRequiredBindingKeys,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
  type RuntimeDatasetKeyConflict,
  type RuntimeDatasetVariableValues,
  type RuntimeHttpDatasetConnectorError,
} from "@ek-aiot/2d-editor-core";
import type { AgentAffectedRef } from "@ek-aiot/2d-editor-agent";
import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CanvasHost, type CanvasHostProps } from "./CanvasHost";
import { EditorToolbar } from "./components/EditorToolbar";
import { MaterialPanel } from "./components/MaterialPanel";
import { RightSidebar } from "./components/RightSidebar";
import { AgentPanel } from "./components/agent/AgentPanel";
import { DataSourcesDrawer } from "./components/datasets/DataSourcesDrawer";
import {
  createEditorController,
  type CreateEditorControllerOptions,
  type EditorController,
  type EditorDocumentChangeMeta,
} from "./controller/editorController";
import { EditorControllerProvider } from "./controller/editorControllerContext";
import { useEditorAgentSession } from "./hooks/useEditorAgentSession";
import { useEditorController, useEditorSnapshot } from "./hooks/useEditorController";
import { useEditorHotkeys } from "./hooks/useEditorHotkeys";
import { useRuntimeDatasetPolling } from "./hooks/useRuntimeDatasetPolling";
import {
  type DeepPartial,
  type ReactEditorMessages,
  resolveReactEditorMessages,
} from "./i18n/messages";
import { createBuiltinMaterials } from "./materials";
import {
  MaterialMergeStrategy,
  resolveReactEditorMaterials,
  type MaterialMergeStrategy as MaterialMergeStrategyValue,
} from "./materials/resolve";
import type {
  ReactEditorAgentAuditCompleteEvent,
  ReactEditorAgentErrorEvent,
  ReactEditorAgentProposalAppliedEvent,
  ReactEditorAgentProposalDeniedEvent,
  ReactEditorAgentRuntime,
} from "./types/agent";

const EMPTY_MATERIALS: readonly MaterialItem[] = [];
const EMPTY_BINDING_VALUES: BindingValues = {};

function areBindingValuesEqual(a: BindingValues, b: BindingValues): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!Object.is(a[key], b[key])) return false;
  }
  return true;
}

export type ReactEditorShellProps = {
  className?: string;
  style?: CSSProperties;
  canvasClassName?: string;
  canvasStyle?: CSSProperties;
  controller?: EditorController;
  initialDocument?: EditorDocument;
  initialHeadlessState?: CreateEditorControllerOptions["initialHeadlessState"];
  initialMode?: EditorMode;
  initialBindingValues?: BindingValues;
  runtimeDatasetVariables?: RuntimeDatasetVariableValues;
  initialMaterials?: MaterialItem[];
  mode?: EditorMode;
  layout?: EditorLayoutType;
  bindingValues?: BindingValues;
  materials?: MaterialItem[];
  materialMergeStrategy?: MaterialMergeStrategyValue;
  hotkeys?: boolean;
  messages?: DeepPartial<ReactEditorMessages>;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  onDocumentChange?: (doc: EditorDocument, meta: EditorDocumentChangeMeta) => void;
  onRuntimeDatasetError?: (error: RuntimeHttpDatasetConnectorError) => void;
  onRuntimeDatasetConflict?: (conflicts: RuntimeDatasetKeyConflict[]) => void;
  agentRuntime?: ReactEditorAgentRuntime;
  onAgentError?: (event: ReactEditorAgentErrorEvent) => void;
  onAgentAuditComplete?: (event: ReactEditorAgentAuditCompleteEvent) => void;
  onAgentProposalApplied?: (event: ReactEditorAgentProposalAppliedEvent) => void;
  onAgentProposalDenied?: (event: ReactEditorAgentProposalDeniedEvent) => void;
  onStageHandleChange?: CanvasHostProps["onStageHandleChange"];
  children?: ReactNode;
};

type ReactEditorShellContentProps = Pick<
  ReactEditorShellProps,
  | "className"
  | "style"
  | "canvasClassName"
  | "canvasStyle"
  | "hotkeys"
  | "uiTheme"
  | "uiMessages"
  | "onStageHandleChange"
  | "children"
  | "layout"
  | "runtimeDatasetVariables"
  | "onRuntimeDatasetError"
  | "onRuntimeDatasetConflict"
  | "agentRuntime"
  | "onAgentError"
  | "onAgentAuditComplete"
  | "onAgentProposalApplied"
  | "onAgentProposalDenied"
> & {
  messages: ReactEditorMessages;
  baseBindingValues?: BindingValues;
};

type AgentPanelBridgeProps = {
  open: boolean;
  runtime: ReactEditorAgentRuntime;
  messages: ReactEditorMessages;
  runtimeDatasetVariableNames: readonly string[];
  requiredBindingKeys: readonly string[];
  onClose: () => void;
  onError?: (event: ReactEditorAgentErrorEvent) => void;
  onAuditComplete?: (event: ReactEditorAgentAuditCompleteEvent) => void;
  onProposalApplied?: (event: ReactEditorAgentProposalAppliedEvent) => void;
  onProposalDenied?: (event: ReactEditorAgentProposalDeniedEvent) => void;
};

function AgentPanelBridge({
  open,
  runtime,
  messages,
  runtimeDatasetVariableNames,
  requiredBindingKeys,
  onClose,
  onError,
  onAuditComplete,
  onProposalApplied,
  onProposalDenied,
}: AgentPanelBridgeProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();

  const resolveAffectedLabel = useCallback(
    (affected: AgentAffectedRef): string => {
      if (affected.label) return affected.label;

      if (affected.kind === "node" && affected.id) {
        return (
          controller.getSnapshot().headlessState.nodes.find((node) => node.id === affected.id)
            ?.name ?? `${messages.agent.unknownNode}: ${affected.id}`
        );
      }

      if (affected.kind === "dataset" && affected.id) {
        return (
          controller
            .getSnapshot()
            .headlessState.runtimeDatasets.find((dataset) => dataset.id === affected.id)?.name ??
          affected.id
        );
      }

      return affected.id ?? affected.parentId ?? affected.kind;
    },
    [controller, messages.agent.unknownNode, snapshot.revision],
  );

  const session = useEditorAgentSession({
    runtime,
    getDocument: () => controller.exportDocument(),
    getSelectedNodeIds: () => controller.getSnapshot().selectedNodeIds,
    getMaterials: () => controller.getSnapshot().materials,
    getMode: () => controller.getSnapshot().mode,
    getRuntimeDatasetVariableNames: () => runtimeDatasetVariableNames,
    getRequiredBindingKeys: () => requiredBindingKeys,
    applyDocument: (document, options) => controller.applyDocument(document, options),
    onError,
    onAuditComplete,
    onProposalApplied,
    onProposalDenied,
  });

  return (
    <AgentPanel
      open={open}
      mode={snapshot.mode}
      messages={messages}
      session={session}
      resolveAffectedLabel={resolveAffectedLabel}
      onClose={onClose}
    />
  );
}

function ReactEditorShellContent({
  className,
  style,
  canvasClassName,
  canvasStyle,
  hotkeys = true,
  messages,
  uiTheme,
  uiMessages,
  onStageHandleChange,
  children,
  layout,
  runtimeDatasetVariables: runtimeDatasetVariablesProp,
  onRuntimeDatasetError,
  onRuntimeDatasetConflict,
  agentRuntime,
  onAgentError,
  onAgentAuditComplete,
  onAgentProposalApplied,
  onAgentProposalDenied,
  baseBindingValues,
}: ReactEditorShellContentProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const stageRef = useRef<StageHandle | null>(null);
  const previousRuntimeKeysRef = useRef<Set<string>>(new Set());
  const runtimeAppliedRef = useRef(false);
  const [dataSourcesOpen, setDataSourcesOpen] = useState(false);
  const [agentPanelOpen, setAgentPanelOpen] = useState(false);
  const [runtimeDatasetSessionVariables, setRuntimeDatasetSessionVariables] = useState<
    Record<string, string>
  >({});

  useEditorHotkeys({ enabled: hotkeys });

  const setStageHandle = useCallback(
    (handle: StageHandle | null) => {
      stageRef.current = handle;
      onStageHandleChange?.(handle);
    },
    [onStageHandleChange],
  );

  const getStageHandle = useCallback((): StageHandle => {
    const handle = stageRef.current;
    if (!handle) throw new Error(messages.feedback.canvasNotReady);
    return handle;
  }, [messages.feedback.canvasNotReady]);

  const zoomBy = useCallback(
    (multiplier: number) => {
      getStageHandle().zoomBy(multiplier);
    },
    [getStageHandle],
  );

  const resetView = useCallback(() => {
    getStageHandle().resetView();
  }, [getStageHandle]);

  const fitToWorld = useCallback(() => {
    getStageHandle().fitToWorld();
  }, [getStageHandle]);

  const getPngBlob = useCallback(
    async (pixelRatio: 1 | 2 | 3): Promise<Blob> => {
      return await getStageHandle().exportPng({ pixelRatio });
    },
    [getStageHandle],
  );

  const rootClassName = ["ek-editor-react", className].filter(Boolean).join(" ");
  const resolvedLayout =
    layout ?? (snapshot.mode === "display" ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL);
  const editable = snapshot.mode === "edit";
  const fullLayout = resolvedLayout === EditorLayout.FULL;
  const runtimeDatasetVariables = useMemo<RuntimeDatasetVariableValues>(
    () => ({
      ...(runtimeDatasetVariablesProp ?? {}),
      ...runtimeDatasetSessionVariables,
    }),
    [runtimeDatasetVariablesProp, runtimeDatasetSessionVariables],
  );
  const requiredBindingKeys = useMemo(
    () => collectRequiredBindingKeys(controller.exportDocument()),
    [controller, snapshot.revision],
  );
  const runtimeDatasetPolling = useRuntimeDatasetPolling({
    enabled: snapshot.mode === "display",
    datasets: snapshot.headlessState.runtimeDatasets,
    requiredKeys: requiredBindingKeys,
    variables: runtimeDatasetVariables,
    onError: onRuntimeDatasetError,
    onConflict: onRuntimeDatasetConflict,
  });

  useEffect(() => {
    const runtimeValues = runtimeDatasetPolling.values;
    const runtimeKeys = new Set(Object.keys(runtimeValues));
    const hasRuntimeValues = runtimeKeys.size > 0;

    if (baseBindingValues === undefined && !runtimeAppliedRef.current && !hasRuntimeValues) return;

    const current = controller.getSnapshot().bindingValues;
    const base =
      baseBindingValues ??
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !previousRuntimeKeysRef.current.has(key)),
      );
    const next = { ...base, ...runtimeValues };

    previousRuntimeKeysRef.current = runtimeKeys;
    runtimeAppliedRef.current = baseBindingValues !== undefined || hasRuntimeValues;

    if (areBindingValuesEqual(current, next)) return;
    controller.setBindingValues(next);
  }, [controller, baseBindingValues, runtimeDatasetPolling.values]);

  function openDataSources(): void {
    if (!editable) return;
    setDataSourcesOpen(true);
  }

  function closeDataSources(): void {
    setDataSourcesOpen(false);
  }

  function openAgentPanel(): void {
    if (!agentRuntime) return;
    setAgentPanelOpen(true);
  }

  function closeAgentPanel(): void {
    setAgentPanelOpen(false);
  }

  function setRuntimeDatasetSessionVariable(name: string, value: string): void {
    setRuntimeDatasetSessionVariables((current) => ({ ...current, [name]: value }));
  }

  return (
    <div className={rootClassName} style={style}>
      <div className="ek-editor-react__frame">
        <EditorToolbar
          messages={messages}
          getPngBlob={getPngBlob}
          zoomBy={zoomBy}
          resetView={resetView}
          fitToWorld={fitToWorld}
          onOpenDataSources={openDataSources}
          agentEnabled={Boolean(agentRuntime)}
          onOpenAgent={openAgentPanel}
        />

        <div className="ek-editor-react__body">
          {fullLayout ? <MaterialPanel editable={editable} messages={messages} /> : null}
          {children ? <aside className="ek-editor-react__side-slot">{children}</aside> : null}
          <main className="ek-editor-react__canvas-panel">
            <CanvasHost
              className={canvasClassName}
              style={canvasStyle}
              uiTheme={uiTheme}
              uiMessages={uiMessages}
              onStageHandleChange={setStageHandle}
            />
          </main>
          {fullLayout ? <RightSidebar editable={editable} messages={messages} /> : null}
        </div>

        <DataSourcesDrawer
          open={dataSourcesOpen && editable}
          editable={editable}
          variables={runtimeDatasetVariables}
          messages={messages}
          onSetVariable={setRuntimeDatasetSessionVariable}
          onClose={closeDataSources}
        />
        {agentRuntime ? (
          <AgentPanelBridge
            open={agentPanelOpen}
            runtime={agentRuntime}
            messages={messages}
            runtimeDatasetVariableNames={Object.keys(runtimeDatasetVariables)}
            requiredBindingKeys={requiredBindingKeys}
            onClose={closeAgentPanel}
            onError={onAgentError}
            onAuditComplete={onAgentAuditComplete}
            onProposalApplied={onAgentProposalApplied}
            onProposalDenied={onAgentProposalDenied}
          />
        ) : null}
      </div>
    </div>
  );
}

export function ReactEditorShell(props: ReactEditorShellProps) {
  const onDocumentChangeRef = useRef(props.onDocumentChange);
  onDocumentChangeRef.current = props.onDocumentChange;

  const messages = useMemo(() => resolveReactEditorMessages(props.messages), [props.messages]);
  const builtinMaterials = useMemo(
    () => createBuiltinMaterials(messages.materials),
    [messages.materials],
  );
  const materialMergeStrategy = props.materialMergeStrategy ?? MaterialMergeStrategy.APPEND;
  const runtimeMaterials = props.materials ?? props.initialMaterials ?? EMPTY_MATERIALS;
  const resolvedMaterials = useMemo(
    () =>
      resolveReactEditorMaterials({
        builtinMaterials,
        runtimeMaterials,
        strategy: materialMergeStrategy,
      }),
    [builtinMaterials, runtimeMaterials, materialMergeStrategy],
  );

  const [ownedController] = useState(() =>
    createEditorController({
      initialDocument: props.initialDocument,
      initialHeadlessState: props.initialHeadlessState,
      initialMode: props.mode ?? props.initialMode,
      initialBindingValues: props.bindingValues ?? props.initialBindingValues,
      initialMaterials: resolvedMaterials,
      onDocumentChange: (doc, meta) => onDocumentChangeRef.current?.(doc, meta),
    }),
  );

  const controller = props.controller ?? ownedController;

  useEffect(() => {
    if (props.mode !== undefined) controller.setMode(props.mode);
  }, [controller, props.mode]);

  useEffect(() => {
    controller.setMaterials(resolvedMaterials);
  }, [controller, resolvedMaterials]);

  const baseBindingValues =
    props.bindingValues ??
    (props.controller === undefined || props.initialBindingValues !== undefined
      ? (props.initialBindingValues ?? EMPTY_BINDING_VALUES)
      : undefined);

  return (
    <EditorControllerProvider controller={controller}>
      <ReactEditorShellContent
        className={props.className}
        style={props.style}
        canvasClassName={props.canvasClassName}
        canvasStyle={props.canvasStyle}
        hotkeys={props.hotkeys}
        messages={messages}
        uiTheme={props.uiTheme}
        uiMessages={props.uiMessages}
        onStageHandleChange={props.onStageHandleChange}
        layout={props.layout}
        runtimeDatasetVariables={props.runtimeDatasetVariables}
        onRuntimeDatasetError={props.onRuntimeDatasetError}
        onRuntimeDatasetConflict={props.onRuntimeDatasetConflict}
        agentRuntime={props.agentRuntime}
        onAgentError={props.onAgentError}
        onAgentAuditComplete={props.onAgentAuditComplete}
        onAgentProposalApplied={props.onAgentProposalApplied}
        onAgentProposalDenied={props.onAgentProposalDenied}
        baseBindingValues={baseBindingValues}
      >
        {props.children}
      </ReactEditorShellContent>
    </EditorControllerProvider>
  );
}
