import {
  hasSceneEntrance,
  createSetMotionEventsCommand,
  type MotionEventRule,
  type DocumentCommandExecutionResult,
} from "@ek-aiot/2d-editor-core";
import {
  type ExportPngOptions,
  countMotionManagerTriggerIssues,
  createMaterialImports,
  motionRuleKeyToTargetRuleId,
  projectSelectionMotionNotice,
  selectionMotionNotice,
  observeMotion,
  type InspectorView,
  type MotionManagerDataAdapter,
  type MotionSources,
} from "@ek-aiot/2d-editor-core";
import {
  usesLiveInput,
  restoreScenarioRows,
  attachTimeline,
  simulationPanelClass,
  attachSequenceEditor,
  sequenceStatus,
  createScenarioPlayer,
  emptyScenario,
  type ScenarioState,
  simulationRows,
  simulationFrame,
  simulationLabels,
  updateSimulationRow,
  simulationRange,
  simulationSelection,
  simulationKinds,
  type SimulationRow,
  hasSimulationContent,
  VIEWER_LABELS,
  MOTION_QUALITIES,
  formatMotionMetrics,
  type MotionQuality,
  type MotionMetrics,
  viewerPreference,
  changeViewer,
  MOTION_PREVIEW_RATES,
  type HostAlarms,
  type MotionViewer,
  type MotionPreference,
} from "@ek-aiot/2d-editor-core";
import {
  projectAgentHighlightCandidates,
  resolveAgentClientConfig,
  type AgentClientConfig,
  type AgentClientConfigInput,
  type AgentDiagnosticReceiver,
  type AgentHighlightCandidate,
} from "@ek-aiot/2d-editor-agent";
import {
  DEFAULT_STAGE_UI_MESSAGES,
  EditorLayout,
  EditorMode,
  collectBoundDataConnectionIds,
  createDefaultConnectionPortCatalog,
  createShellHotkeyScope,
  createUnderlayImportSession,
  findBoundNodeIdsByDevice,
  listNodeDeviceBindings,
  projectEditBindingOverlays,
  scheduleReadingExpiry,
  createRuntimeProjector,
  type ReadingDiagnostic,
  resolveConnectionPortCatalog,
  restoreShellFocus,
  type AmbiguousBindingKey,
  type ScopedBindingValue,
  type BindingValues,
  type ConnectionPortCatalog,
  type ConnectionPortEditIntent,
  type ConnectionPortEditTarget,
  type CoreDataService,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type DocumentChangeEvent,
  type EditorDocument,
  type EditorLayoutType,
  type MaterialItem,
  type NodeBindingEnumLabels,
  type NodeBindingValues,
  type PipeBindingValues,
  type ResolveUnderlaySrc,
  type SelectedBindingTarget,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
  type StageUnderlayUiMessages,
  type UnderlayImportSession,
  type UnderlayImportSnapshot,
  type UnderlayRenderer,
  type UploadUnderlay,
} from "@ek-aiot/2d-editor-core";
import type { CSSProperties, ReactNode, Ref } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Route, SlidersHorizontal } from "lucide-react";
import { CanvasHost, type CanvasHostProps } from "./CanvasHost";
import { ReactAgentRuntime } from "./agent/ReactAgentRuntime";
import type { ReactEditorToolHighlightPort } from "./agent/editorToolPort";
import { CanvasPurposeBadge } from "./components/CanvasPurposeBadge";
import { CanvasSettingsNavigationContext } from "./components/canvasSettingsNavigation";
import { EditorToolbar } from "./components/EditorToolbar";
import { MaterialPanel } from "./components/MaterialPanel";
import { RightSidebar } from "./components/RightSidebar";
import { motionAvailable } from "@ek-aiot/2d-editor-core";
import { CanvasMotionContextMenu } from "./components/CanvasMotionContextMenu";
import { MotionManagerDialog } from "./components/motion/manager/MotionManagerDialog";
import { ProcessTraceBar, type ProcessTraceBarHandle } from "./components/motion/ProcessTraceBar";
import { MotionNavigation } from "./motionNavigation";
import { useMotionIsolatedPreview } from "./hooks/useMotionIsolatedPreview";
import { ShellTool } from "./components/ShellTool";
import { DataSourcesPanel } from "./components/dataSources/DataSourcesPanel";
import type { CanvasUnderlayPanelControls } from "./components/panels/CanvasSettingsPanel";
import { UnderlayPageDialog } from "./components/panels/UnderlayPageDialog";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./components/ui/tooltip";
import { ShellPortalProvider } from "./components/ui/portal";
import {
  createEditorController,
  type CreateEditorControllerOptions,
  type EditorController,
} from "./controller/editorController";
import { EditorControllerProvider } from "./controller/editorControllerContext";
import {
  DataSourcesContext,
  type DataSourcesRuntimeContextValue,
} from "./dataSources/DataSourcesContext";
import {
  useDataSourcesService,
  useDeviceRealtimeSubscriptions,
} from "./hooks/useDataSourcesService";
import { useEditorController, useEditorSnapshot } from "./hooks/useEditorController";
import { useEditorHotkeys } from "./hooks/useEditorHotkeys";
import type {
  ReactEditorDataServiceFacet,
  ReactEditorShellContext,
  ReactEditorShellPanels,
  ReactEditorToolbarAction,
} from "./hostExtensions";
import {
  formatMessage,
  resolveReactEditorMessages,
  type DeepPartial,
  type ReactEditorLocale,
  type ReactEditorMessages,
} from "./i18n/messages";
import { createBuiltinMaterials } from "./materials";
import {
  MaterialMergeStrategy,
  resolveReactEditorMaterials,
  type MaterialMergeStrategy as MaterialMergeStrategyValue,
} from "./materials/resolve";
import {
  resolveEditorUiThemeTokens,
  toEditorCssVars,
  useResolvedShellTheme,
  type EditorThemeMode,
} from "./theme";

const EMPTY_MATERIALS: readonly MaterialItem[] = [];
const EMPTY_BINDING_VALUES: BindingValues = Object.freeze({});
const EMPTY_NODE_BINDING_VALUES: NodeBindingValues = Object.freeze({});
const EMPTY_NODE_ENUM_LABELS: NodeBindingEnumLabels = Object.freeze({});
const EMPTY_PIPE_BINDING_VALUES: PipeBindingValues = Object.freeze({});

export type ReactEditorAgentConfigInput = AgentClientConfigInput<EditorDocument>;

export type ReactEditorShellHandle = {
  readonly exportDocument: () => EditorDocument;
  readonly setMotionEvents: (
    id: string,
    events: readonly MotionEventRule[],
  ) => DocumentCommandExecutionResult | undefined;
  readonly dataService: ReactEditorDataServiceFacet;
};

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
  initialMaterials?: MaterialItem[];
  mode?: EditorMode;
  readOnly?: boolean;
  motionPaused?: boolean;
  hostAlarms?: HostAlarms;
  allowSimulation?: boolean;
  motionViewer?: MotionViewer;
  canReadMotionValue?: MotionSources["canRead"];
  layout?: EditorLayoutType;
  bindingValues?: BindingValues;
  scopedBindingValues?: readonly ScopedBindingValue[];
  onReadingDiagnostics?: (readings: readonly ReadingDiagnostic[]) => void;
  onBindingAmbiguities?: (issues: readonly AmbiguousBindingKey[]) => void;
  canPublishMaterial?: (family: string) => boolean;
  materials?: MaterialItem[];
  connectionPortCatalog?: ConnectionPortCatalog;
  materialMergeStrategy?: MaterialMergeStrategyValue;
  hotkeys?: boolean;
  locale?: ReactEditorLocale;
  messages?: DeepPartial<ReactEditorMessages>;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  onMaterialImport?: (item: MaterialItem) => void;
  onDocumentChange?: (event: DocumentChangeEvent) => void;
  dataRequestExecutor?: DataRequestExecutor | null;
  dataCredentials?: readonly DataCredentialDescriptor[];
  dataAuthRevision?: number | string;
  dataMaxResponseBytes?: number;
  shellRef?: Ref<ReactEditorShellHandle>;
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
  | "readOnly"
  | "canPublishMaterial"
  | "onMaterialImport"
  | "motionPaused"
  | "hostAlarms"
  | "allowSimulation"
  | "motionViewer"
  | "locale"
  | "accentColor"
  | "className"
  | "style"
  | "canvasClassName"
  | "canvasStyle"
  | "hotkeys"
  | "uiTheme"
  | "uiMessages"
  | "scopedBindingValues"
  | "canReadMotionValue"
  | "onReadingDiagnostics"
  | "onBindingAmbiguities"
  | "onStageHandleChange"
  | "toolbarActions"
  | "renderPropertiesExtension"
  | "panels"
  | "onPanelsChange"
  | "layout"
  | "connectionPortCatalog"
  | "underlayRenderer"
  | "uploadUnderlay"
  | "resolveUnderlaySrc"
  | "shellRef"
> & {
  onProject: (items: MaterialItem[]) => void;
  messages: ReactEditorMessages;
  baseBindingValues?: BindingValues;
  dataService: CoreDataService;
  agentConfig?: AgentClientConfig<EditorDocument>;
};

function assignRef<TValue>(ref: Ref<TValue> | undefined, value: TValue | null): void {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
  } else {
    (ref as { current: TValue | null }).current = value;
  }
}

function ReactEditorShellContent({
  onProject,
  canPublishMaterial,
  onMaterialImport,
  theme = "system",
  mode,
  readOnly = false,
  motionPaused,
  hostAlarms,
  allowSimulation = true,
  motionViewer,
  locale,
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
  connectionPortCatalog,
  underlayRenderer,
  uploadUnderlay,
  resolveUnderlaySrc,
  shellRef,
  baseBindingValues,
  scopedBindingValues,
  canReadMotionValue,
  onReadingDiagnostics,
  onBindingAmbiguities,
  dataService,
  agentConfig,
}: ReactEditorShellContentProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const shellMode = mode ?? snapshot.mode;
  const [viewer, setViewer] = useState<MotionViewer>({});
  const [target, setTarget] = useState("");
  const labels = VIEWER_LABELS[locale ?? "zh-CN"];
  const preference = viewerPreference(viewer, target);
  const updateViewer = (patch: MotionPreference) =>
    setViewer((prev) => changeViewer(prev, target, patch));
  const effectiveViewer = motionViewer ?? viewer;
  const live = usesLiveInput(shellMode, effectiveViewer.previewSource);
  useEffect(() => {
    setViewer({});
    setTarget("");
  }, [shellMode]);
  const stageRef = useRef<StageHandle | null>(null);
  const [metricsStage, setMetricsStage] = useState<StageHandle | null>(null);
  const [metrics, setMetrics] = useState<MotionMetrics>();
  useEffect(() => {
    if (shellMode !== EditorMode.EDIT) return metricsStage?.observeMotionMetrics?.(setMetrics);
  }, [metricsStage, shellMode]);
  const previewController = useMotionIsolatedPreview({
    isEditable: () => editableRef.current,
    applyStagePreview: (preview, action) => {
      stageRef.current?.setMotionPreview(preview, action);
    },
    onPreviewStart: () => {
      setRows(null);
      setTimelineOpen(false);
    },
  });
  const {
    isolatedPreview,
    setIsolatedPreview,
    controlIsolatedPreview,
    setQuickRotationPreview,
    clearAll: clearIsolatedPreview,
    handleDocumentChange: handlePreviewDocumentChange,
    handleSelectionChange: handlePreviewSelectionChange,
  } = previewController;
  const shellRoot = useRef<HTMLDivElement>(null);
  const [shellPortalContainer, setShellPortalContainer] = useState<HTMLDivElement | null>(null);
  const setShellRootRef = useCallback((node: HTMLDivElement | null) => {
    shellRoot.current = node;
    setShellPortalContainer(node);
  }, []);
  const narrowShell = useRef(false);
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const mobileAgentTrigger = useRef<HTMLButtonElement>(null);
  const [localResourcesOpen, setResourcesOpen] = useState(true);
  const [localPropertiesOpen, setPropertiesOpen] = useState(true);
  const [leftPanelView, setLeftPanelView] = useState<"resources" | "data">("resources");
  const [dataModalOpen, setDataModalOpen] = useState(false);
  const resourcesOpen = panels?.resources ?? localResourcesOpen;
  const propertiesOpen = panels?.properties ?? localPropertiesOpen;
  const editable = shellMode === EditorMode.EDIT && !readOnly;
  const effectiveLeftPanelView = editable ? leftPanelView : "resources";

  const requestPanels = useCallback(
    (change: ReactEditorShellPanels): void => {
      if (change.resources !== undefined) setResourcesOpen(change.resources);
      if (change.properties !== undefined) setPropertiesOpen(change.properties);
      onPanelsChange?.({
        resources: change.resources ?? resourcesOpen,
        properties: change.properties ?? propertiesOpen,
      });
    },
    [onPanelsChange, propertiesOpen, resourcesOpen],
  );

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
        const toggleSelector =
          panel === "resources" && effectiveLeftPanelView === "data"
            ? '[data-shell-toggle="data"]'
            : `[data-shell-toggle="${panel}"]`;
        restoreShellFocus(
          shellRoot.current?.querySelector<HTMLElement>(toggleSelector) ?? null,
          shellRoot.current,
        );
      }
    }
    previousPanels.current = current;
  }, [resourcesOpen, propertiesOpen, effectiveLeftPanelView]);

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

  function closePanel(panel: "resources" | "properties"): void {
    const toggleSelector =
      panel === "resources" && effectiveLeftPanelView === "data"
        ? '[data-shell-toggle="data"]'
        : `[data-shell-toggle="${panel}"]`;
    requestPanels({ [panel]: false });
    shellRoot.current?.querySelector<HTMLButtonElement>(toggleSelector)?.focus();
  }

  function toggleResources(): void {
    if (resourcesOpen && effectiveLeftPanelView === "data") {
      setLeftPanelView("resources");
      return;
    }
    setLeftPanelView("resources");
    requestPanels({
      resources: !resourcesOpen,
      ...(narrowShell.current && !resourcesOpen ? { properties: false } : {}),
    });
  }

  function toggleProperties(): void {
    requestPanels({
      properties: !propertiesOpen,
      ...(narrowShell.current && !propertiesOpen ? { resources: false } : {}),
    });
  }

  const toggleDataSources = useCallback((): void => {
    if (!editable) return;
    if (resourcesOpen && effectiveLeftPanelView === "data") {
      requestPanels({ resources: false });
      return;
    }
    setLeftPanelView("data");
    requestPanels({
      resources: true,
      ...(narrowShell.current ? { properties: false } : {}),
    });
  }, [editable, effectiveLeftPanelView, requestPanels, resourcesOpen]);

  const openDataSources = useCallback((): void => {
    if (!editable) return;
    setLeftPanelView("data");
    requestPanels({
      resources: true,
      ...(narrowShell.current ? { properties: false } : {}),
    });
  }, [editable, requestPanels]);

  const previousReadings = useRef("[]");
  const [tick, setTick] = useState(0);
  const project = useMemo(() => createRuntimeProjector(), [controller, live]);
  const previousAmbiguities = useRef("[]");
  const runtimeProjection = useRef<{
    controller: EditorController;
    base: BindingValues;
    applied: BindingValues;
  } | null>(null);
  const pendingAgentHighlightsRef = useRef<readonly AgentHighlightCandidate[] | null>(null);
  const dataState = useSyncExternalStore(
    useCallback((listen: () => void) => dataService.subscribe(listen), [dataService]),
    () => dataService.getState(),
    () => dataService.getState(),
  );
  const editBindingOverlays = useMemo(
    () =>
      shellMode === EditorMode.DISPLAY
        ? null
        : projectEditBindingOverlays(snapshot.document, dataService),
    [dataState, snapshot.document, dataService, shellMode],
  );
  const [selectedBinding, setSelectedBinding] = useState<SelectedBindingTarget>(null);
  const [connectionPortEditTarget, setConnectionPortEditTarget] =
    useState<ConnectionPortEditTarget | null>(null);
  const [activeRightWorkspace, setActiveRightWorkspace] = useState<"properties" | "agent">(
    "properties",
  );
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

  const [copyNoticeDevices, setCopyNoticeDevices] = useState<readonly string[]>([]);
  const canvasMainRef = useRef<HTMLElement | null>(null);
  const [canvasContextMenu, setCanvasContextMenu] = useState<{
    open: boolean;
    nodeId: string;
    x: number;
    y: number;
  }>({ open: false, nodeId: "", x: 0, y: 0 });
  const [diagnosticsRevision, setDiagnosticsRevision] = useState(0);
  const [motionManagerOpen, setMotionManagerOpen] = useState(false);
  const motionManagerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [targetMotionRuleId, setTargetMotionRuleId] = useState<string | undefined>(undefined);
  const [targetMotionFocusField, setTargetMotionFocusField] = useState<string | undefined>(
    undefined,
  );
  const clearTargetNavigation = useCallback(() => {
    setTargetMotionRuleId(undefined);
    setTargetMotionFocusField(undefined);
  }, []);
  const prevBindingNodeIdsRef = useRef<Set<string>>(
    new Set(Object.keys(controller.getSnapshot().document.dataSources.bindings)),
  );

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

  useEffect(() => {
    if (!selectedBinding) return;
    const ids = snapshot.selectedNodeIds;
    if (
      !editable ||
      connectionPortEditTarget ||
      snapshot.stageProjection.activeTool !== "select" ||
      ids.length !== 1 ||
      ids[0] !== selectedBinding.nodeId ||
      !snapshot.document.nodes
        .find((node) => node.id === selectedBinding.nodeId)
        ?.businessData.dataBindings.some((point) => point.id === selectedBinding.bindingId)
    )
      setSelectedBinding(null);
  }, [selectedBinding, editable, connectionPortEditTarget, snapshot]);

  useEditorHotkeys({
    selectedBinding,
    clearBinding: () => setSelectedBinding(null),
    enabled: () =>
      hotkeys &&
      !dataModalOpen &&
      !mobileAgentOpen &&
      !underlayPageDialogOpen &&
      !canvasContextMenu.open &&
      !motionManagerOpen &&
      (hotkeyScope.current?.enabled() ?? false),
  });

  const prevEditableRef = useRef(editable);
  useEffect(() => {
    if (!editable && prevEditableRef.current) {
      if (dataModalOpen) {
        restoreShellFocus(null, shellRoot.current);
      }
      setDataModalOpen(false);
      setLeftPanelView("resources");
      setCopyNoticeDevices([]);
    }
    prevEditableRef.current = editable;
  }, [editable, dataModalOpen]);

  const setStageHandle = useCallback(
    (handle: StageHandle | null) => {
      stageRef.current = handle;
      setMetricsStage(handle);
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
    async (pixelRatio: 1 | 2 | 3, request?: ExportPngOptions): Promise<Blob> => {
      return await getStageHandle().exportPng(request ?? { pixelRatio });
    },
    [getStageHandle],
  );

  const rootClassName = ["ek-editor-react", "ek-shell", className].filter(Boolean).join(" ");
  const resolvedLayout =
    layout ?? (shellMode === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL);
  const fullLayout = resolvedLayout === EditorLayout.FULL;
  const agentWorkspaceEnabled = Boolean(agentConfig && shellMode === EditorMode.EDIT && fullLayout);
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

  const latestReadingDiagnosticsRef = useRef<readonly ReadingDiagnostic[]>([]);
  const canReadMotionValueRef = useRef(canReadMotionValue);
  canReadMotionValueRef.current = canReadMotionValue;
  const agentMotionSource = useMemo(
    () => ({
      inspectMotion: (id: string) => stageRef.current?.inspectMotion?.(id),
      getMotionMetrics: () => stageRef.current?.getMotionMetrics?.(),
      getReadings: () => latestReadingDiagnosticsRef.current,
      getCanRead: () => canReadMotionValueRef.current,
      lookupDevice: (connectionId: string, deviceId: string) =>
        dataService.getDeviceRealtime(connectionId, deviceId).device ??
        dataService.getEditRealtimeSample(connectionId)?.recordsByDeviceId[deviceId] ??
        null,
      getDeviceName: (connectionId: string, deviceId: string) =>
        dataService.getDeviceName(connectionId, deviceId),
    }),
    [dataService],
  );

  const runtimeDocument = useMemo(
    () => controller.exportDocument(),
    [controller, snapshot.documentRevision],
  );
  const connectionCount = Object.keys(snapshot.document.dataSources.connections).length;

  const dataServiceFacet = useMemo<ReactEditorDataServiceFacet>(
    () => ({
      getDeviceRealtime: (connectionId, deviceId) =>
        dataService.getDeviceRealtime(connectionId, deviceId),
      getNodeDeviceRealtime: (nodeId) => dataService.getNodeDeviceRealtime(nodeId),
      subscribeNodeDeviceRealtime: (nodeId, subscriber) =>
        dataService.subscribeNodeDeviceRealtime(nodeId, subscriber),
      listNodeDeviceBindings: () => listNodeDeviceBindings(controller.getSnapshot().document),
      findBoundNodeIdsByDevice: (connectionId, deviceId) =>
        findBoundNodeIdsByDevice(controller.getSnapshot().document, connectionId, deviceId),
    }),
    [controller, dataService],
  );

  const edit = useCallback<ReactEditorShellContext["edit"]>(
    (operation) => {
      if (
        (modeRef.current ?? controller.getSnapshot().mode) !== EditorMode.EDIT ||
        readOnlyRef.current ||
        !shellRoot.current?.isConnected
      ) {
        return undefined;
      }
      return operation(controller.actions);
    },
    [controller],
  );

  useEffect(() => {
    const handle: ReactEditorShellHandle = Object.freeze({
      dataService: dataServiceFacet,
      exportDocument: () => controller.exportDocument(),
      setMotionEvents: (id: string, events: readonly MotionEventRule[]) =>
        edit((actions) => actions.execute(createSetMotionEventsCommand(id, events))),
    });
    assignRef(shellRef, handle);
    return () => {
      assignRef(shellRef, null);
    };
  }, [shellRef, dataServiceFacet, controller, edit]);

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
      rotationFeedback: messages.sidebar.rotationFeedback,
      rotationIllustration: messages.sidebar.rotationIllustration,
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
    dataService: dataServiceFacet,
  };
  const visibleToolbarActions = (toolbarActions ?? []).filter((action) =>
    (action.modes ?? [EditorMode.EDIT]).includes(shellMode),
  );
  const actionDisabled = (action: ReactEditorToolbarAction, context = extensionContext) =>
    typeof action.disabled === "function" ? action.disabled(context) : Boolean(action.disabled);
  const propertyExtension = renderPropertiesExtension?.(extensionContext);

  // Subscribe only to sources referenced by device, direction or speed bindings.
  const activeRealtimeConnectionIds = useMemo<readonly string[]>(() => {
    if (!live) return [];
    return collectBoundDataConnectionIds(snapshot.document);
  }, [live, snapshot.document]);

  const [rows, setRows] = useState<SimulationRow[] | null>(null);
  const [scenario, setScenario] = useState<ScenarioState>(emptyScenario);
  const player = useMemo(
    () =>
      createScenarioPlayer(
        () => stageRef.current,
        setScenario,
        (inputs) => setRows((rows) => rows && restoreScenarioRows(rows, inputs)),
      ),
    [],
  );
  useLayoutEffect(() => () => player.stopClock(), [player]);
  const scenarios = snapshot.document.canvas.motion?.scenarios ?? [];
  const sim = simulationLabels[locale ?? "zh-CN"];

  const [timelineOpen, setTimelineOpen] = useState(false);
  const canSimulate = useMemo(
    () =>
      allowSimulation &&
      shellMode !== EditorMode.DISPLAY &&
      hasSimulationContent(snapshot.document),
    [allowSimulation, shellMode, snapshot.document],
  );
  const canShowTimeline = timelineOpen && canSimulate;
  const timelineHost = useRef<HTMLDivElement>(null);
  const timelineButton = useRef<HTMLButtonElement>(null);
  const timeline = useRef<ReturnType<typeof attachTimeline> | null>(null);
  useLayoutEffect(
    () => setTimelineOpen(false),
    [shellMode, allowSimulation, effectiveViewer.previewSource],
  );
  useLayoutEffect(() => {
    if (timelineOpen) setIsolatedPreview(null);
  }, [timelineOpen, setIsolatedPreview]);
  useLayoutEffect(() => {
    const host = timelineHost.current;
    if (!host || !canShowTimeline) return;
    const session = attachTimeline(
      host,
      locale ?? "zh-CN",
      () => stageRef.current,
      editable ? (id, step) => edit((a) => a.setSequenceStep(id, step)) : undefined,
      editable ? (command) => edit((a) => a.execute(command)) : undefined,
    );
    timeline.current = session;
    return () => {
      session.destroy();
      timeline.current = null;
    };
  }, [canShowTimeline, editable, locale, edit]);
  useLayoutEffect(() => {
    timeline.current?.render(snapshot.document);
  }, [canShowTimeline, editable, locale, edit, snapshot.documentRevision]);
  const sequenceHost = useRef<HTMLDivElement>(null);
  const sequenceRows = useRef(rows);
  useLayoutEffect(() => {
    sequenceRows.current = rows;
  }, [rows]);
  const sequence = useMemo(() => sequenceStatus(snapshot.document, sim), [snapshot.document, sim]);
  useLayoutEffect(() => {
    const host = sequenceHost.current;
    if (host)
      return attachSequenceEditor(
        host,
        snapshot.document,
        sim,
        () => sequenceRows.current ?? [],
        (id, step) => edit((actions) => actions.setSequenceStep(id, step)),
      );
  }, [!!rows, editable, sim, snapshot.documentRevision, edit]);

  useLayoutEffect(() => {
    if (rows) applyRows(null);
  }, [allowSimulation, shellMode, snapshot.documentRevision, effectiveViewer.previewSource]);
  function applyRows(next: SimulationRow[] | null) {
    if (next) {
      setIsolatedPreview(null);
      player.stopClock();
    } else {
      player.close();
    }
    setRows(next);
    if (next) stageRef.current?.setMotionSimulation(simulationFrame(snapshot.document, next));
  }
  function readSimulationRows() {
    return simulationRows(
      {
        snapshot: snapshot.document,
        hostBindingValues: baseBindingValues,
        hostScopedBindingValues: scopedBindingValues,
      },
      dataService,
    );
  }
  function toggleSimulation() {
    applyRows(rows ? null : readSimulationRows());
  }
  function updateRow(i: number, kind: SimulationRow["kind"] | "sample", value?: string) {
    if (rows) applyRows(updateSimulationRow(rows, i, kind, value, readSimulationRows));
  }
  const realtimeStates = useDeviceRealtimeSubscriptions(dataService, activeRealtimeConnectionIds);

  useEffect(() => {
    return () => {
      const previous = runtimeProjection.current;
      runtimeProjection.current = null;
      if (
        previous?.controller === controller &&
        previous.applied === controller.getSnapshot().bindingValues
      ) {
        controller.setBindingValues(previous.base);
      }
    };
  }, [controller]);

  useLayoutEffect(() => {
    const previous = runtimeProjection.current;
    if (!live && baseBindingValues === undefined && !previous) {
      stageRef.current?.setMotionSources?.({
        bindings: snapshot.document.dataSources.bindings,
        canRead: canReadMotionValue,
      });
      return;
    }

    // The controller also stores the stage projection. Never reuse those output
    // values as host input after a rebind, a removed reading or a mode change.
    const current = controller.getSnapshot().bindingValues;
    const base =
      baseBindingValues ??
      (previous?.controller === controller && previous.applied === current
        ? previous.base
        : current);
    const projected = live
      ? project({
          snapshot: snapshot.document,
          realtimeByConnectionId: realtimeStates,
          hostBindingValues: base,
          hostScopedBindingValues: scopedBindingValues,
        })
      : undefined;

    controller.setBindingValues(
      projected?.bindingValues ?? base,
      projected?.nodeBindingValues ?? EMPTY_NODE_BINDING_VALUES,
      projected?.nodeEnumLabels ?? EMPTY_NODE_ENUM_LABELS,
      projected?.pipeBindingValues ?? EMPTY_PIPE_BINDING_VALUES,
      projected?.feedbackIssues,
    );
    runtimeProjection.current = live
      ? {
          controller,
          base,
          applied: controller.getSnapshot().bindingValues,
        }
      : null;
    const readings = projected?.readingDiagnostics ?? [];
    latestReadingDiagnosticsRef.current = readings;
    stageRef.current?.setMotionSources?.({
      readings,
      bindings: snapshot.document.dataSources.bindings,
      canRead: canReadMotionValue,
    });
    setDiagnosticsRevision((rev) => rev + 1);
    const key = JSON.stringify(readings);
    if (key !== previousReadings.current) {
      previousReadings.current = key;
      onReadingDiagnostics?.(readings);
    }
    const issues = projected?.ambiguousBindingKeys ?? [];
    const signature = JSON.stringify(issues);
    if (signature !== previousAmbiguities.current) {
      previousAmbiguities.current = signature;
      onBindingAmbiguities?.(issues);
    }
    return scheduleReadingExpiry(projected?.nextExpiryAt, () => setTick((t) => t + 1));
  }, [
    project,
    tick,
    canReadMotionValue,
    onReadingDiagnostics,
    controller,
    baseBindingValues,
    scopedBindingValues,
    onBindingAmbiguities,
    live,
    realtimeStates,
    snapshot.document,
  ]);

  useEffect(() => {
    if (!editable) {
      clearIsolatedPreview();
      setConnectionPortEditTarget(null);
      underlayImportSessionRef.current?.cancelInFlight();
    }
  }, [editable, clearIsolatedPreview]);

  useEffect(() => {
    handlePreviewSelectionChange(snapshot.selectedNodeIds);
  }, [snapshot.selectedNodeIds, handlePreviewSelectionChange]);

  useEffect(() => {
    setSelectedBinding(null);
    setConnectionPortEditTarget(null);
    prevBindingNodeIdsRef.current = new Set(
      Object.keys(controller.getSnapshot().document.dataSources.bindings),
    );
    return controller.subscribeDocumentChanges((event) => {
      handlePreviewDocumentChange(event);
      if (event.kind === "lifecycle" || event.commandType === "document.replace") {
        project.reset();
        setSelectedBinding(null);
        setConnectionPortEditTarget(null);
        setCopyNoticeDevices([]);
        underlayImportSessionRef.current?.cancelInFlight();
        underlayImportSessionRef.current?.clearFeedback();
      } else if (event.operation === "undo" || event.operation === "redo") {
        underlayImportSessionRef.current?.clearFeedback();
      } else if (
        event.kind === "command" &&
        event.operation === "execute" &&
        event.commandType === "node.paste"
      ) {
        const previousIds = prevBindingNodeIdsRef.current;
        const copiedDeviceIds = new Set<string>();
        for (const [nodeId, binding] of Object.entries(event.document.dataSources.bindings)) {
          if (!previousIds.has(nodeId)) {
            copiedDeviceIds.add(binding.deviceId);
          }
        }
        if (copiedDeviceIds.size > 0) {
          setCopyNoticeDevices([...copiedDeviceIds].sort((a, b) => a.localeCompare(b)));
        }
      }
      prevBindingNodeIdsRef.current = new Set(Object.keys(event.document.dataSources.bindings));
    });
  }, [controller, handlePreviewDocumentChange, project]);

  useEffect(() => {
    if (agentWorkspaceEnabled) return;
    setActiveRightWorkspace("properties");
    setMobileAgentOpen(false);
    agentHighlight.clear();
  }, [agentHighlight, agentWorkspaceEnabled]);

  const [motionRequest, setMotionRequest] =
    useState<import("@ek-aiot/2d-editor-core").MotionRequest>();
  const [canvasSettingsRequest, setCanvasSettingsRequest] = useState(0);
  const canOpenMotion = editable && fullLayout && panels?.properties !== false;
  const canOpenCanvasSettings = fullLayout && panels?.properties !== false;
  const openCanvasSettings = useCallback(() => {
    if (!canOpenCanvasSettings) return;
    showRightWorkspace("properties");
    requestPanels({ properties: true, ...(narrowShell.current ? { resources: false } : {}) });
    setCanvasSettingsRequest((nonce) => nonce + 1);
  }, [canOpenCanvasSettings, requestPanels]);
  const [inspectId, setInspectId] = useState("");
  const [view, setView] = useState<InspectorView>();
  const english = (locale ?? "zh-CN") !== "zh-CN";
  const motionNotice = useMemo(
    () =>
      selectionMotionNotice(
        snapshot.document,
        snapshot.selectedNodeIds,
        messages.toolbar.motionManager,
      ),
    [snapshot.document, snapshot.selectedNodeIds, messages.toolbar.motionManager],
  );
  const selectionMotionSummary = useMemo(
    () => projectSelectionMotionNotice(snapshot.document, snapshot.selectedNodeIds),
    [snapshot.document, snapshot.selectedNodeIds],
  );
  const motionIssueBadgeCount = useMemo(() => {
    void snapshot.documentRevision;
    return countMotionManagerTriggerIssues(snapshot.document, snapshot.materials);
  }, [snapshot.document, snapshot.documentRevision, snapshot.materials]);
  const motionToolbarTooltip = useMemo(() => {
    const parts: string[] = [];
    if (motionNotice) parts.push(motionNotice);
    if (motionIssueBadgeCount > 0) {
      parts.push(
        messages.motionManagerWorkbench.toolbarIssueTooltip.replace(
          "{count}",
          String(motionIssueBadgeCount),
        ),
      );
    }
    return parts.length > 0
      ? parts.join(" · ")
      : messages.motionManagerWorkbench.toolbarTooltipDefault;
  }, [motionNotice, motionIssueBadgeCount, messages.motionManagerWorkbench]);
  const motionManagerAdapter = useMemo<MotionManagerDataAdapter>(
    () => ({
      fetchDevices: (id, signal) => dataService.readDeviceEndpoint?.(id, "deviceList", signal),
      lookupDevice: (c, d) =>
        dataService.getDeviceRealtime(c, d).device ??
        dataService.getEditRealtimeSample(c)?.recordsByDeviceId[d] ??
        null,
      inspectMotion: (id) => stageRef.current?.inspectMotion?.(id),
      getSimulationRows: () => sequenceRows.current ?? [],
      executeCommand: (command) => edit((actions) => actions.execute(command))?.status,
      applyBatch: (keys, action) => edit((actions) => actions.manageMotion(keys, action))?.status,
    }),
    [dataService, edit, metricsStage],
  );
  const canProcessTrace = snapshot.document.topologicalConnections.length > 0;
  const [processTraceOpen, setProcessTraceOpen] = useState(false);
  const [processTracePlaying, setProcessTracePlaying] = useState(false);
  const [processTraceSteps, setProcessTraceSteps] = useState<string[]>([]);
  const processTraceTriggerRef = useRef<HTMLButtonElement | null>(null);
  const processTraceBarRef = useRef<ProcessTraceBarHandle | null>(null);

  useEffect(() => {
    if (!canProcessTrace) {
      if (processTraceOpen) {
        processTraceBarRef.current?.stop();
        setProcessTraceOpen(false);
        setProcessTracePlaying(false);
      }
      setProcessTraceSteps([]);
    }
  }, [canProcessTrace, processTraceOpen]);

  const openProcessTrace = useCallback(() => {
    if (!canProcessTrace) return;
    setMotionManagerOpen(false);
    setProcessTraceOpen(true);
    queueMicrotask(() => {
      processTraceBarRef.current?.focus();
    });
  }, [canProcessTrace]);

  const closeProcessTrace = useCallback((restoreFocus = true) => {
    processTraceBarRef.current?.stop();
    setProcessTraceOpen(false);
    setProcessTracePlaying(false);
    if (restoreFocus) {
      queueMicrotask(() => {
        restoreShellFocus(processTraceTriggerRef.current, shellRoot.current);
      });
    }
  }, []);

  const toggleProcessTrace = useCallback(() => {
    if (processTraceOpen) {
      closeProcessTrace(true);
    } else {
      openProcessTrace();
    }
  }, [processTraceOpen, closeProcessTrace, openProcessTrace]);
  const diagnosticNodes = useMemo(
    () => snapshot.document.nodes.filter((n) => n.motion?.rotation || n.motion?.styles?.length),
    [snapshot.document.nodes],
  );
  useLayoutEffect(() => setInspectId(""), [shellMode]);
  useLayoutEffect(() => {
    setView(undefined);
    if (!diagnosticNodes.some((n) => n.id === inspectId)) {
      setInspectId("");
      return;
    }
    if (stageRef.current) return observeMotion(stageRef.current, inspectId, english, setView);
  }, [inspectId, english, diagnosticNodes, canReadMotionValue]);
  const openMotion = useCallback(
    (nodeId: string, propertyId?: string, locate = false) => {
      if (!canOpenMotion) return;
      controller.actions.setSelectedNodeIds([nodeId]);
      setSelectedBinding(null);
      showRightWorkspace("properties");
      requestPanels({ properties: true, ...(narrowShell.current ? { resources: false } : {}) });
      setMotionRequest({ nodeId, propertyId, locate });
    },
    [canOpenMotion, controller.actions, requestPanels],
  );
  const clearMotionRequest = useCallback(() => {
    setMotionRequest(undefined);
  }, []);
  function locateInput(field: string) {
    if (!canOpenMotion) return;
    const id = inspectId;
    const rule = diagnosticNodes.find((n) => n.id === id)?.motion?.rotation;
    if (!rule) return;
    setInspectId("");
    setTargetMotionRuleId("rotation");
    setTargetMotionFocusField(field);
    openMotion(id, undefined, true);
  }
  function locateRule(index?: number) {
    const id = inspectId;
    const node = snapshot.document.nodes.find((item) => item.id === id);
    const styleRule = index !== undefined ? node?.motion?.styles?.[index] : undefined;
    setInspectId("");
    setTargetMotionRuleId(
      index === undefined ? "rotation" : styleRule ? `styles:${styleRule.id}` : undefined,
    );
    setTargetMotionFocusField(index === undefined ? undefined : `style-name-${index}`);
    openMotion(id, undefined, true);
  }
  useEffect(() => {
    setMotionManagerOpen(false);
  }, [editable]);
  const locateFromMotionManager = useCallback(
    (nodeId: string, ruleKey?: string) => {
      setMotionManagerOpen(false);
      if (canOpenMotion) {
        setTargetMotionRuleId(ruleKey ? motionRuleKeyToTargetRuleId(ruleKey) : undefined);
        setTargetMotionFocusField(undefined);
        openMotion(nodeId, undefined, true);
      } else {
        controller.actions.setSelectedNodeIds([nodeId]);
      }
    },
    [canOpenMotion, controller.actions, openMotion],
  );

  const canPublishMaterialRef = useRef(canPublishMaterial);
  canPublishMaterialRef.current = canPublishMaterial;
  const onMaterialImportRef = useRef(onMaterialImport);
  onMaterialImportRef.current = onMaterialImport;
  const motionPublisher = useMemo(
    () => ({
      canPublish: (family: string) =>
        editableRef.current && !!canPublishMaterialRef.current?.(family),
      save: (item: MaterialItem) => {
        const currentMaterials = controller.getSnapshot().materials;
        if (!editableRef.current || currentMaterials.some((m) => m.type === item.type)) {
          return false;
        }
        controller.setMaterials([item, ...currentMaterials]);
        onMaterialImportRef.current?.(item);
        return true;
      },
    }),
    [controller],
  );
  const inspectMotionFromStage = useCallback(
    (id: string) => stageRef.current?.inspectMotion?.(id),
    [],
  );
  const canvasSettingsNavValue = useMemo(
    () => ({
      request: canvasSettingsRequest,
      openCanvasSettings,
    }),
    [canvasSettingsRequest, openCanvasSettings],
  );
  const motionNavigationValue = useMemo(
    () => ({
      publisher: motionPublisher,
      locale: locale ?? ("zh-CN" as const),
      english,
      open: openMotion,
      request: motionRequest,
      clearRequest: clearMotionRequest,
      targetRuleId: targetMotionRuleId,
      targetFocusField: targetMotionFocusField,
      clearTargetNavigation,
      diagnosticsRevision,
      inspect: setInspectId,
      inspectMotion: inspectMotionFromStage,
      isolatedPreview,
      setIsolatedPreview,
      controlIsolatedPreview,
      setQuickRotationPreview,
    }),
    [
      motionPublisher,
      locale,
      english,
      openMotion,
      motionRequest,
      clearMotionRequest,
      targetMotionRuleId,
      targetMotionFocusField,
      clearTargetNavigation,
      diagnosticsRevision,
      inspectMotionFromStage,
      isolatedPreview,
      setIsolatedPreview,
      controlIsolatedPreview,
      setQuickRotationPreview,
    ],
  );

  const canvasContextNode = canvasContextMenu.nodeId
    ? (snapshot.document.nodes.find((item) => item.id === canvasContextMenu.nodeId) ?? null)
    : null;

  useEffect(() => {
    const canvasEl = canvasMainRef.current;
    if (!canvasEl) return;
    const onNodeContext = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      if (!canOpenMotion) return;
      const detail = event.detail as { nodeId?: string; x?: number; y?: number } | null;
      const nodeId = detail?.nodeId;
      if (!nodeId) return;
      const currentSnap = controller.getSnapshot();
      const node = currentSnap.document.nodes.find((item) => item.id === nodeId);
      if (!node || !motionAvailable(node.type, currentSnap.materials)) return;
      const box = canvasEl.getBoundingClientRect();
      const x = Math.max(0, Math.min((detail.x ?? box.left) - box.left, Math.max(0, box.width)));
      const y = Math.max(0, Math.min((detail.y ?? box.top) - box.top, Math.max(0, box.height)));
      setCanvasContextMenu({ open: true, nodeId, x, y });
    };
    canvasEl.addEventListener("ek-node-context", onNodeContext);
    return () => {
      canvasEl.removeEventListener("ek-node-context", onNodeContext);
    };
  }, [canOpenMotion, controller]);

  useEffect(() => {
    if (!canvasContextMenu.open) return;
    const node = snapshot.document.nodes.find((item) => item.id === canvasContextMenu.nodeId);
    if (!canOpenMotion || !node || !motionAvailable(node.type, snapshot.materials)) {
      setCanvasContextMenu((prev) => (prev.open ? { ...prev, open: false } : prev));
    }
  }, [
    canOpenMotion,
    canvasContextMenu.open,
    canvasContextMenu.nodeId,
    snapshot.document.nodes,
    snapshot.materials,
  ]);

  useEffect(() => {
    if (!canOpenMotion || motionRequest?.nodeId !== snapshot.singleSelectedNode?.id)
      setMotionRequest(undefined);
  }, [canOpenMotion, motionRequest, snapshot.singleSelectedNode?.id]);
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

  const dataSourcesContextValue = useMemo<DataSourcesRuntimeContextValue>(
    () => ({
      service: dataService,
      selectMeasurement: (target) => {
        if (target) controller.actions.setActiveTool("select");
        setSelectedBinding(target);
      },
      openDataSources: editable ? openDataSources : null,
    }),
    [controller, dataService, editable, openDataSources],
  );

  return (
    <DataSourcesContext.Provider value={dataSourcesContextValue}>
      <div
        ref={setShellRootRef}
        tabIndex={-1}
        role="region"
        aria-label={messages.shell.brand}
        className={rootClassName}
        style={{ ...cssVars, ...style }}
        data-ek-theme={resolvedTheme}
      >
        <ShellPortalProvider container={shellPortalContainer}>
          <TooltipProvider delayDuration={300}>
            <div className="ek-shell-frame">
              <div className="ek-shell-toolbar">
                <EditorToolbar
                  onProject={onProject}
                  messages={messages}
                  allowSimulation={allowSimulation}
                  getPngBlob={getPngBlob}
                  zoomBy={zoomBy}
                  resetView={resetView}
                  fitToWorld={fitToWorld}
                  showViewControls={false}
                  onOpenDataSources={toggleDataSources}
                >
                  <CanvasPurposeBadge
                    editable={editable}
                    canOpenSettings={canOpenCanvasSettings}
                    messages={messages.canvasSettings}
                    onOpenSettings={openCanvasSettings}
                  />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        ref={motionManagerTriggerRef}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="ek-motion-mgr-trigger"
                        name="manageMotion"
                        data-testid="motion-manager-trigger"
                        title={motionToolbarTooltip}
                        onKeyDown={(event) => event.stopPropagation()}
                        onClick={() => setMotionManagerOpen(true)}
                      >
                        <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                        <span>{messages.toolbar.motionManager.title}</span>
                        {selectionMotionSummary.hasIssues || motionIssueBadgeCount > 0 ? (
                          <Badge
                            variant="error"
                            className="ek-motion-mgr-trigger-badge"
                            data-testid="motion-manager-toolbar-badge"
                          >
                            {motionIssueBadgeCount > 0
                              ? motionIssueBadgeCount
                              : selectionMotionSummary.externalSources.filter((s) => s.missing)
                                  .length}
                          </Badge>
                        ) : selectionMotionSummary.externalSources.length > 0 ? (
                          <Badge
                            variant="secondary"
                            className="ek-motion-mgr-trigger-badge"
                            data-testid="motion-manager-toolbar-badge"
                          >
                            ↗ {selectionMotionSummary.externalSources.length}
                          </Badge>
                        ) : null}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{motionToolbarTooltip}</TooltipContent>
                  </Tooltip>
                  {canProcessTrace ? (
                    <Button
                      ref={processTraceTriggerRef}
                      type="button"
                      variant="outline"
                      size="sm"
                      className={[
                        "ek-motion-mgr-trigger",
                        processTraceOpen ? "ek-trace-trigger--active" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      name="editProcessTrace"
                      data-testid="process-trace-trigger"
                      aria-expanded={processTraceOpen}
                      title={messages.motionManagerWorkbench.processTraceDesc}
                      onKeyDown={(event) => event.stopPropagation()}
                      onClick={toggleProcessTrace}
                    >
                      <Route className="size-3.5" aria-hidden="true" />
                      <span>{messages.motionManagerWorkbench.processTraceTrigger}</span>
                      {processTracePlaying ? (
                        <Badge variant="simulated" className="ek-motion-mgr-trigger-badge">
                          ●
                        </Badge>
                      ) : null}
                    </Button>
                  ) : null}
                  <MotionManagerDialog
                    open={motionManagerOpen}
                    doc={snapshot.document}
                    revision={snapshot.documentRevision}
                    selectedNodeIds={snapshot.selectedNodeIds}
                    materials={snapshot.materials}
                    editable={editable}
                    locale={locale ?? "zh-CN"}
                    messages={messages}
                    adapter={motionManagerAdapter}
                    triggerEl={motionManagerTriggerRef.current}
                    shellEl={shellRoot.current}
                    onOpenChange={setMotionManagerOpen}
                    onLocate={locateFromMotionManager}
                    onLaunchProcessTrace={openProcessTrace}
                  />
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
                        if (!(action.modes ?? [EditorMode.EDIT]).includes(currentMode)) return;
                        const document = controller.exportDocument();
                        const context: ReactEditorShellContext = {
                          ...extensionContext,
                          document,
                          mode: currentMode,
                          editable: currentMode === EditorMode.EDIT && !readOnlyRef.current,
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
                      aria-expanded={resourcesOpen && effectiveLeftPanelView === "resources"}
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
                        data-shell-toggle="data"
                        icon="data"
                        badge={connectionCount}
                        aria-expanded={resourcesOpen && effectiveLeftPanelView === "data"}
                        onClick={toggleDataSources}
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
                    data-panel-view={effectiveLeftPanelView}
                    aria-label={
                      effectiveLeftPanelView === "data"
                        ? messages.dataSources.panelLabel
                        : messages.shell.resources
                    }
                  >
                    <header className="ek-shell-panel-heading">
                      {effectiveLeftPanelView === "data"
                        ? messages.dataSources.panelLabel
                        : messages.shell.resources}
                      <ShellTool
                        label={messages.shell.collapse}
                        icon="close"
                        onClick={() => closePanel("resources")}
                      />
                    </header>
                    <div
                      className="ek-shell-panel-body"
                      hidden={effectiveLeftPanelView === "data" && editable}
                    >
                      <MaterialPanel
                        english={english}
                        onMaterialImport={onMaterialImport}
                        onMotion={canOpenMotion ? openMotion : undefined}
                        nodeDeviceLabels={editBindingOverlays?.nodeDeviceLabels}
                        editable={editable}
                        messages={messages}
                      />
                    </div>
                    {effectiveLeftPanelView === "data" && editable ? (
                      <div className="ek-shell-panel-body">
                        <DataSourcesPanel
                          service={dataService}
                          messages={messages.dataSources}
                          onModalOpenChange={setDataModalOpen}
                        />
                      </div>
                    ) : null}
                  </section>
                ) : null}
                <main ref={canvasMainRef} className="ek-shell-canvas">
                  {processTraceOpen && canProcessTrace ? (
                    <ProcessTraceBar
                      ref={processTraceBarRef}
                      doc={snapshot.document}
                      steps={processTraceSteps}
                      onStepsChange={setProcessTraceSteps}
                      mode={shellMode}
                      shellEl={shellRoot.current}
                      messages={messages}
                      setProcessTrace={stageRef.current?.setProcessTrace}
                      onClose={() => closeProcessTrace(true)}
                      onPlayingChange={setProcessTracePlaying}
                    />
                  ) : null}
                  {canOpenMotion ? (
                    <CanvasMotionContextMenu
                      open={canvasContextMenu.open}
                      x={canvasContextMenu.x}
                      y={canvasContextMenu.y}
                      nodeName={canvasContextNode?.name ?? ""}
                      messages={messages}
                      onOpenChange={(open) => setCanvasContextMenu((prev) => ({ ...prev, open }))}
                      onAddMotion={() => openMotion(canvasContextMenu.nodeId, undefined, false)}
                    />
                  ) : null}
                  {!!diagnosticNodes.length && (
                    <section
                      className="absolute right-3 top-3 z-20 max-h-[70%] max-w-[calc(100%-1.5rem)] overflow-auto rounded-lg bg-white p-2 text-xs text-slate-900 shadow-md"
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Escape") setInspectId("");
                      }}
                    >
                      <button
                        type="button"
                        className="font-medium text-blue-700"
                        name="inspectMotion"
                        aria-expanded={!!inspectId}
                        onClick={() =>
                          setInspectId(
                            inspectId
                              ? ""
                              : (
                                  diagnosticNodes.find(
                                    (n) => n.id === snapshot.selectedNodeIds[0],
                                  ) ?? diagnosticNodes[0]!
                                ).id,
                          )
                        }
                      >
                        {english ? "Motion diagnostics" : "动效诊断"}
                      </button>
                      {inspectId && (
                        <div className="w-72 max-w-full space-y-2 p-1">
                          <select
                            value={inspectId}
                            onChange={(e) => setInspectId(e.target.value)}
                            className="max-w-full"
                            aria-label={english ? "Object" : "对象"}
                          >
                            {diagnosticNodes.map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.id}
                              </option>
                            ))}
                          </select>
                          {view && (
                            <>
                              <pre
                                data-motion-report=""
                                className="whitespace-pre-wrap break-all leading-5"
                              >
                                {view.text}
                              </pre>
                              {canOpenMotion && (
                                <div className="flex flex-wrap gap-2 text-blue-700">
                                  {view.report.rotation && (
                                    <button
                                      type="button"
                                      name="locateRotation"
                                      onClick={() => locateRule()}
                                    >
                                      {english ? "Rotation settings" : "定位旋转设置"}
                                    </button>
                                  )}
                                  {view.links.map((link) => (
                                    <button
                                      type="button"
                                      key={link.name}
                                      name={link.name}
                                      onClick={() => locateInput(link.field)}
                                    >
                                      {link.label}
                                    </button>
                                  ))}
                                  {view.report.styles.map((s, i) => (
                                    <button key={s.id} type="button" onClick={() => locateRule(i)}>
                                      {english ? "Settings" : "定位"} · {s.name}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {canSimulate && !rows && !timelineOpen && (
                                <button
                                  type="button"
                                  className="text-blue-700"
                                  onClick={toggleSimulation}
                                >
                                  {english ? "Simulate inputs" : "模拟输入"}
                                </button>
                              )}
                              <details>
                                <summary>{english ? "Recent changes" : "近期变化"}</summary>
                                {view.recent.map((line, i) => (
                                  <p key={i}>{line}</p>
                                ))}
                              </details>
                            </>
                          )}
                        </div>
                      )}
                    </section>
                  )}
                  <CanvasHost
                    className={canvasClassName}
                    style={canvasStyle}
                    uiTheme={uiTheme ?? themeTokens.canvas}
                    uiMessages={resolvedStageUiMessages}
                    underlayRenderer={underlayRenderer}
                    resolveUnderlaySrc={resolveUnderlaySrc}
                    onStageHandleChange={setStageHandle}
                    motionPaused={motionPaused}
                    hostAlarms={hostAlarms}
                    motionViewer={effectiveViewer}
                    editBindingOverlays={editBindingOverlays}
                    selectedBinding={selectedBinding}
                    onBindingSelectionChange={(target) => {
                      setSelectedBinding(target);
                      if (target && activeRightWorkspace !== "properties")
                        showRightWorkspace("properties");
                    }}
                    connectionPortEditTarget={connectionPortEditTarget}
                    onConnectionPortEditIntent={onConnectionPortEditIntent}
                  />
                  {canSimulate && (
                    <section
                      className={simulationPanelClass(timelineOpen)}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Escape") {
                          if (timelineOpen) {
                            setTimelineOpen(false);
                            timelineButton.current?.focus();
                          } else applyRows(null);
                        }
                      }}
                    >
                      <button
                        type="button"
                        className="font-medium text-blue-700"
                        hidden={timelineOpen}
                        name="simulateInputs"
                        aria-expanded={!!rows}
                        onClick={toggleSimulation}
                      >
                        {sim[snapshot.document.canvas.motion?.purpose ?? "monitoring"]} ·{" "}
                        {rows ? sim.stop : sim.start}
                      </button>
                      {!rows &&
                        (timelineOpen || snapshot.document.nodes.some((n) => n.sequence)) && (
                          <button
                            ref={timelineButton}
                            className="ml-2 font-medium text-blue-700"
                            type="button"
                            name="timeline"
                            aria-expanded={timelineOpen}
                            onClick={() => setTimelineOpen(!timelineOpen)}
                          >
                            {locale === "en-US" ? "Timeline" : "时间轴"} {timelineOpen ? "−" : "+"}
                          </button>
                        )}
                      {timelineOpen && <div ref={timelineHost} className="overflow-auto" />}
                      {rows && (
                        <div className="mt-2 flex max-w-md flex-wrap items-center gap-2">
                          <fieldset className="flex w-full flex-wrap items-center gap-2 rounded border p-2">
                            <legend>
                              {sim.sequence} · {sequence.text}
                            </legend>
                            {editable && (
                              <div
                                ref={sequenceHost}
                                className="flex flex-wrap items-center gap-2"
                              />
                            )}
                            {scenario.outcome === "playing" && (
                              <button
                                type="button"
                                name="pauseSequence"
                                onClick={() => player.pauseSequence()}
                              >
                                {sim.pause}
                              </button>
                            )}
                            {scenario.outcome === "paused" && (
                              <button
                                type="button"
                                name="resumeSequence"
                                onClick={() => player.resumeSequence()}
                              >
                                {sim.resume}
                              </button>
                            )}
                            {scenario.outcome === "playing" || scenario.outcome === "paused" ? (
                              <button
                                type="button"
                                name="stopSequence"
                                onClick={() => player.stopSequence()}
                              >
                                {sim.stopSequence}
                              </button>
                            ) : (
                              <button
                                type="button"
                                name="playSequence"
                                disabled={!sequence.ready}
                                onClick={() => player.playSequence(snapshot.document)}
                              >
                                {sim.play} · {sim.sequence}
                              </button>
                            )}
                            {(scenario.outcome === "playing" || scenario.outcome === "paused") &&
                              sequence.conditions?.map((name) => (
                                <label key={name}>
                                  <input
                                    type="checkbox"
                                    disabled={scenario.outcome === "paused"}
                                    onChange={(e) =>
                                      player.setSequenceCondition(name, e.currentTarget.checked)
                                    }
                                  />
                                  {sim.condition} · {name}
                                </label>
                              ))}
                            {(scenario.outcome === "playing" || scenario.outcome === "paused") &&
                              sequence.events?.map((name) => (
                                <button
                                  key={name}
                                  type="button"
                                  name="emitSequenceEvent"
                                  disabled={scenario.outcome === "paused"}
                                  onClick={() => player.emitSequenceEvent(name)}
                                >
                                  {sim.event} · {name}
                                </button>
                              ))}
                            {scenario.outcome && <span role="status">{sim[scenario.outcome]}</span>}
                          </fieldset>
                          <select
                            name="loadScenario"
                            aria-label={sim.load}
                            value={
                              scenarios.some((s) => s.name === scenario.name) ? scenario.name : ""
                            }
                            onChange={(e) =>
                              player.load(
                                snapshot.document,
                                scenarios.find((s) => s.name === e.target.value),
                              )
                            }
                          >
                            <option value="">{sim.load}</option>
                            {scenarios.map((s) => (
                              <option key={s.name}>{s.name}</option>
                            ))}
                          </select>
                          {editable && (
                            <>
                              <input
                                name="scenarioName"
                                placeholder={sim.scenario}
                                aria-label={sim.scenario}
                                value={scenario.name}
                                onChange={(e) => player.configure({ name: e.target.value })}
                              />
                              <label>
                                {sim.time}
                                <input
                                  className="w-24"
                                  type="number"
                                  min="0"
                                  name="scenarioTime"
                                  value={scenario.time}
                                  onChange={(e) =>
                                    player.configure({ time: Number(e.target.value) })
                                  }
                                />
                              </label>
                              <button
                                type="button"
                                name="recordFrame"
                                onClick={() => player.record(snapshot.document, rows)}
                              >
                                {sim.record}
                              </button>
                              <button
                                type="button"
                                name="saveScenario"
                                disabled={!scenario.name.trim() || !scenario.frames.length}
                                onClick={() =>
                                  edit((actions) =>
                                    actions.saveScenario({
                                      name: scenario.name.trim(),
                                      frames: scenario.frames,
                                    }),
                                  )
                                }
                              >
                                {sim.save}
                              </button>
                              {rows.some((row) => row.sampled) && <span>{sim.excluded}</span>}
                            </>
                          )}
                          {scenario.frames.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={scenario.playing ? player.pause : player.play}
                              >
                                {scenario.playing ? sim.pause : sim.play}
                              </button>
                              <button type="button" onClick={player.reset}>
                                {sim.reset}
                              </button>
                              <select
                                aria-label={sim.rate}
                                value={scenario.rate}
                                onChange={(e) => player.configure({ rate: Number(e.target.value) })}
                              >
                                {MOTION_PREVIEW_RATES.map((rate) => (
                                  <option key={rate} value={rate}>
                                    {rate}×
                                  </option>
                                ))}
                              </select>
                              <input
                                type="range"
                                name="scenarioSeek"
                                aria-label={sim.seek}
                                min="0"
                                max={scenario.duration}
                                value={scenario.position}
                                onChange={(e) => player.seek(Number(e.target.value))}
                              />
                              <span>
                                {Math.round(scenario.position)} / {scenario.duration} ms
                              </span>
                              {scenario.frames.map((frame) => (
                                <button
                                  key={frame.at}
                                  type="button"
                                  onClick={() => player.seek(frame.at)}
                                >
                                  {frame.at} ms
                                </button>
                              ))}
                            </>
                          )}
                        </div>
                      )}
                      {rows?.map((row, i) => (
                        <fieldset
                          key={i}
                          className="mt-2 flex min-w-0 flex-wrap items-center gap-2 border-t pt-1"
                        >
                          <legend className="break-all">{row.label}</legend>
                          <select
                            aria-label={row.label}
                            name={"simulationType-" + i}
                            value={row.kind}
                            onChange={(e) => updateRow(i, e.target.value as SimulationRow["kind"])}
                          >
                            {simulationKinds.map((kind) => (
                              <option
                                key={kind}
                                value={kind}
                                disabled={kind === "enum" && !row.choices.length}
                              >
                                {sim[kind]}
                              </option>
                            ))}
                          </select>
                          {row.kind === "number" && (
                            <input
                              type="range"
                              aria-label={row.label}
                              {...simulationRange(row)}
                              value={Number(row.value)}
                              onChange={(e) => updateRow(i, row.kind, e.target.value)}
                            />
                          )}
                          {(row.kind === "number" || row.kind === "string") && (
                            <input
                              className="w-24 rounded border px-1"
                              aria-label={row.label}
                              name={"simulationValue-" + i}
                              type={row.kind === "number" ? "number" : "text"}
                              step="any"
                              value={String(row.value ?? "")}
                              onChange={(e) => updateRow(i, row.kind, e.target.value)}
                            />
                          )}
                          {(row.kind === "boolean" || row.kind === "enum") && (
                            <select
                              aria-label={row.label}
                              value={simulationSelection(row)}
                              onChange={(e) => updateRow(i, row.kind, e.target.value)}
                            >
                              {row.kind === "boolean" ? (
                                <>
                                  <option>false</option>
                                  <option>true</option>
                                </>
                              ) : (
                                row.choices.map((item, j) => (
                                  <option key={j} value={j}>
                                    {item.desc}
                                  </option>
                                ))
                              )}
                            </select>
                          )}

                          <button
                            type="button"
                            name={"simulationSample-" + i}
                            onClick={() => updateRow(i, "sample")}
                          >
                            {sim.sample}
                          </button>
                          {row.unavailable && <span role="status">{sim.unavailable}</span>}
                        </fieldset>
                      ))}
                    </section>
                  )}
                  {shellMode !== EditorMode.EDIT && !motionViewer && !rows && (
                    <details className="ek-viewer" onKeyDown={(e) => e.stopPropagation()}>
                      <summary>
                        {labels.title} · {live ? labels.live : labels.none}
                      </summary>
                      <div>
                        <select
                          name="viewerQuality"
                          aria-label={labels.quality}
                          value={viewer.quality ?? "auto"}
                          onChange={(e) =>
                            setViewer({ ...viewer, quality: e.target.value as MotionQuality })
                          }
                        >
                          {MOTION_QUALITIES.map((key) => (
                            <option key={key} value={key}>
                              {labels[key]}
                            </option>
                          ))}
                        </select>
                        <span data-motion-metrics className="text-xs">
                          {formatMotionMetrics(labels, metrics)}
                        </span>
                        {shellMode === EditorMode.PREVIEW && (
                          <select
                            name="viewerSource"
                            aria-label={labels.source}
                            value={viewer.previewSource ?? "none"}
                            onChange={(e) =>
                              setViewer({
                                ...viewer,
                                previewSource: e.target.value === "live" ? "live" : "none",
                              })
                            }
                          >
                            <option value="none">{labels.none}</option>
                            <option value="live">{labels.live}</option>
                          </select>
                        )}
                        <select
                          name="viewerTarget"
                          aria-label={labels.target}
                          value={target}
                          onChange={(e) => setTarget(e.target.value)}
                        >
                          <option value="">{labels.all}</option>
                          {snapshot.document.nodes.map((node) => (
                            <option key={node.id} value={node.id}>
                              {node.name} ({node.id})
                            </option>
                          ))}
                        </select>
                        {hasSceneEntrance(snapshot.document) && (
                          <button
                            type="button"
                            name="skipEntrance"
                            onClick={() => stageRef.current?.motionEvents.skipEntrance()}
                          >
                            {locale === "en-US" ? "Skip entrance" : "跳过进场"}
                          </button>
                        )}
                        <button
                          type="button"
                          name="viewerPause"
                          aria-pressed={!!preference.paused}
                          onClick={() => updateViewer({ paused: !preference.paused })}
                        >
                          {preference.paused ? labels.resume : labels.pause}
                        </button>
                        <select
                          name="viewerMode"
                          aria-label={labels.mode}
                          value={preference.mode ?? "full"}
                          onChange={(e) =>
                            updateViewer({ mode: e.target.value as MotionPreference["mode"] })
                          }
                        >
                          {(["full", "reduced", "static"] as const).map((key) => (
                            <option key={key} value={key}>
                              {labels[key]}
                            </option>
                          ))}
                        </select>
                        <select
                          name="viewerRate"
                          aria-label={labels.rate}
                          value={preference.rate ?? viewer.rate ?? 1}
                          onChange={(e) =>
                            updateViewer({
                              rate: Number(e.target.value) as MotionPreference["rate"],
                            })
                          }
                        >
                          {MOTION_PREVIEW_RATES.map((n) => (
                            <option key={n} value={n}>
                              {n}×
                            </option>
                          ))}
                        </select>
                        <span className="ek-viewer-system">{labels.system}</span>
                      </div>
                    </details>
                  )}
                  {copyNoticeDevices.length > 0 && editable ? (
                    <div className="ek-editor-react__copy-notice" role="status">
                      <span>
                        {formatMessage(messages.dataBinding.copyNotice, {
                          devices: copyNoticeDevices.join(", "),
                        })}
                      </span>
                      <button
                        type="button"
                        className="ek-editor-react__copy-notice-close"
                        aria-label={messages.dataBinding.dismissNotice}
                        onClick={() => setCopyNoticeDevices([])}
                      >
                        ×
                      </button>
                    </div>
                  ) : null}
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
                    <ShellTool
                      label={messages.toolbar.resetView}
                      icon="reset"
                      onClick={resetView}
                    />
                    <ShellTool
                      label={messages.toolbar.fitToWorld}
                      icon="fit"
                      onClick={fitToWorld}
                    />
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
                <CanvasSettingsNavigationContext.Provider value={canvasSettingsNavValue}>
                  <MotionNavigation.Provider value={motionNavigationValue}>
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
                                    selectedBinding={selectedBinding}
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
                                    motion={agentMotionSource}
                                    canWrite={() =>
                                      editableRef.current && Boolean(shellRoot.current?.isConnected)
                                    }
                                    messages={messages.agentWorkspace}
                                    mobileOpen={mobileAgentOpen}
                                    onMobileClose={closeMobileAgent}
                                    onRestoreFocus={() =>
                                      restoreShellFocus(
                                        mobileAgentTrigger.current,
                                        shellRoot.current,
                                      )
                                    }
                                    theme={resolvedTheme}
                                    cssVars={cssVars}
                                  />
                                </TabsContent>
                              </Tabs>
                            ) : (
                              <RightSidebar
                                selectedBinding={selectedBinding}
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
                  </MotionNavigation.Provider>
                </CanvasSettingsNavigationContext.Provider>
              </div>

              <UnderlayPageDialog
                pending={underlayImportSnapshot.pendingPageSelection}
                messages={messages.canvasSettings}
                onConfirm={(page) => underlayImportSessionRef.current?.confirmPage(page)}
                onCancel={() => underlayImportSessionRef.current?.cancelPageSelection()}
              />
            </div>
          </TooltipProvider>
        </ShellPortalProvider>
      </div>
    </DataSourcesContext.Provider>
  );
}

export function ReactEditorShell(props: ReactEditorShellProps) {
  const onDocumentChangeRef = useRef(props.onDocumentChange);
  onDocumentChangeRef.current = props.onDocumentChange;

  const messages = useMemo(
    () => resolveReactEditorMessages(props.messages, props.locale),
    [props.messages, props.locale],
  );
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

  const dataService = useDataSourcesService({
    controller,
    executor: props.dataRequestExecutor,
    credentials: props.dataCredentials,
    authRevision: props.dataAuthRevision,
    maxResponseBytes: props.dataMaxResponseBytes,
  });

  useLayoutEffect(() => {
    if (props.mode !== undefined) controller.setMode(props.mode);
  }, [controller, props.mode]);

  const importedMaterials = useMemo(() => createMaterialImports(), [controller]);
  const onMaterialImport = useCallback(
    (item: MaterialItem) => {
      importedMaterials.remember(item);
      props.onMaterialImport?.(item);
    },
    [props.onMaterialImport, importedMaterials],
  );
  useEffect(() => {
    controller.setMaterials(importedMaterials.merge(resolvedMaterials));
  }, [controller, resolvedMaterials, importedMaterials]);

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
        onProject={importedMaterials.setProject}
        canPublishMaterial={props.canPublishMaterial}
        onMaterialImport={onMaterialImport}
        theme={props.theme}
        mode={props.mode}
        readOnly={props.readOnly}
        motionPaused={props.motionPaused}
        hostAlarms={props.hostAlarms}
        allowSimulation={props.allowSimulation}
        motionViewer={props.motionViewer}
        locale={props.locale}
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
        baseBindingValues={baseBindingValues}
        scopedBindingValues={props.scopedBindingValues}
        canReadMotionValue={props.canReadMotionValue}
        onReadingDiagnostics={props.onReadingDiagnostics}
        onBindingAmbiguities={props.onBindingAmbiguities}
        dataService={dataService}
        agentConfig={agentConfig}
        toolbarActions={props.toolbarActions}
        renderPropertiesExtension={props.renderPropertiesExtension}
        panels={props.panels}
        onPanelsChange={props.onPanelsChange}
        underlayRenderer={props.underlayRenderer}
        uploadUnderlay={props.uploadUnderlay}
        resolveUnderlaySrc={props.resolveUnderlaySrc}
        shellRef={props.shellRef}
      />
    </EditorControllerProvider>
  );
}
