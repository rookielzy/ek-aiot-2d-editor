import {
  projectAgentHighlightCandidates,
  resolveAgentClientConfig,
  type AgentHighlightCandidate,
  type AgentClientConfig,
  type AgentClientConfigInput,
  type AgentDiagnosticReceiver,
} from "@ek-aiot/2d-editor-agent";
import {
  DEFAULT_STAGE_UI_MESSAGES,
  type BindingCatalog,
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
  type ResolveUnderlaySrc,
  collectRequiredBindingKeys,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
  type StageUnderlayUiMessages,
  type RuntimeDatasetKeyConflict,
  type RuntimeDatasetVariableValues,
  type RuntimeHttpDataset,
  type RuntimeHttpDatasetConnectorError,
  type UnderlayImportSession,
  type UnderlayImportSnapshot,
  type UnderlayRenderer,
  type UploadUnderlay,
  createShellHotkeyScope,
  createUnderlayImportSession,
  restoreShellFocus,
  createDefaultConnectionPortCatalog,
  resolveConnectionPortCatalog,
  createObservedBindingIndex,
  observedBindingKeySignature,
} from "@ek-aiot/2d-editor-core";
import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { BindingCatalogProvider } from "./catalog/BindingCatalogContext";

import { ShellTool } from "./components/ShellTool";
import { TooltipProvider } from "./components/ui/tooltip";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs";
import {
  useResolvedShellTheme,
  resolveEditorUiThemeTokens,
  toEditorCssVars,
  type EditorThemeMode,
} from "./theme";
import { CanvasHost, type CanvasHostProps } from "./CanvasHost";
import { ReactAgentRuntime } from "./agent/ReactAgentRuntime";
import type { ReactEditorToolHighlightPort } from "./agent/editorToolPort";
import { EditorToolbar } from "./components/EditorToolbar";
import { MaterialPanel } from "./components/MaterialPanel";
import { RightSidebar } from "./components/RightSidebar";
import type { CanvasUnderlayPanelControls } from "./components/panels/CanvasSettingsPanel";
import { UnderlayPageDialog } from "./components/panels/UnderlayPageDialog";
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

import type {
  ReactEditorShellContext,
  ReactEditorToolbarAction,
  ReactEditorShellPanels,
} from "./hostExtensions";
import { Button } from "./components/ui/button";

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
  theme?: EditorThemeMode;
  accentColor?: string;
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
  bindingCatalog?: BindingCatalog | null;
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
  toolbarActions?: readonly ReactEditorToolbarAction[];
  renderPropertiesExtension?: (context: ReactEditorShellContext) => ReactNode;
  panels?: ReactEditorShellPanels;
  onPanelsChange?: (panels: Required<ReactEditorShellPanels>) => void;
  underlayRenderer?: UnderlayRenderer | null;
  uploadUnderlay?: UploadUnderlay | null;
  resolveUnderlaySrc?: ResolveUnderlaySrc | null;
};

type ReactEditorShellContentProps = Pick<
  ReactEditorShellProps,
  | "theme"
  | "mode"
  | "accentColor"
  | "className"
  | "style"
  | "canvasClassName"
  | "canvasStyle"
  | "hotkeys"
  | "uiTheme"
  | "uiMessages"
  | "onStageHandleChange"
  | "toolbarActions"
  | "renderPropertiesExtension"
  | "panels"
  | "onPanelsChange"
  | "layout"
  | "runtimeDatasetVariables"
  | "onRuntimeDatasetError"
  | "onRuntimeDatasetConflict"
  | "connectionPortCatalog"
  | "underlayRenderer"
  | "uploadUnderlay"
  | "resolveUnderlaySrc"
> & {
  messages: ReactEditorMessages;
  baseBindingValues?: BindingValues;
  onObservedBindingValuesChange: (values: BindingValues) => void;
  agentConfig?: AgentClientConfig<EditorDocument>;
};

function ReactEditorShellContent({
  theme = "system",
  mode,
  accentColor,
  className,
  style,
  canvasClassName,
  canvasStyle,
  hotkeys = true,
  messages,
  uiTheme,
  uiMessages,
  onStageHandleChange,
  toolbarActions,
  renderPropertiesExtension,
  panels,
  onPanelsChange,
  layout,
  runtimeDatasetVariables: runtimeDatasetVariablesProp,
  onRuntimeDatasetError,
  onRuntimeDatasetConflict,
  connectionPortCatalog,
  underlayRenderer,
  uploadUnderlay,
  resolveUnderlaySrc,
  baseBindingValues,
  onObservedBindingValuesChange,
  agentConfig,
}: ReactEditorShellContentProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const shellMode = mode ?? snapshot.mode;
  const stageRef = useRef<StageHandle | null>(null);
  const shellRoot = useRef<HTMLDivElement>(null);
  const narrowShell = useRef(false);
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const mobileAgentTrigger = useRef<HTMLButtonElement>(null);
  const [localResourcesOpen, setResourcesOpen] = useState(true);
  const [localPropertiesOpen, setPropertiesOpen] = useState(true);
  const resourcesOpen = panels?.resources ?? localResourcesOpen;
  const propertiesOpen = panels?.properties ?? localPropertiesOpen;
  function requestPanels(change: ReactEditorShellPanels): void {
    if (change.resources !== undefined) setResourcesOpen(change.resources);
    if (change.properties !== undefined) setPropertiesOpen(change.properties);
    onPanelsChange?.({
      resources: change.resources ?? resourcesOpen,
      properties: change.properties ?? propertiesOpen,
    });
  }
  const previousPanels = useRef({ resources: resourcesOpen, properties: propertiesOpen });
  useLayoutEffect(() => {
    const current = { resources: resourcesOpen, properties: propertiesOpen };
    for (const panel of ["resources", "properties"] as const) {
      const element = shellRoot.current?.querySelector(`[data-shell-panel="${panel}"]`);
      if (
        !current[panel] &&
        previousPanels.current[panel] &&
        element?.contains(document.activeElement)
      ) {
        restoreShellFocus(
          shellRoot.current?.querySelector<HTMLElement>(`[data-shell-toggle="${panel}"]`) ?? null,
          shellRoot.current,
        );
      }
    }
    previousPanels.current = current;
  }, [resourcesOpen, propertiesOpen]);
  const [themeMode, setThemeMode] = useState(theme);
  useEffect(() => {
    setThemeMode(theme);
  }, [theme]);
  const resolvedTheme = useResolvedShellTheme(themeMode);
  const themeTokens = useMemo(
    () => resolveEditorUiThemeTokens(resolvedTheme, accentColor),
    [resolvedTheme, accentColor],
  );
  const cssVars = toEditorCssVars(themeTokens) as CSSProperties;
  useEffect(() => {
    const syncResponsivePanelState = () => {
      const width = shellRoot.current?.clientWidth ?? 0;
      if (!width) return;
      const narrow = width < 1024;
      if (narrow !== narrowShell.current) {
        setResourcesOpen(!narrow);
        setPropertiesOpen(!narrow);
        narrowShell.current = narrow;
        setMobileAgentOpen(false);
      }
    };
    syncResponsivePanelState();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncResponsivePanelState);
    if (shellRoot.current) observer.observe(shellRoot.current);
    return () => observer.disconnect();
  }, []);
  function closePanel(panel: "resources" | "properties") {
    requestPanels({ [panel]: false });
    shellRoot.current?.querySelector<HTMLButtonElement>(`[data-shell-toggle="${panel}"]`)?.focus();
  }
  function toggleResources() {
    requestPanels({
      resources: !resourcesOpen,
      ...(narrowShell.current && !resourcesOpen ? { properties: false } : {}),
    });
  }
  function toggleProperties() {
    requestPanels({
      properties: !propertiesOpen,
      ...(narrowShell.current && !propertiesOpen ? { resources: false } : {}),
    });
  }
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
  const [underlayImportSnapshot, setUnderlayImportSnapshot] = useState<UnderlayImportSnapshot>({
    status: "idle",
    pendingPageSelection: null,
    error: null,
    notices: [],
  });
  const [pendingUnderlayFitNonce, setPendingUnderlayFitNonce] = useState(0);
  const underlayImportSessionRef = useRef<UnderlayImportSession | null>(null);
  const underlayDialogTriggerRef = useRef<HTMLElement | null>(null);
  const prevUnderlayDialogOpenRef = useRef(false);
  const underlayPageDialogOpen = underlayImportSnapshot.pendingPageSelection !== null;

  const hotkeyScope = useRef<ReturnType<typeof createShellHotkeyScope> | null>(null);
  useEffect(() => {
    if (!shellRoot.current) return;
    const scope = createShellHotkeyScope(shellRoot.current);
    hotkeyScope.current = scope;
    return () => {
      scope.dispose();
      hotkeyScope.current = null;
    };
  }, []);
  useEditorHotkeys({
    enabled: () =>
      hotkeys &&
      !dataSourcesOpen &&
      !mobileAgentOpen &&
      !underlayPageDialogOpen &&
      (hotkeyScope.current?.enabled() ?? false),
  });
  useEffect(() => {
    setDataSourcesOpen(false);
  }, [layout, snapshot.mode]);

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

  const rootClassName = ["ek-editor-react", "ek-shell", className].filter(Boolean).join(" ");
  const resolvedLayout =
    layout ?? (shellMode === "display" ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL);
  const editable = shellMode === "edit";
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
  const edit = useCallback<ReactEditorShellContext["edit"]>(
    (operation) => {
      if (
        (modeRef.current ?? controller.getSnapshot().mode) !== "edit" ||
        !shellRoot.current?.isConnected
      )
        return undefined;
      return operation(controller.actions);
    },
    [controller],
  );
  const underlayRendererRef = useRef(underlayRenderer);
  underlayRendererRef.current = underlayRenderer;
  const uploadUnderlayRef = useRef(uploadUnderlay);
  uploadUnderlayRef.current = uploadUnderlay;
  const editRef = useRef(edit);
  editRef.current = edit;
  const editableRef = useRef(editable);
  editableRef.current = editable;

  useEffect(() => {
    const session = createUnderlayImportSession({
      getRenderer: () => underlayRendererRef.current,
      getUploadUnderlay: () => uploadUnderlayRef.current,
      isEditable: () => editableRef.current && Boolean(shellRoot.current?.isConnected),
      applyUnderlay: (input) => editRef.current((actions) => actions.setCanvasUnderlay(input)),
      onApplied: () => {
        setPendingUnderlayFitNonce((nonce) => nonce + 1);
      },
    });
    underlayImportSessionRef.current = session;
    setUnderlayImportSnapshot(session.getSnapshot());
    const unsubscribe = session.subscribe(() => {
      setUnderlayImportSnapshot(session.getSnapshot());
    });
    return () => {
      unsubscribe();
      session.dispose();
      if (underlayImportSessionRef.current === session) {
        underlayImportSessionRef.current = null;
      }
    };
  }, [controller]);

  useEffect(() => {
    if (pendingUnderlayFitNonce === 0) return;
    stageRef.current?.fitToWorld();
  }, [pendingUnderlayFitNonce]);

  useEffect(() => {
    const wasOpen = prevUnderlayDialogOpenRef.current;
    if (!underlayPageDialogOpen && wasOpen) {
      restoreShellFocus(underlayDialogTriggerRef.current, shellRoot.current);
      underlayDialogTriggerRef.current = null;
    }
    prevUnderlayDialogOpenRef.current = underlayPageDialogOpen;
  }, [underlayPageDialogOpen]);

  useEffect(() => {
    if (underlayRenderer) return;
    underlayImportSessionRef.current?.cancelInFlight();
    underlayImportSessionRef.current?.clearFeedback();
  }, [underlayRenderer]);

  const underlayControls = useMemo<CanvasUnderlayPanelControls>(
    () => ({
      enabled: Boolean(underlayRenderer),
      snapshot: underlayImportSnapshot,
      importFile: (file) => {
        underlayDialogTriggerRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return underlayImportSessionRef.current?.startImport(file) ?? Promise.resolve(false);
      },
      removeUnderlay: () => {
        underlayImportSessionRef.current?.cancelInFlight();
        underlayImportSessionRef.current?.clearFeedback();
        editRef.current((actions) => actions.removeCanvasUnderlay());
      },
    }),
    [underlayImportSnapshot, underlayRenderer],
  );

  const resolvedStageUiMessages = useMemo<StageUiMessages>(() => {
    const baseUnderlay: StageUnderlayUiMessages = {
      loading: messages.canvasSettings.underlayStageLoading,
      rendererUnavailable: messages.canvasSettings.underlayStageRendererUnavailable,
      passwordRequired: messages.canvasSettings.underlayStagePasswordRequired,
      corrupted: messages.canvasSettings.underlayStageCorrupted,
      notPdf: messages.canvasSettings.underlayStageNotPdf,
      loadFailed: messages.canvasSettings.underlayStageLoadFailed,
    };
    const base: StageUiMessages = {
      ...DEFAULT_STAGE_UI_MESSAGES,
      materialWarning: {
        title: messages.sidebar.missingMaterialTitle,
        typePrefix: messages.sidebar.missingMaterialTypePrefix,
      },
      exportPng: {
        ...DEFAULT_STAGE_UI_MESSAGES.exportPng,
        underlayRenderFailed: messages.feedback.exportPngUnderlayRenderFailed,
        unknownDetail: messages.feedback.exportPngUnknownDetail,
      },
      underlay: baseUnderlay,
    };
    if (!uiMessages) return base;
    return {
      ...base,
      ...uiMessages,
      materialWarning: { ...base.materialWarning, ...uiMessages.materialWarning },
      exportPng: { ...base.exportPng, ...uiMessages.exportPng },
      underlay: { ...baseUnderlay, ...uiMessages.underlay },
    };
  }, [messages, uiMessages]);
  const extensionContext: ReactEditorShellContext = {
    edit,
    document: runtimeDocument,
    selectedNodeIds: snapshot.selectedNodeIds,
    selectedNodes: snapshot.selectedNodeIds.flatMap((id) =>
      runtimeDocument.nodes.filter((node) => node.id === id),
    ),
    mode: shellMode,
    editable,
    messages,
    theme: resolvedTheme,
  };
  const visibleToolbarActions = (toolbarActions ?? []).filter((action) =>
    (action.modes ?? ["edit"]).includes(shellMode),
  );
  const actionDisabled = (action: ReactEditorToolbarAction, context = extensionContext) =>
    typeof action.disabled === "function" ? action.disabled(context) : Boolean(action.disabled);
  const propertyExtension = renderPropertiesExtension?.(extensionContext);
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

  function restoreDataSourcesFocus(): void {
    restoreShellFocus(dataSourcesTriggerRef.current, shellRoot.current);
    dataSourcesTriggerRef.current = null;
  }

  useEffect(() => {
    if (editable || !dataSourcesOpen) return;
    setDataSourcesOpen(false);
  }, [dataSourcesOpen, editable]);

  useEffect(() => {
    if (!editable) {
      setConnectionPortEditTarget(null);
      underlayImportSessionRef.current?.cancelInFlight();
    }
  }, [editable]);

  useEffect(() => {
    setConnectionPortEditTarget(null);
    return controller.subscribeDocumentChanges((event) => {
      if (event.kind === "lifecycle" || event.commandType === "document.replace") {
        setConnectionPortEditTarget(null);
        underlayImportSessionRef.current?.cancelInFlight();
        underlayImportSessionRef.current?.clearFeedback();
      } else if (event.operation === "undo" || event.operation === "redo") {
        underlayImportSessionRef.current?.clearFeedback();
      }
    });
  }, [controller]);

  useEffect(() => {
    if (agentWorkspaceEnabled) return;
    setActiveRightWorkspace("properties");
    setMobileAgentOpen(false);
    agentHighlight.clear();
  }, [agentHighlight, agentWorkspaceEnabled]);

  function showRightWorkspace(value: "properties" | "agent"): void {
    setActiveRightWorkspace(value);
    if (value === "properties") {
      stageRef.current?.clearAgentHighlights();
      stageRef.current?.setConnectionPortClarification(null);
    } else if (pendingAgentHighlightsRef.current) {
      const projected = projectAgentHighlightCandidates(pendingAgentHighlightsRef.current);
      stageRef.current?.setAgentHighlights(projected.nodes);
      stageRef.current?.setConnectionPortClarification(
        projected.ports.length ? projected.ports : null,
      );
    }
  }
  function closeMobileAgent(): void {
    setMobileAgentOpen(false);
    stageRef.current?.clearAgentHighlights();
    stageRef.current?.setConnectionPortClarification(null);
  }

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
    <div
      ref={shellRoot}
      tabIndex={-1}
      role="region"
      aria-label={messages.shell.brand}
      className={rootClassName}
      style={{ ...cssVars, ...style }}
      data-ek-theme={resolvedTheme}
    >
      <TooltipProvider delayDuration={300}>
        <div className="ek-shell-frame">
          <div className="ek-shell-toolbar">
            <EditorToolbar
              messages={messages}
              getPngBlob={getPngBlob}
              zoomBy={zoomBy}
              resetView={resetView}
              fitToWorld={fitToWorld}
              showViewControls={false}
              onOpenDataSources={openDataSources}
            >
              {visibleToolbarActions.map((action) => (
                <Button
                  key={action.id}
                  type="button"
                  variant="outline"
                  disabled={actionDisabled(action)}
                  onKeyDown={(event) => event.stopPropagation()}
                  onClick={() => {
                    const current = controller.getSnapshot();
                    const currentMode = modeRef.current ?? current.mode;
                    if (!(action.modes ?? ["edit"]).includes(currentMode)) return;
                    const document = controller.exportDocument();
                    const context: ReactEditorShellContext = {
                      ...extensionContext,
                      document,
                      mode: currentMode,
                      editable: currentMode === "edit",
                      selectedNodeIds: current.selectedNodeIds,
                      selectedNodes: current.selectedNodeIds.flatMap((id) =>
                        document.nodes.filter((node) => node.id === id),
                      ),
                    };
                    if (!actionDisabled(action, context)) action.onInvoke(context);
                  }}
                >
                  {typeof action.label === "function"
                    ? action.label(extensionContext)
                    : action.label}
                </Button>
              ))}
            </EditorToolbar>
          </div>
          <div className="ek-shell-workarea">
            {fullLayout ? (
              <nav className="ek-shell-rail" aria-label={messages.shell.brand}>
                <ShellTool
                  label={messages.shell.resources}
                  data-shell-toggle="resources"
                  icon="resources"
                  aria-expanded={resourcesOpen}
                  onClick={toggleResources}
                />
                <ShellTool
                  label={messages.shell.properties}
                  data-shell-toggle="properties"
                  icon="properties"
                  aria-expanded={propertiesOpen}
                  onClick={toggleProperties}
                />
                {editable ? (
                  <ShellTool
                    label={messages.toolbar.dataSources}
                    icon="data"
                    onClick={openDataSources}
                  />
                ) : null}
                <span className="ek-shell-rail-spacer" />
                <select
                  className="ek-shell-theme"
                  aria-label={messages.shell.theme}
                  value={themeMode}
                  onChange={(event) => setThemeMode(event.target.value as EditorThemeMode)}
                >
                  <option value="light">{messages.shell.light}</option>
                  <option value="dark">{messages.shell.dark}</option>
                  <option value="system">{messages.shell.system}</option>
                </select>
              </nav>
            ) : null}
            {fullLayout ? (
              <section
                className="ek-shell-panel ek-shell-panel--left"
                hidden={!resourcesOpen}
                data-shell-panel="resources"
                aria-label={messages.shell.resources}
              >
                <header className="ek-shell-panel-heading">
                  {messages.shell.resources}
                  <ShellTool
                    label={messages.shell.collapse}
                    icon="close"
                    onClick={() => closePanel("resources")}
                  />
                </header>
                <div className="ek-shell-panel-body">
                  <MaterialPanel editable={editable} messages={messages} />
                </div>
              </section>
            ) : null}
            <main className="ek-shell-canvas">
              <CanvasHost
                className={canvasClassName}
                style={canvasStyle}
                uiTheme={uiTheme ?? themeTokens.canvas}
                uiMessages={resolvedStageUiMessages}
                underlayRenderer={underlayRenderer}
                resolveUnderlaySrc={resolveUnderlaySrc}
                onStageHandleChange={setStageHandle}
                connectionPortEditTarget={connectionPortEditTarget}
                onConnectionPortEditIntent={onConnectionPortEditIntent}
              />
              <div
                className="ek-shell-view-tools"
                role="toolbar"
                aria-label={messages.toolbar.resetView}
              >
                <ShellTool
                  label={messages.toolbar.zoomOut}
                  icon="minus"
                  onClick={() => zoomBy(1 / 1.05)}
                />
                <ShellTool
                  label={messages.toolbar.zoomIn}
                  icon="plus"
                  onClick={() => zoomBy(1.05)}
                />
                <ShellTool label={messages.toolbar.resetView} icon="reset" onClick={resetView} />
                <ShellTool label={messages.toolbar.fitToWorld} icon="fit" onClick={fitToWorld} />
              </div>
              {agentWorkspaceEnabled ? (
                <button
                  ref={mobileAgentTrigger}
                  type="button"
                  className="ek-agent-mobile-trigger"
                  data-testid="agent-mobile-trigger"
                  aria-label={messages.agentWorkspace.title}
                  title={messages.agentWorkspace.title}
                  onClick={() => {
                    showRightWorkspace("agent");
                    setMobileAgentOpen(true);
                  }}
                >
                  Agent
                </button>
              ) : null}
            </main>
            {fullLayout ? (
              <section
                className="ek-shell-panel ek-shell-panel--right"
                hidden={!propertiesOpen}
                data-shell-panel="properties"
                aria-label={messages.shell.properties}
              >
                <header className="ek-shell-panel-heading">
                  {messages.shell.properties}
                  <ShellTool
                    label={messages.shell.collapse}
                    icon="close"
                    onClick={() => closePanel("properties")}
                  />
                </header>
                <div className="ek-shell-panel-body">
                  {fullLayout ? (
                    agentWorkspaceEnabled && agentConfig ? (
                      <Tabs
                        value={activeRightWorkspace}
                        onValueChange={(value) =>
                          showRightWorkspace(value as "properties" | "agent")
                        }
                        className="ek-shell-panel-body"
                      >
                        <TabsList aria-label={messages.agentWorkspace.title}>
                          <TabsTrigger value="properties" data-testid="properties-tab">
                            {messages.agentWorkspace.properties}
                          </TabsTrigger>
                          <TabsTrigger value="agent" data-testid="agent-tab">
                            {messages.agentWorkspace.agent}
                          </TabsTrigger>
                        </TabsList>
                        <TabsContent
                          value="properties"
                          forceMount
                          hidden={activeRightWorkspace !== "properties"}
                        >
                          <RightSidebar
                            extension={propertyExtension}
                            editable={editable}
                            messages={messages}
                            connectionPortCatalog={connectionPortCatalog}
                            connectionPortEditTarget={connectionPortEditTarget}
                            onConnectionPortEditTargetChange={setConnectionPortEditTarget}
                            underlayControls={underlayControls}
                          />
                        </TabsContent>
                        <TabsContent
                          value="agent"
                          forceMount
                          hidden={activeRightWorkspace !== "agent"}
                        >
                          <ReactAgentRuntime
                            config={agentConfig}
                            controller={controller}
                            highlight={agentHighlight}
                            messages={messages.agentWorkspace}
                            mobileOpen={mobileAgentOpen}
                            onMobileClose={closeMobileAgent}
                            onRestoreFocus={() =>
                              restoreShellFocus(mobileAgentTrigger.current, shellRoot.current)
                            }
                            theme={resolvedTheme}
                            cssVars={cssVars}
                          />
                        </TabsContent>
                      </Tabs>
                    ) : (
                      <RightSidebar
                        extension={propertyExtension}
                        editable={editable}
                        messages={messages}
                        connectionPortCatalog={connectionPortCatalog}
                        connectionPortEditTarget={connectionPortEditTarget}
                        onConnectionPortEditTargetChange={setConnectionPortEditTarget}
                        underlayControls={underlayControls}
                      />
                    )
                  ) : null}
                </div>
              </section>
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
            onObservedValuesChange={onObservedBindingValuesChange}
            onClose={closeDataSources}
            onRestoreFocus={restoreDataSourcesFocus}
            theme={resolvedTheme}
            cssVars={cssVars}
          />

          <UnderlayPageDialog
            pending={underlayImportSnapshot.pendingPageSelection}
            messages={messages.canvasSettings}
            onConfirm={(page) => underlayImportSessionRef.current?.confirmPage(page)}
            onCancel={() => underlayImportSessionRef.current?.cancelPageSelection()}
          />
        </div>
      </TooltipProvider>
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

  useLayoutEffect(() => {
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

  // Host values plus edit-time successful data source responses published by the drawer.
  const [observedBindingValues, setObservedBindingValues] =
    useState<BindingValues>(EMPTY_BINDING_VALUES);
  const observedBindingSource = useMemo<BindingValues>(
    () => ({ ...(baseBindingValues ?? EMPTY_BINDING_VALUES), ...observedBindingValues }),
    [baseBindingValues, observedBindingValues],
  );
  const observedBindingSignature = useMemo(
    () => observedBindingKeySignature(observedBindingSource),
    [observedBindingSource],
  );
  const observedBindingValuesRef = useRef(observedBindingSource);
  observedBindingValuesRef.current = observedBindingSource;
  // Memoized on the key signature so value churn never rebuilds observed candidates.
  const observedBindingIndex = useMemo(() => {
    const index = createObservedBindingIndex();
    index.replaceKeys(Object.keys(observedBindingValuesRef.current));
    return index;
  }, [observedBindingSignature]);
  // A new document discards edit-time observation context; host values still arrive via props.
  useEffect(() => {
    return controller.subscribeDocumentChanges((event) => {
      if (event.kind === "lifecycle" || event.commandType === "document.replace") {
        setObservedBindingValues(EMPTY_BINDING_VALUES);
      }
    });
  }, [controller]);

  return (
    <EditorControllerProvider controller={controller}>
      <BindingCatalogProvider catalog={props.bindingCatalog} observed={observedBindingIndex}>
        <ReactEditorShellContent
          theme={props.theme}
          mode={props.mode}
          accentColor={props.accentColor}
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
          onObservedBindingValuesChange={setObservedBindingValues}
          agentConfig={agentConfig}
          toolbarActions={props.toolbarActions}
          renderPropertiesExtension={props.renderPropertiesExtension}
          panels={props.panels}
          onPanelsChange={props.onPanelsChange}
          underlayRenderer={props.underlayRenderer}
          uploadUnderlay={props.uploadUnderlay}
          resolveUnderlaySrc={props.resolveUnderlaySrc}
        />
      </BindingCatalogProvider>
    </EditorControllerProvider>
  );
}
