<script setup lang="ts">
import {
  type ExportPngOptions,
  createMaterialImports,
  countMotionManagerTriggerIssues,
  motionRuleKeyToTargetRuleId,
  projectSelectionMotionNotice,
  selectionMotionNotice,
  observeMotion,
  type InspectorView,
  type MotionManagerDataAdapter,
  type MotionSources,
} from "@ek-aiot/2d-editor-core";
import {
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
  computed,
  provide,
  nextTick,
  onMounted,
  onBeforeUnmount,
  reactive,
  ref,
  shallowRef,
  toRaw,
  watch,
  type ComponentPublicInstance,
} from "vue";
import {
  Bot,
  PanelRight,
  Shapes,
  Database,
  ChevronLeft,
  Plus,
  Minus,
  RotateCcw,
  Maximize,
  Route,
  SlidersHorizontal,
} from "@lucide/vue";
import {
  projectAgentHighlightCandidates,
  type AgentHighlightCandidate,
} from "@ek-aiot/2d-editor-agent";

import { resolveEditorMessages } from "../i18n/messages";
import { createBuiltinMaterials } from "../materials";
import { resolveEditorMaterials } from "../materials/resolve";
import CanvasHost from "../canvas/CanvasHost.vue";
import type { StageHandle } from "../canvas/createStage";
import { createEditorStore } from "../stores/editor.store";
import {
  disposeEditorOwner,
  provideEditorOwner,
  provideEditorStore,
} from "../stores/editorStoreContext";
import { getEditorStoreRuntime, type EditorOwner } from "../stores/editorStoreRuntime";
import {
  EditorLayout,
  EditorMode,
  type EditorLayout as EditorLayoutValue,
  type EditorMode as EditorModeValue,
} from "../types/interaction";
import type {
  ReadingDiagnostic,
  AmbiguousBindingKey,
  BindingValues,
  ScopedBindingValue,
} from "../types/runtime";
import {
  EditorLocale,
  EditorThemeMode,
  MaterialMergeStrategy,
  type DeepPartial,
  type EditorLocale as EditorLocaleValue,
  type EditorMessages,
  type EditorThemeMode as EditorThemeModeValue,
  type MaterialMergeStrategy as MaterialMergeStrategyValue,
} from "../types/ui";
import type { MaterialItem } from "../types/schema";

import {
  createEditorAgentRuntime,
  createEditorToolExecutor,
  resolveEditorAgentConfig,
  type AgentDiagnostic,
  type EditorAgentConfigInput,
  type EditorAgentRuntime,
  type ResolvedEditorAgentConfig,
} from "./agent";
import AgentWorkspace from "./components/agent/AgentWorkspace.vue";
import ShellTool from "./components/ShellTool.vue";
import { Sheet, SheetPortal, SheetOverlay, SheetContent, SheetTitle } from "../components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { Badge } from "../components/ui/badge";
import { provideShellPortalContainer } from "../components/ui/portal";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import EditorToolbar from "./components/EditorToolbar.vue";
import CanvasPurposeBadge from "./components/CanvasPurposeBadge.vue";
import CanvasMotionContextMenu from "./components/CanvasMotionContextMenu.vue";
import MotionManagerDialog from "./components/motion/manager/MotionManagerDialog.vue";
import ProcessTraceBar from "./components/motion/ProcessTraceBar.vue";
import DataSourcesPanel from "./components/dataSources/DataSourcesPanel.vue";
import { formatMessage } from "./components/dataSources/dataSourceMessages";
import MaterialPanel from "./components/MaterialPanel.vue";
import RightSidebar from "./components/RightSidebar.vue";
import { hasSceneEntrance, type MotionEventRule } from "@ek-aiot/2d-editor-core";
import { motionAvailable } from "@ek-aiot/2d-editor-core";
import { motionNavigationKey } from "./rotationEditor";
import { useMotionIsolatedPreview } from "./composables/useMotionIsolatedPreview";
import { canvasSettingsNavigationKey } from "./canvasSettingsNavigation";
import UnderlayPageDialog from "./components/panels/UnderlayPageDialog.vue";
import { useDataSourcesService } from "./composables/useDataSourcesService";
import { useGlobalHotkeys } from "./composables/useGlobalHotkeys";
import { useResolvedEditorTheme } from "./composables/useResolvedEditorTheme";
import { provideEditorUiRuntime } from "./editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "./resolveEditorUiTheme";
import type {
  SelectedBindingTarget,
  ConnectionPortCatalog,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  DataCredentialDescriptor,
  DataRequestExecutor,
  ResolveUnderlaySrc,
  UnderlayRenderer,
  UploadUnderlay,
} from "@ek-aiot/2d-editor-core";
import {
  projectEditBindingOverlays,
  createShellHotkeyScope,
  createUnderlayImportSession,
  restoreShellFocus,
  createDefaultConnectionPortCatalog,
  resolveConnectionPortCatalog,
} from "@ek-aiot/2d-editor-core";

import type { EditorShellContext, EditorToolbarAction, EditorShellPanels } from "./hostExtensions";
import { Button } from "../components/ui/button";

const props = withDefaults(
  defineProps<{
    toolbarActions?: readonly EditorToolbarAction[];
    panels?: EditorShellPanels;
    mode?: EditorModeValue;
    readOnly?: boolean;
    motionPaused?: boolean;
    hostAlarms?: HostAlarms;
    allowSimulation?: boolean;
    motionViewer?: MotionViewer;
    canReadMotionValue?: MotionSources["canRead"];
    layout?: EditorLayoutValue | null;
    hotkeys?: boolean;
    bindingValues?: BindingValues;
    scopedBindingValues?: readonly ScopedBindingValue[];
    dataRequestExecutor?: DataRequestExecutor | null;
    dataCredentials?: readonly DataCredentialDescriptor[];
    dataAuthRevision?: number | string;
    dataMaxResponseBytes?: number;
    storeId?: string | null;
    theme?: EditorThemeModeValue;
    accentColor?: string;
    locale?: EditorLocaleValue;
    messages?: DeepPartial<EditorMessages>;
    canPublishMaterial?: (family: string) => boolean;
    materials?: MaterialItem[];
    connectionPortCatalog?: ConnectionPortCatalog | null;
    materialMergeStrategy?: MaterialMergeStrategyValue;
    agent?: EditorAgentConfigInput | null;
    underlayRenderer?: UnderlayRenderer | null;
    uploadUnderlay?: UploadUnderlay | null;
    resolveUnderlaySrc?: ResolveUnderlaySrc | null;
  }>(),
  {
    toolbarActions: () => [],
    panels: undefined,
    allowSimulation: true,
    mode: EditorMode.EDIT,
    readOnly: false,
    hostAlarms: undefined,
    motionViewer: undefined,
    canReadMotionValue: undefined,
    layout: null,
    hotkeys: true,
    bindingValues: () => ({}),
    scopedBindingValues: undefined,
    dataRequestExecutor: null,
    dataCredentials: () => [],
    dataAuthRevision: 0,
    dataMaxResponseBytes: undefined,
    storeId: null,
    theme: EditorThemeMode.SYSTEM,
    accentColor: undefined,
    locale: EditorLocale.ZH_CN,
    messages: () => ({}),
    canPublishMaterial: undefined,
    materials: () => [],
    connectionPortCatalog: null,
    materialMergeStrategy: MaterialMergeStrategy.APPEND,
    agent: null,
    underlayRenderer: null,
    uploadUnderlay: null,
    resolveUnderlaySrc: null,
  },
);
defineSlots<{ propertiesExtension?: (context: EditorShellContext) => unknown }>();
const agentComposerState = reactive({ draft: "", sending: false });

const emit = defineEmits<{
  (e: "material-import", material: MaterialItem): void;
  (e: "stage-ready", handle: StageHandle): void;
  (e: "reading-diagnostics", readings: readonly ReadingDiagnostic[]): void;
  (e: "binding-ambiguities", issues: readonly AmbiguousBindingKey[]): void;
  (e: "agent-diagnostic", diagnostic: AgentDiagnostic): void;
  (e: "update:panels", panels: Required<EditorShellPanels>): void;
}>();

const stageHandle = ref<StageHandle | null>(null);
const previewController = useMotionIsolatedPreview({
  isEditable: () => editable.value,
  applyStagePreview: (preview, action) => {
    stageHandle.value?.setMotionPreview(preview, action);
  },
  onPreviewStart: () => {
    if (rows.value) applyRows(null);
    else player.close();
    timelineOpen.value = false;
  },
});
const { isolatedPreview, setIsolatedPreview, controlIsolatedPreview, setQuickRotationPreview } =
  previewController;
const leftPanelView = ref<"resources" | "data">("resources");
const dataModalOpen = ref(false);
watch(leftPanelView, (view) => {
  if (view !== "data") {
    dataModalOpen.value = false;
  }
});
const copiedBoundDeviceNotice = ref<string | null>(null);
let hotkeyScope: ReturnType<typeof createShellHotkeyScope> | undefined;
// Store identity is deliberately captured during setup. A live storeId switch would break the
// existing same-Pinia/same-ID ownership contract.
const initialStoreId = props.storeId;
const store = createEditorStore(initialStoreId)();
const owner: EditorOwner = {};
const activeRightWorkspace = ref<"properties" | "agent">("properties");
const mobileAgentOpen = ref(false);
const mobileAgentTrigger = ref<HTMLButtonElement>();
const mobileAgentWorkspace = ref<{ focusCloseButton(): void }>();
const resolvedAgentConfig = shallowRef<ResolvedEditorAgentConfig>(
  resolveEditorAgentConfig(props.agent),
);
const agentRuntime = shallowRef<EditorAgentRuntime | null>(null);
const pendingAgentHighlights = shallowRef<readonly AgentHighlightCandidate[] | null>(null);
const editBindingOverlays = computed(() => {
  if (props.mode === EditorMode.DISPLAY) return null;
  void dataSourcesRuntime.state.value;
  void store.documentRevision;
  return projectEditBindingOverlays(store.document, dataSourcesRuntime.service);
});
const selectedBinding = shallowRef<SelectedBindingTarget>(null);
const connectionPortEditTarget = shallowRef<ConnectionPortEditTarget | null>(null);
const unsubscribePortEditDocumentChanges = store.subscribeDocumentChanges((event) => {
  previewController.handleDocumentChange(event);
  if (event.kind === "lifecycle" || event.commandType === "document.replace") {
    selectedBinding.value = null;
    connectionPortEditTarget.value = null;
    copiedBoundDeviceNotice.value = null;
    underlayImportSession.cancelInFlight();
    underlayImportSession.clearFeedback();
  } else if (event.operation === "undo" || event.operation === "redo") {
    underlayImportSession.clearFeedback();
  }
});
const unsubscribeCopiedBoundDevices =
  getEditorStoreRuntime(store)?.subscribeCopiedBoundDevices((deviceIds) => {
    copiedBoundDeviceNotice.value = formatMessage(resolvedMessages.value.dataSources.copyNotice, {
      devices: deviceIds.join(", "),
    });
  }) ?? (() => undefined);

function applyAgentHighlights(candidates: readonly AgentHighlightCandidate[]): void {
  const projected = projectAgentHighlightCandidates(candidates);
  pendingAgentHighlights.value = candidates.map((candidate) => ({ ...candidate }));
  stageHandle.value?.setAgentHighlights(projected.nodes);
  stageHandle.value?.setConnectionPortClarification(
    projected.ports.length > 0 ? projected.ports : null,
  );
}

const agentHighlightPort = {
  show(request: { candidates: readonly AgentHighlightCandidate[] }): void {
    applyAgentHighlights(request.candidates);
  },
  clear(): void {
    pendingAgentHighlights.value = null;
    stageHandle.value?.clearAgentHighlights();
    stageHandle.value?.setConnectionPortClarification(null);
  },
};

provideEditorStore(store);
provideEditorOwner(owner);

const resolvedLayout = computed<EditorLayoutValue>(() => {
  if (props.layout) return props.layout;
  return props.mode === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL;
});
const editable = computed(() => props.mode === EditorMode.EDIT && !props.readOnly);
const agentWorkspaceEnabled = computed(
  () =>
    resolvedAgentConfig.value.enabled &&
    props.mode === EditorMode.EDIT &&
    resolvedLayout.value === EditorLayout.FULL,
);
const themeMode = ref(props.theme);
watch(
  () => props.theme,
  (theme) => {
    themeMode.value = theme;
  },
);
const resolvedTheme = useResolvedEditorTheme(() => themeMode.value);
const shellRoot = ref<HTMLElement>();
provideShellPortalContainer(shellRoot);
const localResourcesOpen = ref(true);
const localPropertiesOpen = ref(true);
const resourcesOpen = computed(() => props.panels?.resources ?? localResourcesOpen.value);
const propertiesOpen = computed(() => props.panels?.properties ?? localPropertiesOpen.value);
function requestPanels(change: EditorShellPanels): void {
  if (change.resources !== undefined) localResourcesOpen.value = change.resources;
  if (change.properties !== undefined) localPropertiesOpen.value = change.properties;
  emit("update:panels", {
    resources: change.resources ?? resourcesOpen.value,
    properties: change.properties ?? propertiesOpen.value,
  });
}
watch(
  [resourcesOpen, propertiesOpen],
  ([resources, properties], previous) => {
    for (const [index, panel] of (["resources", "properties"] as const).entries()) {
      const open = panel === "resources" ? resources : properties;
      const element = shellRoot.value?.querySelector(`[data-shell-panel="${panel}"]`);
      if (!open && previous[index] && element?.contains(document.activeElement)) {
        restoreShellFocus(
          shellRoot.value?.querySelector<HTMLElement>(`[data-shell-toggle="${panel}"]`) ?? null,
          shellRoot.value ?? null,
        );
      }
    }
  },
  { flush: "post" },
);
let shellResizeObserver: ResizeObserver | undefined;
let narrowShell = false;
onMounted(() => {
  const syncResponsivePanelState = () => {
    const width = shellRoot.value?.clientWidth ?? 0;
    if (width === 0) return;
    const narrow = width < 1024;
    if (narrow !== narrowShell) {
      localResourcesOpen.value = !narrow;
      localPropertiesOpen.value = !narrow;
      narrowShell = narrow;
      mobileAgentOpen.value = false;
    }
  };
  syncResponsivePanelState();
  if (typeof ResizeObserver === "undefined") return;
  shellResizeObserver = new ResizeObserver(syncResponsivePanelState);
  if (shellRoot.value) shellResizeObserver.observe(shellRoot.value);
});
function closePanel(panel: "resources" | "properties"): void {
  requestPanels({ [panel]: false });
  const targetToggle = panel === "resources" && leftPanelView.value === "data" ? "data" : panel;
  void nextTick(() => {
    const button =
      shellRoot.value?.querySelector<HTMLButtonElement>(`[data-shell-toggle="${targetToggle}"]`) ??
      shellRoot.value?.querySelector<HTMLButtonElement>(`[data-shell-toggle="${panel}"]`);
    button?.focus();
  });
}
function toggleResources(): void {
  if (resourcesOpen.value && leftPanelView.value === "data") {
    leftPanelView.value = "resources";
    return;
  }
  leftPanelView.value = "resources";
  requestPanels({
    resources: !resourcesOpen.value,
    ...(narrowShell && !resourcesOpen.value ? { properties: false } : {}),
  });
}
function toggleDataSources(): void {
  if (!editable.value) return;
  if (resourcesOpen.value && leftPanelView.value === "data") {
    requestPanels({ resources: false });
    return;
  }
  leftPanelView.value = "data";
  requestPanels({
    resources: true,
    ...(narrowShell ? { properties: false } : {}),
  });
}
function openDataSourcesPanel(): void {
  if (!editable.value) return;
  leftPanelView.value = "data";
  requestPanels({
    resources: true,
    ...(narrowShell ? { properties: false } : {}),
  });
}
function toggleProperties(): void {
  requestPanels({
    properties: !propertiesOpen.value,
    ...(narrowShell && !propertiesOpen.value ? { resources: false } : {}),
  });
}
const resolvedMessages = computed(() => resolveEditorMessages(props.locale, props.messages));
const resolvedConnectionPortCatalog = computed(() =>
  props.connectionPortCatalog
    ? resolveConnectionPortCatalog(props.connectionPortCatalog)
    : createDefaultConnectionPortCatalog({
        processPipingLabel: resolvedMessages.value.nodeBusiness.categoryProcessPiping,
        waterLabel: resolvedMessages.value.nodeBusiness.mediumWater,
      }),
);
const resolvedThemeTokens = computed(() =>
  resolveEditorUiThemeTokens(resolvedTheme.value, props.accentColor),
);
const resolvedCssVars = computed(() => toEditorCssVars(resolvedThemeTokens.value));
const builtinMaterials = computed(() => createBuiltinMaterials(resolvedMessages.value.materials));
const canonicalDocument = computed(() => {
  void store.documentRevision;
  return store.exportDocument();
});
const edit: EditorShellContext["edit"] = (operation) => {
  if (!editable.value || !shellRoot.value?.isConnected) return undefined;
  return operation(store);
};
let shellMounted = true;
let underlayDialogTrigger: HTMLElement | null = null;
const underlayImportSession = createUnderlayImportSession({
  getRenderer: () => (props.underlayRenderer ? toRaw(props.underlayRenderer) : null),
  getUploadUnderlay: () => props.uploadUnderlay,
  isEditable: () => editable.value && Boolean(shellRoot.value?.isConnected),
  applyUnderlay: (input) => edit((editorStore) => editorStore.setCanvasUnderlay(input)),
  onApplied: () => {
    void nextTick(() => {
      if (shellMounted) stageHandle.value?.fitToWorld();
    });
  },
});
const underlayImportSnapshot = shallowRef(underlayImportSession.getSnapshot());
const unsubscribeUnderlayImport = underlayImportSession.subscribe(() => {
  underlayImportSnapshot.value = underlayImportSession.getSnapshot();
});
const underlayPageDialogOpen = computed(
  () => underlayImportSnapshot.value.pendingPageSelection !== null,
);
watch(
  underlayPageDialogOpen,
  (open, previousOpen) => {
    if (!open && previousOpen) {
      const trigger = underlayDialogTrigger;
      underlayDialogTrigger = null;
      restoreShellFocus(trigger, shellRoot.value ?? null);
    }
  },
  { flush: "post" },
);
watch(
  () => props.underlayRenderer,
  (renderer) => {
    if (!renderer) {
      underlayImportSession.cancelInFlight();
      underlayImportSession.clearFeedback();
    }
  },
);
const underlayUiRuntime = {
  get enabled() {
    return Boolean(props.underlayRenderer);
  },
  get snapshot() {
    return underlayImportSnapshot.value;
  },
  importFile: (file: File) => {
    underlayDialogTrigger =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return underlayImportSession.startImport(file);
  },
  removeUnderlay: () => {
    underlayImportSession.cancelInFlight();
    underlayImportSession.clearFeedback();
    edit((editorStore) => editorStore.removeCanvasUnderlay());
  },
};
const metrics = shallowRef<MotionMetrics>();
watch(
  [stageHandle, () => props.mode],
  ([handle, mode], _, cleanup) => {
    if (!handle || mode === EditorMode.EDIT) return;
    const stop = handle.observeMotionMetrics?.((value) => {
      metrics.value = value;
    });
    if (stop) cleanup(stop);
  },
  { immediate: true },
);
const viewer = shallowRef<MotionViewer>({});
const effectiveViewer = computed(() => props.motionViewer ?? viewer.value);
const rows = shallowRef<SimulationRow[] | null>(null);
const scenario = shallowRef<ScenarioState>(emptyScenario);
const player = createScenarioPlayer(
  () => stageHandle.value,
  (s) => {
    scenario.value = s;
  },
  (inputs) => {
    if (rows.value) rows.value = restoreScenarioRows(rows.value, inputs);
  },
);
onBeforeUnmount(player.stopClock);
const scenarios = computed(() => store.canvas.motion?.scenarios ?? []);
function saveScenario() {
  edit((actions) =>
    actions.saveScenario({ name: scenario.value.name.trim(), frames: scenario.value.frames }),
  );
}
const sim = computed(() => simulationLabels[props.locale]);

const timelineOpen = ref(false);
const timelineHost = ref<HTMLElement>();
const timelineButton = ref<HTMLButtonElement>();
function closeTimeline() {
  timelineOpen.value = false;
  timelineButton.value?.focus();
}
watch(
  [timelineHost, editable, sim],
  ([host, write], _, cleanup) => {
    if (!host) return;
    const timeline = attachTimeline(
      host,
      props.locale,
      () => stageHandle.value,
      write ? (id, step) => edit((a) => a.setSequenceStep(id, step)) : undefined,
      write ? (command) => edit((a) => a.executeMotionCommand(command)) : undefined,
    );
    const stop = watch(
      () => store.documentRevision,
      () => timeline.render(store.document),
      { immediate: true, flush: "post" },
    );
    cleanup(() => {
      stop();
      timeline.destroy();
    });
  },
  { flush: "post" },
);
watch(
  [() => props.mode, () => props.allowSimulation, () => effectiveViewer.value.previewSource],
  () => (timelineOpen.value = false),
);
const sequenceHost = ref<HTMLElement>();
const sequence = computed(() => sequenceStatus(store.document, sim.value));
watch([sequenceHost, sim], ([host, labels], _, cleanup) => {
  if (host)
    cleanup(
      attachSequenceEditor(
        host,
        store.document,
        labels,
        () => rows.value ?? [],
        (id, step) => edit((actions) => actions.setSequenceStep(id, step)),
      ),
    );
});
const canSimulate = computed(
  () =>
    props.allowSimulation &&
    props.mode !== EditorMode.DISPLAY &&
    hasSimulationContent(store.document),
);
function applyRows(next: SimulationRow[] | null) {
  if (next) {
    setIsolatedPreview(null);
    player.stopClock();
  } else player.close();
  rows.value = next;
  if (next) stageHandle.value?.setMotionSimulation(simulationFrame(store.document, next));
}
watch(timelineOpen, (isOpen) => {
  if (isOpen) setIsolatedPreview(null);
});
function readSimulationRows() {
  return simulationRows(
    {
      snapshot: store.document,
      hostBindingValues: props.bindingValues,
      hostScopedBindingValues: props.scopedBindingValues,
    },
    dataSourcesRuntime.service,
  );
}
function toggleSimulation() {
  applyRows(rows.value ? null : readSimulationRows());
}
function updateRow(i: number, kind: SimulationRow["kind"] | "sample", value?: string) {
  if (rows.value) applyRows(updateSimulationRow(rows.value, i, kind, value, readSimulationRows));
}
watch(
  [
    () => props.mode,
    () => props.allowSimulation,
    () => store.documentRevision,
    () => effectiveViewer.value.previewSource,
  ],
  () => {
    if (rows.value) applyRows(null);
  },
);
const viewerTarget = ref("");
const viewerLabels = computed(() => VIEWER_LABELS[props.locale]);
const preference = computed(() => viewerPreference(viewer.value, viewerTarget.value));

function updateViewer(patch: MotionPreference) {
  viewer.value = changeViewer(viewer.value, viewerTarget.value, patch);
}
watch(
  () => props.mode,
  () => {
    viewer.value = {};
    viewerTarget.value = "";
  },
);
const dataSourcesRuntime = useDataSourcesService({
  store,
  mode: () => props.mode,
  previewSource: () => effectiveViewer.value.previewSource,
  hostBindingValues: () => props.bindingValues,
  hostScopedBindingValues: () => props.scopedBindingValues,
  executor: () => props.dataRequestExecutor,
  credentials: () => props.dataCredentials,
  authRevision: () => props.dataAuthRevision,
  maxResponseBytes: () => props.dataMaxResponseBytes,
});
watch(
  dataSourcesRuntime.ambiguousBindingKeys,
  (issues, previous) => {
    if (JSON.stringify(issues) !== JSON.stringify(previous ?? []))
      emit("binding-ambiguities", issues);
  },
  { immediate: true },
);
watch(
  dataSourcesRuntime.readingDiagnostics,
  (readings, previous) => {
    if (JSON.stringify(readings) !== JSON.stringify(previous ?? []))
      emit("reading-diagnostics", readings);
  },
  { immediate: true },
);
const connectionCount = computed(() => Object.keys(store.dataSources.connections).length);
const showLeftPanel = computed(
  () =>
    resolvedLayout.value === EditorLayout.FULL ||
    (editable.value && leftPanelView.value === "data" && resourcesOpen.value),
);

const extensionContext = computed<EditorShellContext>(() => ({
  edit,
  document: canonicalDocument.value,
  selectedNodeIds: [...store.selectedNodeIds],
  selectedNodes: store.selectedNodeIds.flatMap((id) =>
    canonicalDocument.value.nodes.filter((node) => node.id === id),
  ),
  mode: props.mode,
  editable: editable.value,
  locale: props.locale,
  messages: resolvedMessages.value,
  theme: resolvedTheme.value,
  dataService: dataSourcesRuntime.shellDataService,
}));
const visibleToolbarActions = computed(() =>
  (props.toolbarActions ?? []).filter((action) =>
    (action.modes ?? [EditorMode.EDIT]).includes(props.mode),
  ),
);
function actionDisabled(action: EditorToolbarAction): boolean {
  return typeof action.disabled === "function"
    ? action.disabled(extensionContext.value)
    : Boolean(action.disabled);
}
function invokeAction(action: EditorToolbarAction): void {
  if (!visibleToolbarActions.value.includes(action) || actionDisabled(action)) return;
  action.onInvoke(extensionContext.value);
}
const importedMaterials = createMaterialImports();
function onMaterialImport(item: MaterialItem) {
  if (!editable.value) return;
  importedMaterials.remember(item);
  emit("material-import", item);
}
const resolvedMaterials = computed(() =>
  resolveEditorMaterials({
    builtinMaterials: builtinMaterials.value,
    runtimeMaterials: props.materials,
    strategy: props.materialMergeStrategy,
  }),
);

function emitAgentDiagnostic(
  diagnostic: AgentDiagnostic,
  receiver = props.agent?.onDiagnostic,
): void {
  emit("agent-diagnostic", diagnostic);
  receiver?.(diagnostic);
}

watch(
  () => props.agent,
  (agent) => {
    const resolved = resolveEditorAgentConfig(agent);
    resolvedAgentConfig.value = resolved;
    for (const diagnostic of resolved.diagnostics) {
      emitAgentDiagnostic(diagnostic, agent?.onDiagnostic);
    }
  },
  { immediate: true },
);

watch(
  () =>
    agentWorkspaceEnabled.value && resolvedAgentConfig.value.enabled
      ? resolvedAgentConfig.value.config
      : null,
  (config, _previousConfig, onCleanup) => {
    agentComposerState.draft = "";
    agentComposerState.sending = false;
    if (!config) {
      agentRuntime.value = null;
      activeRightWorkspace.value = "properties";
      mobileAgentOpen.value = false;
      return;
    }
    const runtime = createEditorAgentRuntime({
      config: {
        ...config,
        onDiagnostic: (diagnostic) => emitAgentDiagnostic(diagnostic, config.onDiagnostic),
      },
      editorTools: createEditorToolExecutor({
        store,
        highlight: agentHighlightPort,
        canWrite: () => editable.value && Boolean(shellRoot.value?.isConnected),
        motion: {
          inspectMotion: (id) => stageHandle.value?.inspectMotion?.(id),
          getMotionMetrics: () => stageHandle.value?.getMotionMetrics?.(),
          getReadings: () => dataSourcesRuntime.readingDiagnostics.value,
          getCanRead: () => props.canReadMotionValue,
          lookupDevice: (connectionId, deviceId) =>
            dataSourcesRuntime.service.getDeviceRealtime(connectionId, deviceId).device ??
            dataSourcesRuntime.service.getEditRealtimeSample(connectionId)?.recordsByDeviceId[
              deviceId
            ] ??
            null,
          getDeviceName: (connectionId, deviceId) =>
            dataSourcesRuntime.service.getDeviceName(connectionId, deviceId),
        },
      }),
    });
    agentRuntime.value = runtime;
    const unsubscribeDocumentChanges = store.subscribeDocumentChanges((event) => {
      void runtime.notifyDocumentRevisionChanged(event.revision);
    });
    void runtime.start();
    onCleanup(() => {
      unsubscribeDocumentChanges();
      runtime.dispose();
      if (agentRuntime.value === runtime) agentRuntime.value = null;
    });
  },
  { immediate: true },
);
provideEditorUiRuntime({
  get themeMode() {
    return themeMode.value;
  },
  get resolvedTheme() {
    return resolvedTheme.value;
  },
  get locale() {
    return props.locale;
  },
  get messages() {
    return resolvedMessages.value;
  },
  get themeTokens() {
    return resolvedThemeTokens.value;
  },
  get cssVars() {
    return resolvedCssVars.value;
  },
  get connectionPortCatalog() {
    return resolvedConnectionPortCatalog.value;
  },
  get connectionPortEditTarget() {
    return connectionPortEditTarget.value;
  },
  setConnectionPortEditTarget(target) {
    connectionPortEditTarget.value = target ? { ...target } : null;
    stageHandle.value?.setConnectionPortEditTarget(connectionPortEditTarget.value);
  },
  get underlay() {
    return underlayUiRuntime;
  },
  get dataSources() {
    return {
      service: dataSourcesRuntime.service,
      selectMeasurement,
      state: dataSourcesRuntime.state.value,
      revision: dataSourcesRuntime.revision.value,
      credentials: dataSourcesRuntime.credentials.value,
      openDataSourcesPanel,
    };
  },
});

watch(
  resolvedMaterials,
  (nextMaterials) => {
    store.setMaterials(importedMaterials.merge(nextMaterials));
  },
  { immediate: true },
);

function onCanvasReady(handle: StageHandle): void {
  stageHandle.value = handle;
  emit("stage-ready", handle);
  handle.setConnectionPortEditTarget(connectionPortEditTarget.value);
  if (pendingAgentHighlights.value) applyAgentHighlights(pendingAgentHighlights.value);
}

function onConnectionPortEditIntent(intent: ConnectionPortEditIntent): void {
  if (intent.kind === "select") {
    connectionPortEditTarget.value = { nodeId: intent.nodeId, selectedPortId: intent.portId };
  } else if (intent.kind === "place") {
    connectionPortEditTarget.value = {
      nodeId: intent.nodeId,
      placement: { position: { ...intent.position }, outward: { ...intent.outward } },
    };
  } else if (intent.kind === "cancel-placement") {
    connectionPortEditTarget.value = { nodeId: intent.nodeId };
  } else if (intent.kind !== "update-geometry") {
    connectionPortEditTarget.value = null;
  }
}

function selectMeasurement(target: SelectedBindingTarget): void {
  if (target && store.activeTool !== "select") store.setActiveTool("select");
  selectedBinding.value = target;
  if (target && activeRightWorkspace.value !== "properties") showPropertiesWorkspace();
}

const motionRequest = ref<import("@ek-aiot/2d-editor-core").MotionRequest>();
const targetMotionRuleId = ref<string | undefined>(undefined);
const targetMotionFocusField = ref<string | undefined>(undefined);
const diagnosticsRevision = ref(0);
const canvasSettingsRequest = ref(0);
const canOpenMotion = computed(
  () =>
    editable.value &&
    resolvedLayout.value === EditorLayout.FULL &&
    props.panels?.properties !== false,
);
const canOpenCanvasSettings = computed(
  () => resolvedLayout.value === EditorLayout.FULL && props.panels?.properties !== false,
);
function openCanvasSettings(): void {
  if (!canOpenCanvasSettings.value) return;
  showPropertiesWorkspace();
  requestPanels({ properties: true, ...(narrowShell ? { resources: false } : {}) });
  canvasSettingsRequest.value += 1;
}
const canvasMainRef = ref<HTMLElement>();
const canvasContextMenu = ref<{ open: boolean; nodeId: string; x: number; y: number }>({
  open: false,
  nodeId: "",
  x: 0,
  y: 0,
});
const canvasContextNode = computed(() =>
  canvasContextMenu.value.nodeId
    ? (store.nodes.find((item) => item.id === canvasContextMenu.value.nodeId) ?? null)
    : null,
);
watch(canvasMainRef, (canvasEl, _, cleanup) => {
  if (!canvasEl) return;
  const onNodeContext = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;
    if (!canOpenMotion.value) return;
    const detail = event.detail as { nodeId?: string; x?: number; y?: number } | null;
    const nodeId = detail?.nodeId;
    if (!nodeId) return;
    const node = store.nodes.find((item) => item.id === nodeId);
    if (!node || !motionAvailable(node.type, store.materials)) return;
    const box = canvasEl.getBoundingClientRect();
    const x = Math.max(0, Math.min((detail.x ?? box.left) - box.left, Math.max(0, box.width)));
    const y = Math.max(0, Math.min((detail.y ?? box.top) - box.top, Math.max(0, box.height)));
    canvasContextMenu.value = { open: true, nodeId, x, y };
  };
  canvasEl.addEventListener("ek-node-context", onNodeContext);
  cleanup(() => {
    canvasEl.removeEventListener("ek-node-context", onNodeContext);
  });
});
watch([canOpenMotion, () => store.documentRevision], () => {
  if (!canvasContextMenu.value.open) return;
  const node = store.nodes.find((item) => item.id === canvasContextMenu.value.nodeId);
  if (!canOpenMotion.value || !node || !motionAvailable(node.type, store.materials)) {
    canvasContextMenu.value = { ...canvasContextMenu.value, open: false };
  }
});
watch(editable, (isEditable) => {
  if (!isEditable) previewController.clearAll();
});
watch(
  () => store.selectedNodeIds,
  (ids) => {
    previewController.handleSelectionChange(ids);
  },
);
function openMotion(nodeId: string, propertyId?: string, locate = false) {
  if (!canOpenMotion.value) return;
  store.setSelectedNodeIds([nodeId]);
  selectedBinding.value = null;
  showPropertiesWorkspace();
  requestPanels({ properties: true, ...(narrowShell ? { resources: false } : {}) });
  motionRequest.value = { nodeId, propertyId, locate };
}
const motionNotice = computed(() =>
  selectionMotionNotice(
    store.document,
    store.selectedNodeIds,
    resolvedMessages.value.toolbar.motionManager,
  ),
);
const selectionMotionSummary = computed(() =>
  projectSelectionMotionNotice(store.document, store.selectedNodeIds),
);
const motionIssueBadgeCount = computed(() => {
  void store.documentRevision;
  return countMotionManagerTriggerIssues(store.document, store.materials);
});
const motionToolbarTooltip = computed(() => {
  const parts: string[] = [];
  if (motionNotice.value) parts.push(motionNotice.value);
  if (motionIssueBadgeCount.value > 0) {
    parts.push(
      resolvedMessages.value.motionManagerWorkbench.toolbarIssueTooltip.replace(
        "{count}",
        String(motionIssueBadgeCount.value),
      ),
    );
  }
  return parts.length > 0
    ? parts.join(" · ")
    : resolvedMessages.value.motionManagerWorkbench.toolbarTooltipDefault;
});
const motionManagerOpen = ref(false);
const motionManagerTriggerEl = ref<HTMLElement | null>(null);
const canProcessTrace = computed(() => store.document.topologicalConnections.length > 0);
const processTraceOpen = ref(false);
const processTracePlaying = ref(false);
const processTraceSteps = ref<string[]>([]);
const processTraceTriggerRef = ref<ComponentPublicInstance | HTMLElement | null>(null);
const processTraceBarRef = ref<{ focus(): void; stop(): void } | null>(null);
function resolveProcessTraceTriggerEl(): HTMLElement | null {
  const target = processTraceTriggerRef.value;
  if (!target) return null;
  if (target instanceof HTMLElement) return target;
  return target.$el instanceof HTMLElement ? target.$el : null;
}
watch(editable, () => {
  motionManagerOpen.value = false;
});
watch(canProcessTrace, (available) => {
  if (!available) {
    if (processTraceOpen.value) {
      processTraceBarRef.value?.stop();
      processTraceOpen.value = false;
      processTracePlaying.value = false;
    }
    processTraceSteps.value = [];
  }
});
const motionManagerAdapter = computed<MotionManagerDataAdapter>(() => ({
  fetchDevices: (id, signal) =>
    dataSourcesRuntime.service.readDeviceEndpoint?.(id, "deviceList", signal),
  lookupDevice: (c, d) =>
    dataSourcesRuntime.service.getDeviceRealtime(c, d).device ??
    dataSourcesRuntime.service.getEditRealtimeSample(c)?.recordsByDeviceId[d] ??
    null,
  inspectMotion: (id) => stageHandle.value?.inspectMotion?.(id),
  getSimulationRows: () => rows.value ?? [],
  executeCommand: (command) => edit((actions) => actions.copyMotion(command))?.status,
  applyBatch: (keys, action) => edit((actions) => actions.manageMotion(keys, action))?.status,
}));
function openMotionManager(event: MouseEvent): void {
  if (event.currentTarget instanceof HTMLElement) {
    motionManagerTriggerEl.value = event.currentTarget;
  }
  motionManagerOpen.value = true;
}
function openProcessTrace(): void {
  if (!canProcessTrace.value) return;
  motionManagerOpen.value = false;
  processTraceOpen.value = true;
  void nextTick(() => {
    processTraceBarRef.value?.focus();
  });
}
function closeProcessTrace(restoreFocus = true): void {
  processTraceBarRef.value?.stop();
  processTraceOpen.value = false;
  processTracePlaying.value = false;
  if (restoreFocus) {
    void nextTick(() => {
      restoreShellFocus(resolveProcessTraceTriggerEl(), shellRoot.value ?? null);
    });
  }
}
function toggleProcessTrace(): void {
  if (processTraceOpen.value) {
    closeProcessTrace(true);
  } else {
    openProcessTrace();
  }
}
function locateFromMotionManager(nodeId: string, ruleKey?: string): void {
  motionManagerOpen.value = false;
  if (canOpenMotion.value) {
    targetMotionRuleId.value = ruleKey ? motionRuleKeyToTargetRuleId(ruleKey) : undefined;
    targetMotionFocusField.value = undefined;
    openMotion(nodeId, undefined, true);
  } else {
    store.setSelectedNodeIds([nodeId]);
  }
}
const inspectId = ref("");
const view = shallowRef<InspectorView>();
const english = computed(() => props.locale !== "zh-CN");
const diagnosticNodes = computed(() =>
  store.nodes.filter((n) => n.motion?.rotation || n.motion?.styles?.length),
);
function inspectRule(id: string) {
  inspectId.value = id;
}
provide(canvasSettingsNavigationKey, {
  request: canvasSettingsRequest,
  openCanvasSettings,
});
provide(motionNavigationKey, {
  publisher: {
    canPublish: (family) => editable.value && !!props.canPublishMaterial?.(family),
    save: (item) => {
      if (!editable.value || store.materials.some((m) => m.type === item.type)) return false;
      store.setMaterials([item, ...store.materials]);
      onMaterialImport(item);
      return true;
    },
  },
  open: openMotion,
  request: motionRequest,
  targetRuleId: targetMotionRuleId,
  targetFocusField: targetMotionFocusField,
  diagnosticsRevision,
  inspect: inspectRule,
  inspectMotion: (id) => stageHandle.value?.inspectMotion?.(id),
  isolatedPreview,
  setIsolatedPreview,
  controlIsolatedPreview,
  setQuickRotationPreview,
});
watch(
  [
    stageHandle,
    dataSourcesRuntime.readingDiagnostics,
    () => store.dataSources.bindings,
    () => props.canReadMotionValue,
    rows,
  ],
  ([stage, readings, bindings, canRead]) => {
    stage?.setMotionSources?.({ bindings, readings, canRead });
    diagnosticsRevision.value += 1;
  },
  { immediate: true },
);
watch(
  () => props.mode,
  () => inspectRule(""),
);
watch(
  [inspectId, stageHandle, english, diagnosticNodes, () => props.canReadMotionValue],
  ([id, stage, en, nodes], _, cleanup) => {
    view.value = undefined;
    if (!nodes.some((n) => n.id === id)) {
      inspectRule("");
      return;
    }
    if (stage) cleanup(observeMotion(stage, id, en, (v) => (view.value = v)));
  },
);
function locateInput(field: string) {
  if (!canOpenMotion.value) return;
  const id = inspectId.value;
  const rule = store.nodes.find((n) => n.id === id)?.motion?.rotation;
  if (!rule) return;
  inspectRule("");
  targetMotionRuleId.value = "rotation";
  targetMotionFocusField.value = field;
  openMotion(id, undefined, true);
}
function locateRule(index?: number) {
  const id = inspectId.value;
  const node = store.nodes.find((item) => item.id === id);
  const styleRule = index !== undefined ? node?.motion?.styles?.[index] : undefined;
  inspectRule("");
  targetMotionRuleId.value =
    index === undefined ? "rotation" : styleRule ? `styles:${styleRule.id}` : undefined;
  targetMotionFocusField.value = index === undefined ? undefined : `style-name-${index}`;
  openMotion(id, undefined, true);
}
watch([canOpenMotion, () => store.selectedNodeIds], () => {
  if (
    !canOpenMotion.value ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== motionRequest.value?.nodeId
  )
    motionRequest.value = undefined;
});
function showPropertiesWorkspace(): void {
  agentRuntime.value?.clearHighlights();
  activeRightWorkspace.value = "properties";
}

function showAgentWorkspace(): void {
  const candidates = agentRuntime.value?.state.value.pendingClarification?.candidates;
  if (candidates) applyAgentHighlights(candidates);
  activeRightWorkspace.value = "agent";
}

function openMobileAgent(): void {
  showAgentWorkspace();
  mobileAgentOpen.value = true;
  void nextTick(() => mobileAgentWorkspace.value?.focusCloseButton());
}

function closeMobileAgent(): void {
  agentRuntime.value?.clearHighlights();
  mobileAgentOpen.value = false;
  void nextTick(() => restoreShellFocus(mobileAgentTrigger.value ?? null, shellRoot.value ?? null));
}

async function getPngBlob(pixelRatio: number, request?: ExportPngOptions): Promise<Blob> {
  const handle = stageHandle.value;
  if (!handle) throw new Error(resolvedMessages.value.feedback.canvasNotReady);
  return await handle.exportPng(request ?? { pixelRatio });
}

function zoomBy(multiplier: number): void {
  stageHandle.value?.zoomBy(multiplier);
}

function resetView(): void {
  stageHandle.value?.resetView();
}

function fitToWorld(): void {
  stageHandle.value?.fitToWorld();
}

watch(
  () => [
    store.selectedNodeIds,
    store.documentRevision,
    editable.value,
    connectionPortEditTarget.value,
    store.activeTool,
  ],
  () => {
    const target = selectedBinding.value;
    if (!target) return;
    const ids = store.selectedNodeIds;
    if (
      !editable.value ||
      connectionPortEditTarget.value ||
      store.activeTool !== "select" ||
      ids.length !== 1 ||
      ids[0] !== target.nodeId ||
      !store.nodes
        .find((node) => node.id === target.nodeId)
        ?.businessData.dataBindings.some((point) => point.id === target.bindingId)
    )
      selectedBinding.value = null;
  },
);

useGlobalHotkeys({
  selectedBinding: () => selectedBinding.value,
  clearBinding: () => {
    selectedBinding.value = null;
  },
  store,
  enabled: () =>
    editable.value &&
    props.hotkeys &&
    !dataModalOpen.value &&
    !mobileAgentOpen.value &&
    !underlayPageDialogOpen.value &&
    !canvasContextMenu.value.open &&
    !motionManagerOpen.value &&
    !shellRoot.value?.querySelector("dialog[open]") &&
    (hotkeyScope?.enabled() ?? false),
});

onMounted(() => {
  if (shellRoot.value) hotkeyScope = createShellHotkeyScope(shellRoot.value);
});

watch([() => props.mode, () => props.layout], ([mode]) => {
  if (mode !== EditorMode.EDIT) {
    const hadDataFocus =
      dataModalOpen.value ||
      Boolean(shellRoot.value?.querySelector("dialog[open]")?.contains(document.activeElement)) ||
      (leftPanelView.value === "data" &&
        Boolean(
          shellRoot.value
            ?.querySelector('[data-panel-view="data"]')
            ?.contains(document.activeElement),
        ));
    dataModalOpen.value = false;
    leftPanelView.value = "resources";
    copiedBoundDeviceNotice.value = null;
    connectionPortEditTarget.value = null;
    underlayImportSession.cancelInFlight();
    if (hadDataFocus) {
      void nextTick(() => restoreShellFocus(null, shellRoot.value ?? null));
    }
  }
  mobileAgentOpen.value = false;
});

onBeforeUnmount(() => {
  shellMounted = false;
  setIsolatedPreview(null);
  unsubscribeCopiedBoundDevices();
  unsubscribeUnderlayImport();
  underlayImportSession.dispose();
  hotkeyScope?.dispose();
  shellResizeObserver?.disconnect();
  unsubscribePortEditDocumentChanges();
  agentRuntime.value?.dispose();
  disposeEditorOwner(store, owner);
});

defineExpose({
  exportDocument: () => store.exportDocument(),
  setMotionEvents: (id: string, events: readonly MotionEventRule[]) =>
    edit((actions) => actions.setMotionEvents(id, events)),
  inspectMotion: (id: string) => stageHandle.value?.inspectMotion?.(id),
  dataService: dataSourcesRuntime.shellDataService,
});
</script>

<template>
  <div
    ref="shellRoot"
    tabindex="-1"
    role="region"
    :aria-label="resolvedMessages.shell.brand"
    class="ek-editor ek-shell"
    :style="[resolvedCssVars, { height: '100%', width: '100%' }]"
    :data-ek-theme="resolvedTheme"
    :data-ek-locale="props.locale"
  >
    <TooltipProvider :delay-duration="300">
      <div class="ek-shell-frame">
        <div class="ek-shell-toolbar">
          <EditorToolbar
            :mode="props.mode"
            :allow-simulation="allowSimulation"
            :get-png-blob="getPngBlob"
            :zoom-by="zoomBy"
            :reset-view="resetView"
            :fit-to-world="fitToWorld"
            :show-view-controls="false"
            @project="importedMaterials.setProject"
            @open-data-sources="toggleDataSources"
          >
            <CanvasPurposeBadge
              :editable="editable"
              :can-open-settings="canOpenCanvasSettings"
              @open-settings="openCanvasSettings"
            />
            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="ek-motion-mgr-trigger"
                  name="manageMotion"
                  data-testid="motion-manager-trigger"
                  :title="motionToolbarTooltip"
                  @keydown.stop
                  @click="openMotionManager"
                >
                  <SlidersHorizontal class="size-3.5" aria-hidden="true" />
                  <span>{{ resolvedMessages.toolbar.motionManager.title }}</span>
                  <Badge
                    v-if="selectionMotionSummary.hasIssues || motionIssueBadgeCount > 0"
                    variant="error"
                    class="ek-motion-mgr-trigger-badge"
                    data-testid="motion-manager-toolbar-badge"
                  >
                    {{
                      motionIssueBadgeCount > 0
                        ? motionIssueBadgeCount
                        : selectionMotionSummary.externalSources.filter((s) => s.missing).length
                    }}
                  </Badge>
                  <Badge
                    v-else-if="selectionMotionSummary.externalSources.length > 0"
                    variant="secondary"
                    class="ek-motion-mgr-trigger-badge"
                    data-testid="motion-manager-toolbar-badge"
                  >
                    ↗ {{ selectionMotionSummary.externalSources.length }}
                  </Badge>
                </Button>
              </TooltipTrigger>
              <TooltipContent>{{ motionToolbarTooltip }}</TooltipContent>
            </Tooltip>
            <Button
              v-if="canProcessTrace"
              ref="processTraceTriggerRef"
              type="button"
              variant="outline"
              size="sm"
              class="ek-motion-mgr-trigger"
              :class="processTraceOpen ? 'ek-trace-trigger--active' : undefined"
              name="editProcessTrace"
              data-testid="process-trace-trigger"
              :aria-expanded="processTraceOpen"
              :title="resolvedMessages.motionManagerWorkbench.processTraceDesc"
              @keydown.stop
              @click="toggleProcessTrace"
            >
              <Route class="size-3.5" aria-hidden="true" />
              <span>{{ resolvedMessages.motionManagerWorkbench.processTraceTrigger }}</span>
              <Badge
                v-if="processTracePlaying"
                variant="simulated"
                class="ek-motion-mgr-trigger-badge"
              >
                ●
              </Badge>
            </Button>
            <MotionManagerDialog
              v-model:open="motionManagerOpen"
              :doc="store.document"
              :revision="store.documentRevision"
              :selected-node-ids="store.selectedNodeIds"
              :materials="store.materials"
              :editable="editable"
              :adapter="motionManagerAdapter"
              :trigger-el="motionManagerTriggerEl"
              :shell-el="shellRoot ?? null"
              @locate="locateFromMotionManager"
              @launch-process-trace="openProcessTrace"
            />
            <Button
              v-for="action in visibleToolbarActions"
              :key="action.id"
              type="button"
              variant="outline"
              :disabled="actionDisabled(action)"
              @keydown.stop
              @click="invokeAction(action)"
            >
              {{
                typeof action.label === "function" ? action.label(extensionContext) : action.label
              }}
            </Button>
          </EditorToolbar>
        </div>
        <div class="ek-shell-workarea">
          <nav
            v-if="resolvedLayout === EditorLayout.FULL"
            class="ek-shell-rail"
            :aria-label="resolvedMessages.shell.brand"
          >
            <ShellTool
              :label="resolvedMessages.shell.resources"
              data-shell-toggle="resources"
              :aria-expanded="resourcesOpen && leftPanelView === 'resources'"
              @click="toggleResources"
              ><Shapes :size="18"
            /></ShellTool>
            <ShellTool
              :label="resolvedMessages.shell.properties"
              data-shell-toggle="properties"
              :aria-expanded="propertiesOpen"
              @click="toggleProperties"
              ><PanelRight :size="18"
            /></ShellTool>
            <ShellTool
              v-if="editable"
              class="ek-ds-rail-tool"
              data-shell-toggle="data"
              :label="resolvedMessages.toolbar.dataSources"
              :aria-expanded="resourcesOpen && leftPanelView === 'data'"
              @click="toggleDataSources"
              ><Database :size="18" /><span
                v-if="connectionCount > 0"
                class="ek-ds-rail-badge"
                data-testid="data-sources-count-badge"
                >{{ connectionCount }}</span
              ></ShellTool
            >
            <span class="ek-shell-rail-spacer" />
            <select
              v-model="themeMode"
              class="ek-shell-theme"
              :aria-label="resolvedMessages.shell.theme"
            >
              <option value="light">{{ resolvedMessages.shell.light }}</option>
              <option value="dark">{{ resolvedMessages.shell.dark }}</option>
              <option value="system">{{ resolvedMessages.shell.system }}</option>
            </select>
          </nav>
          <section
            v-if="showLeftPanel"
            :hidden="!resourcesOpen"
            data-shell-panel="resources"
            :data-panel-view="leftPanelView"
            class="ek-shell-panel ek-shell-panel--left"
            :aria-label="
              leftPanelView === 'data'
                ? resolvedMessages.dataSources.panelLabel
                : resolvedMessages.shell.resources
            "
          >
            <header class="ek-shell-panel-heading">
              {{
                leftPanelView === "data"
                  ? resolvedMessages.dataSources.panelLabel
                  : resolvedMessages.shell.resources
              }}<ShellTool :label="resolvedMessages.shell.collapse" @click="closePanel('resources')"
                ><ChevronLeft :size="16"
              /></ShellTool>
            </header>
            <div class="ek-shell-panel-body">
              <MaterialPanel
                v-if="leftPanelView === 'resources'"
                :on-material-import="onMaterialImport"
                :on-motion="canOpenMotion ? openMotion : undefined"
                :node-device-labels="editBindingOverlays?.nodeDeviceLabels"
                :editable="editable"
              />
              <DataSourcesPanel
                v-else-if="editable"
                :editable="editable"
                @modal-open-change="dataModalOpen = $event"
              />
            </div>
          </section>
          <main ref="canvasMainRef" class="ek-shell-canvas">
            <ProcessTraceBar
              v-if="processTraceOpen && canProcessTrace"
              ref="processTraceBarRef"
              v-model:steps="processTraceSteps"
              :doc="store.document"
              :mode="props.mode"
              :shell-el="shellRoot ?? null"
              :set-process-trace="stageHandle?.setProcessTrace"
              @close="closeProcessTrace(true)"
              @playing-change="processTracePlaying = $event"
            />
            <CanvasMotionContextMenu
              v-if="canOpenMotion"
              :open="canvasContextMenu.open"
              :x="canvasContextMenu.x"
              :y="canvasContextMenu.y"
              :node-name="canvasContextNode?.name ?? ''"
              @update:open="canvasContextMenu = { ...canvasContextMenu, open: $event }"
              @add-motion="openMotion(canvasContextMenu.nodeId, undefined, false)"
            />
            <section
              v-if="diagnosticNodes.length"
              class="absolute right-3 top-3 z-20 max-h-[70%] max-w-[calc(100%-1.5rem)] overflow-auto rounded-lg bg-white p-2 text-xs text-slate-900 shadow-md"
              @keydown.stop
              @keydown.esc="inspectRule('')"
            >
              <button
                type="button"
                class="font-medium text-blue-700"
                name="inspectMotion"
                :aria-expanded="!!inspectId"
                @click="
                  inspectRule(
                    inspectId
                      ? ''
                      : (
                          diagnosticNodes.find((n) => n.id === store.selectedNodeIds[0]) ??
                          diagnosticNodes[0]!
                        ).id,
                  )
                "
              >
                {{ english ? "Motion diagnostics" : "动效诊断" }}
              </button>
              <div v-if="inspectId" class="w-72 max-w-full space-y-2 p-1">
                <select
                  v-model="inspectId"
                  class="max-w-full"
                  :aria-label="english ? 'Object' : '对象'"
                >
                  <option v-for="n in diagnosticNodes" :key="n.id" :value="n.id">{{ n.id }}</option>
                </select>
                <template v-if="view">
                  <pre data-motion-report="" class="whitespace-pre-wrap break-all leading-5">{{
                    view.text
                  }}</pre>
                  <div v-if="canOpenMotion" class="flex flex-wrap gap-2 text-blue-700">
                    <button
                      v-if="view.report.rotation"
                      type="button"
                      name="locateRotation"
                      @click="locateRule()"
                    >
                      {{ english ? "Rotation settings" : "定位旋转设置" }}
                    </button>
                    <template v-for="link in view.links" :key="link.name">
                      <button type="button" :name="link.name" @click="locateInput(link.field)">
                        {{ link.label }}
                      </button>
                    </template>
                    <button
                      v-for="(s, i) in view.report.styles"
                      :key="s.id"
                      type="button"
                      @click="locateRule(i)"
                    >
                      {{ english ? "Settings" : "定位" }} · {{ s.name }}
                    </button>
                  </div>
                  <button
                    v-if="canSimulate && !rows && !timelineOpen"
                    type="button"
                    class="text-blue-700"
                    @click="toggleSimulation"
                  >
                    {{ english ? "Simulate inputs" : "模拟输入" }}
                  </button>
                  <details>
                    <summary>{{ english ? "Recent changes" : "近期变化" }}</summary>
                    <p v-for="(line, i) in view.recent" :key="i">{{ line }}</p>
                  </details>
                </template>
              </div>
            </section>
            <CanvasHost
              class="h-full w-full"
              :mode="props.mode"
              :motion-paused="props.motionPaused"
              :host-alarms="props.hostAlarms"
              :motion-viewer="effectiveViewer"
              :edit-binding-overlays="editBindingOverlays"
              :selected-binding="selectedBinding"
              :binding-values="dataSourcesRuntime.resolvedBindingValues.value"
              :node-binding-values="dataSourcesRuntime.resolvedNodeBindingValues.value"
              :node-enum-labels="dataSourcesRuntime.resolvedNodeEnumLabels.value"
              :feedback-issues="dataSourcesRuntime.feedbackIssues.value"
              :pipe-binding-values="dataSourcesRuntime.resolvedPipeBindingValues.value"
              :connection-port-edit-target="connectionPortEditTarget"
              :underlay-renderer="props.underlayRenderer"
              :resolve-underlay-src="props.resolveUnderlaySrc"
              @binding-selection-change="selectMeasurement"
              @ready="onCanvasReady"
              @connection-port-edit-intent="onConnectionPortEditIntent"
            />
            <section
              v-if="canSimulate"
              :class="simulationPanelClass(timelineOpen)"
              @keydown.stop
              @keydown.esc="timelineOpen ? closeTimeline() : applyRows(null)"
            >
              <button
                v-if="!timelineOpen"
                type="button"
                class="font-medium text-blue-700"
                name="simulateInputs"
                :aria-expanded="!!rows"
                @click="toggleSimulation"
              >
                {{ sim[store.canvas.motion?.purpose ?? "monitoring"] }} ·
                {{ rows ? sim.stop : sim.start }}
              </button>
              <button
                v-if="!rows && (timelineOpen || store.document.nodes.some((n) => n.sequence))"
                ref="timelineButton"
                class="ml-2 font-medium text-blue-700"
                type="button"
                name="timeline"
                :aria-expanded="timelineOpen"
                @click="timelineOpen = !timelineOpen"
              >
                {{ props.locale === "zh-CN" ? "时间轴" : "Timeline" }}
                {{ timelineOpen ? "−" : "+" }}
              </button>
              <div v-if="timelineOpen" ref="timelineHost" class="overflow-auto"></div>
              <div v-if="rows" class="mt-2 flex max-w-md flex-wrap items-center gap-2">
                <fieldset class="flex w-full flex-wrap items-center gap-2 rounded border p-2">
                  <legend>{{ sim.sequence }} · {{ sequence.text }}</legend>
                  <div
                    v-if="editable"
                    ref="sequenceHost"
                    class="flex flex-wrap items-center gap-2"
                  ></div>
                  <button
                    v-if="scenario.outcome === 'playing'"
                    name="pauseSequence"
                    type="button"
                    @click="player.pauseSequence()"
                  >
                    {{ sim.pause }}
                  </button>
                  <button
                    v-if="scenario.outcome === 'paused'"
                    name="resumeSequence"
                    type="button"
                    @click="player.resumeSequence()"
                  >
                    {{ sim.resume }}
                  </button>
                  <button
                    v-if="scenario.outcome === 'playing' || scenario.outcome === 'paused'"
                    type="button"
                    name="stopSequence"
                    @click="player.stopSequence()"
                  >
                    {{ sim.stopSequence }}
                  </button>
                  <button
                    v-else
                    type="button"
                    name="playSequence"
                    :disabled="!sequence.ready"
                    @click="player.playSequence(store.document)"
                  >
                    {{ sim.play }} · {{ sim.sequence }}
                  </button>
                  <template v-if="scenario.outcome === 'playing' || scenario.outcome === 'paused'">
                    <label v-for="name in sequence.conditions" :key="name"
                      ><input
                        :disabled="scenario.outcome === 'paused'"
                        type="checkbox"
                        @change="
                          player.setSequenceCondition(
                            name,
                            ($event.target as HTMLInputElement).checked,
                          )
                        "
                      />{{ sim.condition }} · {{ name }}</label
                    >
                    <button
                      v-for="name in sequence.events"
                      :key="'event:' + name"
                      type="button"
                      name="emitSequenceEvent"
                      :disabled="scenario.outcome === 'paused'"
                      @click="player.emitSequenceEvent(name)"
                    >
                      {{ sim.event }} · {{ name }}
                    </button>
                  </template>
                  <span v-if="scenario.outcome" role="status">{{ sim[scenario.outcome] }}</span>
                </fieldset>
                <select
                  name="loadScenario"
                  :aria-label="sim.load"
                  :value="scenarios.some((s) => s.name === scenario.name) ? scenario.name : ''"
                  @change="
                    player.load(
                      store.document,
                      scenarios.find((s) => s.name === ($event.target as HTMLSelectElement).value),
                    )
                  "
                >
                  <option value="">{{ sim.load }}</option>
                  <option v-for="s in scenarios" :key="s.name">{{ s.name }}</option>
                </select>
                <template v-if="editable">
                  <input
                    name="scenarioName"
                    :placeholder="sim.scenario"
                    :aria-label="sim.scenario"
                    :value="scenario.name"
                    @input="player.configure({ name: ($event.target as HTMLInputElement).value })"
                  />
                  <label
                    >{{ sim.time
                    }}<input
                      class="w-24"
                      type="number"
                      min="0"
                      name="scenarioTime"
                      :value="scenario.time"
                      @input="
                        player.configure({
                          time: Number(($event.target as HTMLInputElement).value),
                        })
                      "
                  /></label>
                  <button
                    type="button"
                    name="recordFrame"
                    @click="player.record(store.document, rows)"
                  >
                    {{ sim.record }}
                  </button>
                  <button
                    type="button"
                    name="saveScenario"
                    :disabled="!scenario.name.trim() || !scenario.frames.length"
                    @click="saveScenario"
                  >
                    {{ sim.save }}
                  </button>
                  <span v-if="rows.some((row) => row.sampled)">{{ sim.excluded }}</span>
                </template>
                <template v-if="scenario.frames.length">
                  <button type="button" @click="scenario.playing ? player.pause() : player.play()">
                    {{ scenario.playing ? sim.pause : sim.play }}
                  </button>
                  <button type="button" @click="player.reset()">{{ sim.reset }}</button>
                  <select
                    :aria-label="sim.rate"
                    :value="scenario.rate"
                    @change="
                      player.configure({ rate: Number(($event.target as HTMLSelectElement).value) })
                    "
                  >
                    <option v-for="rate in MOTION_PREVIEW_RATES" :key="rate" :value="rate">
                      {{ rate }}×
                    </option>
                  </select>
                  <input
                    type="range"
                    name="scenarioSeek"
                    :aria-label="sim.seek"
                    min="0"
                    :max="scenario.duration"
                    :value="scenario.position"
                    @input="player.seek(Number(($event.target as HTMLInputElement).value))"
                  />
                  <span>{{ Math.round(scenario.position) }} / {{ scenario.duration }} ms</span>
                  <button
                    v-for="frame in scenario.frames"
                    :key="frame.at"
                    type="button"
                    @click="player.seek(frame.at)"
                  >
                    {{ frame.at }} ms
                  </button>
                </template>
              </div>
              <fieldset
                v-for="(row, i) in rows"
                :key="i"
                class="mt-2 flex min-w-0 flex-wrap items-center gap-2 border-t pt-1"
              >
                <legend class="break-all">{{ row.label }}</legend>
                <select
                  :aria-label="row.label"
                  :name="'simulationType-' + i"
                  :value="row.kind"
                  @change="
                    updateRow(
                      i,
                      ($event.target as HTMLSelectElement).value as SimulationRow['kind'],
                    )
                  "
                >
                  <option
                    v-for="kind in simulationKinds"
                    :key="kind"
                    :value="kind"
                    :disabled="kind === 'enum' && !row.choices.length"
                  >
                    {{ sim[kind] }}
                  </option>
                </select>
                <input
                  v-if="row.kind === 'number'"
                  type="range"
                  :aria-label="row.label"
                  v-bind="simulationRange(row)"
                  :value="row.value ?? 0"
                  @input="updateRow(i, row.kind, ($event.target as HTMLInputElement).value)"
                />
                <input
                  v-if="row.kind === 'number' || row.kind === 'string'"
                  class="w-24 rounded border px-1"
                  :aria-label="row.label"
                  :name="'simulationValue-' + i"
                  :type="row.kind === 'number' ? 'number' : 'text'"
                  step="any"
                  :value="row.value ?? ''"
                  @input="updateRow(i, row.kind, ($event.target as HTMLInputElement).value)"
                />
                <select
                  v-if="row.kind === 'boolean' || row.kind === 'enum'"
                  :aria-label="row.label"
                  :value="simulationSelection(row)"
                  @change="updateRow(i, row.kind, ($event.target as HTMLSelectElement).value)"
                >
                  <template v-if="row.kind === 'boolean'"
                    ><option>false</option>
                    <option>true</option></template
                  ><template v-else
                    ><option v-for="(item, j) in row.choices" :key="j" :value="j">
                      {{ item.desc }}
                    </option></template
                  >
                </select>
                <button
                  :name="'simulationSample-' + i"
                  type="button"
                  @click="updateRow(i, 'sample')"
                >
                  {{ sim.sample }}</button
                ><span v-if="row.unavailable" role="status">{{ sim.unavailable }}</span>
              </fieldset>
            </section>
            <details
              v-if="props.mode !== EditorMode.EDIT && !props.motionViewer && !rows"
              class="ek-viewer"
              @keydown.stop
            >
              <summary>
                {{ viewerLabels.title }} ·
                {{
                  props.mode === EditorMode.DISPLAY || viewer.previewSource === "live"
                    ? viewerLabels.live
                    : viewerLabels.none
                }}
              </summary>
              <div>
                <select
                  name="viewerQuality"
                  :aria-label="viewerLabels.quality"
                  :value="viewer.quality ?? 'auto'"
                  @change="
                    viewer = {
                      ...viewer,
                      quality: ($event.target as HTMLSelectElement).value as MotionQuality,
                    }
                  "
                >
                  <option v-for="key in MOTION_QUALITIES" :key="key" :value="key">
                    {{ viewerLabels[key] }}
                  </option>
                </select>
                <span data-motion-metrics class="text-xs">{{
                  formatMotionMetrics(viewerLabels, metrics)
                }}</span>
                <select
                  v-if="props.mode === EditorMode.PREVIEW"
                  name="viewerSource"
                  :aria-label="viewerLabels.source"
                  :value="viewer.previewSource ?? 'none'"
                  @change="
                    viewer = {
                      ...viewer,
                      previewSource:
                        ($event.target as HTMLSelectElement).value === 'live' ? 'live' : 'none',
                    }
                  "
                >
                  <option value="none">{{ viewerLabels.none }}</option>
                  <option value="live">{{ viewerLabels.live }}</option>
                </select>
                <select
                  v-model="viewerTarget"
                  name="viewerTarget"
                  :aria-label="viewerLabels.target"
                >
                  <option value="">{{ viewerLabels.all }}</option>
                  <option v-for="node in store.nodes" :key="node.id" :value="node.id">
                    {{ node.name }} ({{ node.id }})
                  </option>
                </select>
                <button
                  v-if="hasSceneEntrance(store.document)"
                  type="button"
                  name="skipEntrance"
                  @click="stageHandle?.motionEvents.skipEntrance()"
                >
                  {{ props.locale === "zh-CN" ? "跳过进场" : "Skip entrance" }}
                </button>
                <button
                  type="button"
                  name="viewerPause"
                  :aria-pressed="!!preference.paused"
                  @click="updateViewer({ paused: !preference.paused })"
                >
                  {{ preference.paused ? viewerLabels.resume : viewerLabels.pause }}
                </button>
                <select
                  name="viewerMode"
                  :aria-label="viewerLabels.mode"
                  :value="preference.mode ?? 'full'"
                  @change="
                    updateViewer({
                      mode: ($event.target as HTMLSelectElement).value as MotionPreference['mode'],
                    })
                  "
                >
                  <option
                    v-for="key in ['full', 'reduced', 'static'] as const"
                    :key="key"
                    :value="key"
                  >
                    {{ viewerLabels[key] }}
                  </option>
                </select>
                <select
                  name="viewerRate"
                  :aria-label="viewerLabels.rate"
                  :value="preference.rate ?? viewer.rate ?? 1"
                  @change="
                    updateViewer({
                      rate: Number(
                        ($event.target as HTMLSelectElement).value,
                      ) as MotionPreference['rate'],
                    })
                  "
                >
                  <option v-for="n in MOTION_PREVIEW_RATES" :key="n" :value="n">{{ n }}×</option>
                </select>
                <span class="ek-viewer-system">{{ viewerLabels.system }}</span>
              </div>
            </details>
            <div
              v-if="copiedBoundDeviceNotice"
              class="ek-ds-copy-toast"
              role="status"
              data-testid="copied-bound-devices-toast"
            >
              <span>{{ copiedBoundDeviceNotice }}</span>
              <button
                type="button"
                class="ek-ds-btn ek-ds-btn--ghost ek-ds-btn--icon"
                :aria-label="resolvedMessages.dataSources.formCancel"
                @click="copiedBoundDeviceNotice = null"
              >
                ×
              </button>
            </div>
            <div
              class="ek-shell-view-tools"
              role="toolbar"
              :aria-label="resolvedMessages.toolbar.resetView"
            >
              <ShellTool :label="resolvedMessages.toolbar.zoomOut" @click="zoomBy(1 / 1.05)"
                ><Minus :size="18"
              /></ShellTool>
              <ShellTool :label="resolvedMessages.toolbar.zoomIn" @click="zoomBy(1.05)"
                ><Plus :size="18"
              /></ShellTool>
              <ShellTool :label="resolvedMessages.toolbar.resetView" @click="resetView"
                ><RotateCcw :size="18"
              /></ShellTool>
              <ShellTool :label="resolvedMessages.toolbar.fitToWorld" @click="fitToWorld"
                ><Maximize :size="18"
              /></ShellTool>
            </div>
            <button
              v-if="agentWorkspaceEnabled"
              ref="mobileAgentTrigger"
              type="button"
              data-testid="agent-mobile-trigger"
              :aria-label="resolvedMessages.agentWorkspace.title"
              :title="resolvedMessages.agentWorkspace.title"
              class="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow ek-agent-mobile-trigger"
              @click="openMobileAgent"
            >
              <Bot :size="19" aria-hidden="true" />
            </button>
          </main>
          <section
            v-if="resolvedLayout === EditorLayout.FULL"
            :hidden="!propertiesOpen"
            data-shell-panel="properties"
            class="ek-shell-panel ek-shell-panel--right"
            :aria-label="resolvedMessages.shell.properties"
          >
            <header class="ek-shell-panel-heading">
              {{ resolvedMessages.shell.properties
              }}<ShellTool
                :label="resolvedMessages.shell.collapse"
                @click="closePanel('properties')"
                ><ChevronLeft :size="16"
              /></ShellTool>
            </header>
            <div class="ek-shell-panel-body">
              <RightSidebar
                v-if="!agentWorkspaceEnabled"
                :selected-binding="selectedBinding"
                :editable="editable"
                embedded
              >
                <template v-if="$slots.propertiesExtension" #extension
                  ><slot name="propertiesExtension" v-bind="extensionContext"
                /></template>
              </RightSidebar>
              <Tabs
                v-else
                v-model="activeRightWorkspace"
                :unmount-on-hide="false"
                class="flex min-h-0 flex-1 flex-col"
                @update:model-value="
                  activeRightWorkspace === 'properties'
                    ? showPropertiesWorkspace()
                    : showAgentWorkspace()
                "
              >
                <TabsList :aria-label="resolvedMessages.agentWorkspace.title">
                  <TabsTrigger value="properties" @click="showPropertiesWorkspace">{{
                    resolvedMessages.agentWorkspace.properties
                  }}</TabsTrigger>
                  <TabsTrigger value="agent" data-testid="agent-tab" @click="showAgentWorkspace">{{
                    resolvedMessages.agentWorkspace.title
                  }}</TabsTrigger>
                </TabsList>
                <TabsContent value="properties"
                  ><RightSidebar :selected-binding="selectedBinding" :editable="editable" embedded>
                    <template v-if="$slots.propertiesExtension" #extension
                      ><slot name="propertiesExtension" v-bind="extensionContext"
                    /></template> </RightSidebar
                ></TabsContent>
                <TabsContent value="agent"
                  ><AgentWorkspace
                    v-if="agentRuntime"
                    :composer-state="agentComposerState"
                    :runtime="agentRuntime"
                    :messages="resolvedMessages.agentWorkspace"
                /></TabsContent>
              </Tabs>
            </div>
          </section>
        </div>

        <UnderlayPageDialog
          :pending="underlayImportSnapshot.pendingPageSelection"
          :messages="resolvedMessages.canvasSettings"
          @confirm="underlayImportSession.confirmPage"
          @cancel="underlayImportSession.cancelPageSelection"
        />

        <Sheet
          :open="agentWorkspaceEnabled && mobileAgentOpen"
          @update:open="
            (value) => {
              if (!value) closeMobileAgent();
            }
          "
        >
          <SheetPortal>
            <div
              class="ek-editor"
              :style="[resolvedCssVars, { display: 'contents' }]"
              :data-ek-theme="resolvedTheme"
            >
              <SheetOverlay class="ek-agent-mobile-backdrop">
                <SheetContent
                  data-testid="agent-mobile-overlay"
                  class="ek-agent-mobile-content"
                  :aria-describedby="undefined"
                  @open-auto-focus="
                    (event) => {
                      event.preventDefault();
                      mobileAgentWorkspace?.focusCloseButton();
                    }
                  "
                  @close-auto-focus="
                    (event) => {
                      event.preventDefault();
                      restoreShellFocus(mobileAgentTrigger ?? null, shellRoot ?? null);
                    }
                  "
                >
                  <SheetTitle class="ek-shell-sr-only">{{
                    resolvedMessages.agentWorkspace.title
                  }}</SheetTitle>
                  <AgentWorkspace
                    v-if="agentRuntime"
                    ref="mobileAgentWorkspace"
                    :composer-state="agentComposerState"
                    :runtime="agentRuntime"
                    :messages="resolvedMessages.agentWorkspace"
                    closable
                    @close="closeMobileAgent"
                  />
                </SheetContent>
              </SheetOverlay>
            </div>
          </SheetPortal>
        </Sheet>
      </div>
    </TooltipProvider>
  </div>
</template>
