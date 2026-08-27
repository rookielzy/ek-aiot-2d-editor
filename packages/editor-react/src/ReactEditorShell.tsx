import {
  projectAgentHighlightCandidates,
  resolveAgentClientConfig,
  type AgentHighlightCandidate,
  type AgentClientConfig,
  type AgentClientConfigInput,
  type AgentDiagnosticReceiver,
} from "@ek-aiot/2d-editor-agent";
import {
  type BindingValues,
  type ConnectionPortCatalog,
  type ConnectionPortEditIntent,
  type ConnectionPortEditTarget,
  type DocumentChangeEvent,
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
  type RuntimeHttpDataset,
  type RuntimeHttpDatasetConnectorError,
  createDefaultConnectionPortCatalog,
  resolveConnectionPortCatalog,
} from "@ek-aiot/2d-editor-core";
import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CanvasHost, type CanvasHostProps } from "./CanvasHost";
import { ReactAgentRuntime } from "./agent/ReactAgentRuntime";
import type { ReactEditorToolHighlightPort } from "./agent/editorToolPort";
import { EditorToolbar } from "./components/EditorToolbar";
import { MaterialPanel } from "./components/MaterialPanel";
import { RightSidebar } from "./components/RightSidebar";
import { DataSourcesDrawer } from "./components/datasets/DataSourcesDrawer";
import {
  createEditorController,
  type CreateEditorControllerOptions,
  type EditorController,
} from "./controller/editorController";
import { EditorControllerProvider } from "./controller/editorControllerContext";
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

const EMPTY_MATERIALS: readonly MaterialItem[] = [];
const EMPTY_BINDING_VALUES: BindingValues = {};
const EMPTY_RUNTIME_DATASETS: RuntimeHttpDataset[] = [];

export type ReactEditorAgentConfigInput = AgentClientConfigInput<EditorDocument>;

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
  initialSession?: CreateEditorControllerOptions["initialSession"];
  initialMode?: EditorMode;
  initialBindingValues?: BindingValues;
  runtimeDatasetVariables?: RuntimeDatasetVariableValues;
  initialMaterials?: MaterialItem[];
  mode?: EditorMode;
  layout?: EditorLayoutType;
  bindingValues?: BindingValues;
  materials?: MaterialItem[];
  connectionPortCatalog?: ConnectionPortCatalog;
  materialMergeStrategy?: MaterialMergeStrategyValue;
  hotkeys?: boolean;
  messages?: DeepPartial<ReactEditorMessages>;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  onDocumentChange?: (event: DocumentChangeEvent) => void;
  onRuntimeDatasetError?: (error: RuntimeHttpDatasetConnectorError) => void;
  onRuntimeDatasetConflict?: (conflicts: RuntimeDatasetKeyConflict[]) => void;
  agent?: ReactEditorAgentConfigInput | null;
  onAgentDiagnostic?: AgentDiagnosticReceiver;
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
  | "connectionPortCatalog"
> & {
  messages: ReactEditorMessages;
  baseBindingValues?: BindingValues;
  agentConfig?: AgentClientConfig<EditorDocument>;
};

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
  connectionPortCatalog,
  baseBindingValues,
  agentConfig,
}: ReactEditorShellContentProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const stageRef = useRef<StageHandle | null>(null);
  const dataSourcesTriggerRef = useRef<HTMLElement | null>(null);
  const previousRuntimeKeysRef = useRef<Set<string>>(new Set());
  const runtimeAppliedRef = useRef(false);
  const pendingAgentHighlightsRef = useRef<readonly AgentHighlightCandidate[] | null>(null);
  const [dataSourcesOpen, setDataSourcesOpen] = useState(false);
  const [connectionPortEditTarget, setConnectionPortEditTarget] =
    useState<ConnectionPortEditTarget | null>(null);
  const [activeRightWorkspace, setActiveRightWorkspace] = useState<"properties" | "agent">(
    "properties",
  );
  const [runtimeDatasetSessionVariables, setRuntimeDatasetSessionVariables] = useState<
    Record<string, string>
  >({});

  useEditorHotkeys({ enabled: hotkeys });

  const setStageHandle = useCallback(
    (handle: StageHandle | null) => {
      stageRef.current = handle;
      handle?.setConnectionPortEditTarget(connectionPortEditTarget);
      const pendingHighlights = pendingAgentHighlightsRef.current;
      if (handle && pendingHighlights) {
        const projected = projectAgentHighlightCandidates(pendingHighlights);
        handle.setAgentHighlights(projected.nodes);
        handle.setConnectionPortClarification(projected.ports.length > 0 ? projected.ports : null);
      }
      onStageHandleChange?.(handle);
    },
    [connectionPortEditTarget, onStageHandleChange],
  );

  const onConnectionPortEditIntent = useCallback((intent: ConnectionPortEditIntent) => {
    if (intent.kind === "select") {
      setConnectionPortEditTarget({ nodeId: intent.nodeId, selectedPortId: intent.portId });
    } else if (intent.kind === "place") {
      setConnectionPortEditTarget({
        nodeId: intent.nodeId,
        placement: { position: { ...intent.position }, outward: { ...intent.outward } },
      });
    } else if (intent.kind === "cancel-placement") {
      setConnectionPortEditTarget({ nodeId: intent.nodeId });
    } else if (intent.kind !== "update-geometry") {
      setConnectionPortEditTarget(null);
    }
  }, []);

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
  const agentWorkspaceEnabled = Boolean(agentConfig && editable && fullLayout);
  const agentHighlight = useMemo<ReactEditorToolHighlightPort>(
    () => ({
      show(request) {
        const candidates = request.candidates.map((candidate) => ({ ...candidate }));
        const projected = projectAgentHighlightCandidates(candidates);
        pendingAgentHighlightsRef.current = candidates;
        stageRef.current?.setAgentHighlights(projected.nodes);
        stageRef.current?.setConnectionPortClarification(
          projected.ports.length > 0 ? projected.ports : null,
        );
      },
      clear() {
        pendingAgentHighlightsRef.current = null;
        stageRef.current?.clearAgentHighlights();
        stageRef.current?.setConnectionPortClarification(null);
      },
    }),
    [],
  );
  const runtimeDatasetVariables = useMemo<RuntimeDatasetVariableValues>(
    () => ({
      ...(runtimeDatasetVariablesProp ?? {}),
      ...runtimeDatasetSessionVariables,
    }),
    [runtimeDatasetVariablesProp, runtimeDatasetSessionVariables],
  );
  const runtimeDocument = useMemo(
    () => controller.exportDocument(),
    [controller, snapshot.documentRevision],
  );
  const requiredBindingKeys = useMemo(
    () => collectRequiredBindingKeys(runtimeDocument),
    [runtimeDocument],
  );
  const runtimeDatasets = runtimeDocument.runtimeDatasets ?? EMPTY_RUNTIME_DATASETS;
  const runtimeDatasetPolling = useRuntimeDatasetPolling({
    enabled: snapshot.mode === "display",
    datasets: runtimeDatasets,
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

  useEffect(() => {
    if (dataSourcesOpen) return;
    const trigger = dataSourcesTriggerRef.current;
    if (!trigger) return;
    dataSourcesTriggerRef.current = null;
    trigger.focus();
  }, [dataSourcesOpen]);

  useEffect(() => {
    if (editable || !dataSourcesOpen) return;
    setDataSourcesOpen(false);
  }, [dataSourcesOpen, editable]);

  useEffect(() => {
    if (!editable) setConnectionPortEditTarget(null);
  }, [editable]);

  useEffect(() => {
    setConnectionPortEditTarget(null);
    return controller.subscribeDocumentChanges((event) => {
      if (event.kind === "lifecycle" || event.commandType === "document.replace") {
        setConnectionPortEditTarget(null);
      }
    });
  }, [controller]);

  useEffect(() => {
    if (agentWorkspaceEnabled) return;
    setActiveRightWorkspace("properties");
    agentHighlight.clear();
  }, [agentHighlight, agentWorkspaceEnabled]);

  function openDataSources(): void {
    if (!editable) return;
    dataSourcesTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDataSourcesOpen(true);
  }

  function closeDataSources(): void {
    setDataSourcesOpen(false);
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
              connectionPortEditTarget={connectionPortEditTarget}
              onConnectionPortEditIntent={onConnectionPortEditIntent}
            />
          </main>
          {fullLayout ? (
            agentWorkspaceEnabled && agentConfig ? (
              <aside className="ek-editor-react__right-workspace">
                <div
                  className="ek-editor-react__right-workspace-tabs"
                  role="tablist"
                  aria-label={messages.agentWorkspace.title}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeRightWorkspace === "properties"}
                    data-testid="properties-tab"
                    onClick={() => setActiveRightWorkspace("properties")}
                  >
                    {messages.agentWorkspace.properties}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeRightWorkspace === "agent"}
                    data-testid="agent-tab"
                    onClick={() => setActiveRightWorkspace("agent")}
                  >
                    {messages.agentWorkspace.agent}
                  </button>
                </div>
                <div
                  className="ek-editor-react__right-workspace-content"
                  hidden={activeRightWorkspace !== "properties"}
                >
                  <RightSidebar
                    editable={editable}
                    messages={messages}
                    connectionPortCatalog={connectionPortCatalog}
                    connectionPortEditTarget={connectionPortEditTarget}
                    onConnectionPortEditTargetChange={setConnectionPortEditTarget}
                  />
                </div>
                <div
                  className="ek-editor-react__right-workspace-content"
                  hidden={activeRightWorkspace !== "agent"}
                >
                  <ReactAgentRuntime
                    config={agentConfig}
                    controller={controller}
                    highlight={agentHighlight}
                    messages={messages.agentWorkspace}
                  />
                </div>
              </aside>
            ) : (
              <RightSidebar
                editable={editable}
                messages={messages}
                connectionPortCatalog={connectionPortCatalog}
                connectionPortEditTarget={connectionPortEditTarget}
                onConnectionPortEditTargetChange={setConnectionPortEditTarget}
              />
            )
          ) : null}
        </div>

        <DataSourcesDrawer
          open={dataSourcesOpen && editable}
          editable={editable}
          datasets={runtimeDatasets}
          datasetsRevision={snapshot.documentRevision}
          requiredKeys={requiredBindingKeys}
          variables={runtimeDatasetVariables}
          messages={messages}
          onSetVariable={setRuntimeDatasetSessionVariable}
          onClose={closeDataSources}
        />
      </div>
    </div>
  );
}

export function ReactEditorShell(props: ReactEditorShellProps) {
  const onDocumentChangeRef = useRef(props.onDocumentChange);
  onDocumentChangeRef.current = props.onDocumentChange;

  const messages = useMemo(() => resolveReactEditorMessages(props.messages), [props.messages]);
  const connectionPortCatalog = useMemo(
    () =>
      props.connectionPortCatalog
        ? resolveConnectionPortCatalog(props.connectionPortCatalog)
        : createDefaultConnectionPortCatalog({
            processPipingLabel: messages.nodeBusiness.categoryProcessPiping,
            waterLabel: messages.nodeBusiness.mediumWater,
          }),
    [props.connectionPortCatalog, messages],
  );
  const resolvedAgent = useMemo(() => {
    if (props.agent == null) return resolveAgentClientConfig<EditorDocument>(props.agent);
    return resolveAgentClientConfig<EditorDocument>({
      ...props.agent,
      onDiagnostic: props.agent.onDiagnostic ?? props.onAgentDiagnostic,
    });
  }, [props.agent, props.onAgentDiagnostic]);
  const agentConfig = useMemo<AgentClientConfig<EditorDocument> | undefined>(() => {
    if (!resolvedAgent.enabled) return undefined;
    const configReceiver = props.agent?.onDiagnostic;
    return {
      ...resolvedAgent.config,
      onDiagnostic: (diagnostic) => {
        props.onAgentDiagnostic?.(diagnostic);
        if (configReceiver !== props.onAgentDiagnostic) configReceiver?.(diagnostic);
      },
    };
  }, [props.agent, props.onAgentDiagnostic, resolvedAgent]);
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
      initialSession: {
        ...props.initialSession,
        materials: resolvedMaterials,
      },
      initialMode: props.mode ?? props.initialMode,
      initialBindingValues: props.bindingValues ?? props.initialBindingValues,
    }),
  );

  const controller = props.controller ?? ownedController;

  useEffect(() => {
    if (props.mode !== undefined) controller.setMode(props.mode);
  }, [controller, props.mode]);

  useEffect(() => {
    controller.setMaterials(resolvedMaterials);
  }, [controller, resolvedMaterials]);

  useEffect(() => {
    return controller.subscribeDocumentChanges((event) => {
      onDocumentChangeRef.current?.(event);
    });
  }, [controller]);

  useEffect(() => {
    if (resolvedAgent.enabled) return;
    for (const diagnostic of resolvedAgent.diagnostics) {
      props.onAgentDiagnostic?.(diagnostic);
      if (props.agent?.onDiagnostic !== props.onAgentDiagnostic) {
        props.agent?.onDiagnostic?.(diagnostic);
      }
    }
  }, [props.agent, props.onAgentDiagnostic, resolvedAgent]);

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
        connectionPortCatalog={connectionPortCatalog}
        uiTheme={props.uiTheme}
        uiMessages={props.uiMessages}
        onStageHandleChange={props.onStageHandleChange}
        layout={props.layout}
        runtimeDatasetVariables={props.runtimeDatasetVariables}
        onRuntimeDatasetError={props.onRuntimeDatasetError}
        onRuntimeDatasetConflict={props.onRuntimeDatasetConflict}
        baseBindingValues={baseBindingValues}
        agentConfig={agentConfig}
      >
        {props.children}
      </ReactEditorShellContent>
    </EditorControllerProvider>
  );
}
