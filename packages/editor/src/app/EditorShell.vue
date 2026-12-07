<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onBeforeUnmount,
  reactive,
  ref,
  shallowRef,
  toRaw,
  watch,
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
} from "@lucide/vue";
import {
  projectAgentHighlightCandidates,
  type AgentHighlightCandidate,
} from "@ek-aiot/2d-editor-agent";

import { resolveEditorMessages } from "../i18n/messages";
import { createBuiltinMaterials } from "../materials";
import { resolveEditorMaterials } from "../materials/resolve";
import CanvasHost from "../canvas/CanvasHost.vue";
import { collectRequiredBindingKeys } from "../runtime/requiredBindingKeys";
import type { StageHandle } from "../canvas/createStage";
import { createEditorStore } from "../stores/editor.store";
import {
  disposeEditorOwner,
  provideEditorOwner,
  provideEditorStore,
} from "../stores/editorStoreContext";
import type { EditorOwner } from "../stores/editorStoreRuntime";
import {
  EditorLayout,
  EditorMode,
  type EditorLayout as EditorLayoutValue,
  type EditorMode as EditorModeValue,
} from "../types/interaction";
import type { BindingValues } from "../types/runtime";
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
import { TooltipProvider } from "../components/ui/tooltip";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import EditorToolbar from "./components/EditorToolbar.vue";
import DataSourcesDrawer from "./components/datasets/DataSourcesDrawer.vue";
import MaterialPanel from "./components/MaterialPanel.vue";
import RightSidebar from "./components/RightSidebar.vue";
import UnderlayPageDialog from "./components/panels/UnderlayPageDialog.vue";
import { useGlobalHotkeys } from "./composables/useGlobalHotkeys";
import { useRuntimeDatasetPolling } from "./composables/useRuntimeDatasetPolling";
import { useResolvedEditorTheme } from "./composables/useResolvedEditorTheme";
import { provideEditorUiRuntime } from "./editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "./resolveEditorUiTheme";
import type {
  BindingCatalog,
  ConnectionPortCatalog,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  ResolveUnderlaySrc,
  RuntimeDatasetKeyConflict,
  RuntimeDatasetVariableValues,
  RuntimeHttpDatasetConnectorError,
  UnderlayRenderer,
  UploadUnderlay,
} from "@ek-aiot/2d-editor-core";
import {
  createObservedBindingIndex,
  createBindingValidationSession,
  createShellHotkeyScope,
  createUnderlayImportSession,
  observedBindingKeySignature,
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
    layout?: EditorLayoutValue | null;
    hotkeys?: boolean;
    bindingValues?: BindingValues;
    runtimeDatasetVariables?: RuntimeDatasetVariableValues;
    storeId?: string | null;
    theme?: EditorThemeModeValue;
    accentColor?: string;
    locale?: EditorLocaleValue;
    messages?: DeepPartial<EditorMessages>;
    materials?: MaterialItem[];
    bindingCatalog?: BindingCatalog | null;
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
    mode: EditorMode.EDIT,
    layout: null,
    hotkeys: true,
    bindingValues: () => ({}),
    runtimeDatasetVariables: () => ({}),
    storeId: null,
    theme: EditorThemeMode.SYSTEM,
    accentColor: undefined,
    locale: EditorLocale.ZH_CN,
    messages: () => ({}),
    materials: () => [],
    bindingCatalog: null,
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
  (e: "runtime-dataset-error", error: RuntimeHttpDatasetConnectorError): void;
  (e: "runtime-dataset-conflict", conflicts: RuntimeDatasetKeyConflict[]): void;
  (e: "agent-diagnostic", diagnostic: AgentDiagnostic): void;
  (e: "update:panels", panels: Required<EditorShellPanels>): void;
}>();

const stageHandle = ref<StageHandle | null>(null);
const dataSourcesOpen = ref(false);
let dataSourcesTrigger: HTMLElement | null = null;
let hotkeyScope: ReturnType<typeof createShellHotkeyScope> | undefined;
const runtimeDatasetSessionVariables = reactive<Record<string, string>>({});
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
const connectionPortEditTarget = shallowRef<ConnectionPortEditTarget | null>(null);
const bindingCatalogEpoch = ref(0);
// Exact existence checks for already configured identifiers, shared across every picker so a
// measurement referenced by a binding and a rule resolves once. Transient: never written to the document.
const bindingValidation = shallowRef(createBindingValidationSession(props.bindingCatalog));
watch(
  () => props.bindingCatalog,
  (catalog) => {
    bindingValidation.value.dispose();
    bindingValidation.value = createBindingValidationSession(catalog);
  },
);
watch(bindingCatalogEpoch, () => {
  bindingValidation.value.invalidate();
});
const unsubscribePortEditDocumentChanges = store.subscribeDocumentChanges((event) => {
  if (event.kind === "lifecycle" || event.commandType === "document.replace") {
    bindingCatalogEpoch.value++;
    connectionPortEditTarget.value = null;
    underlayImportSession.cancelInFlight();
    underlayImportSession.clearFeedback();
  } else if (event.operation === "undo" || event.operation === "redo") {
    underlayImportSession.clearFeedback();
  }
});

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
const editable = computed(() => props.mode === EditorMode.EDIT);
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
  void nextTick(() =>
    shellRoot.value?.querySelector<HTMLButtonElement>(`[data-shell-toggle="${panel}"]`)?.focus(),
  );
}
function toggleResources(): void {
  requestPanels({
    resources: !resourcesOpen.value,
    ...(narrowShell && !resourcesOpen.value ? { properties: false } : {}),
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
const runtimeDatasets = computed(() => canonicalDocument.value.runtimeDatasets ?? []);
const runtimeDatasetVariables = computed<RuntimeDatasetVariableValues>(() => ({
  ...props.runtimeDatasetVariables,
  ...runtimeDatasetSessionVariables,
}));
const requiredBindingKeys = computed(() => collectRequiredBindingKeys(canonicalDocument.value));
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
      editorTools: createEditorToolExecutor({ store, highlight: agentHighlightPort }),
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
const runtimeDatasetPolling = useRuntimeDatasetPolling({
  enabled: computed(() => props.mode === EditorMode.DISPLAY),
  datasets: runtimeDatasets,
  requiredKeys: requiredBindingKeys,
  variables: runtimeDatasetVariables,
  onError: (error) => {
    emit("runtime-dataset-error", error);
  },
  onConflict: (conflicts) => {
    emit("runtime-dataset-conflict", conflicts);
  },
});
const resolvedBindingValues = computed<BindingValues>(() => ({
  ...props.bindingValues,
  ...runtimeDatasetPolling.values.value,
}));
// Edit-time successful data source responses published by the data sources drawer.
const observedBindingValues = ref<BindingValues>({});
function setObservedBindingValues(values: BindingValues): void {
  observedBindingValues.value = values;
}
// Observed identities come only from host binding values and edit-time responses; display-mode
// polling values are not candidates.
const observedBindingSource = computed<BindingValues>(() => ({
  ...props.bindingValues,
  ...observedBindingValues.value,
}));
const observedBindingSignature = computed(() =>
  observedBindingKeySignature(observedBindingSource.value),
);
const observedBindingIndex = shallowRef(createObservedBindingIndex());
watch(
  observedBindingSignature,
  () => {
    const index = createObservedBindingIndex();
    index.replaceKeys(Object.keys(observedBindingSource.value));
    observedBindingIndex.value = index;
  },
  { immediate: true, flush: "sync" },
);
// A new document discards edit-time observation context; host values still arrive via props.
watch(
  bindingCatalogEpoch,
  () => {
    observedBindingValues.value = {};
  },
  { flush: "sync" },
);

provideEditorUiRuntime({
  get bindingCatalog() {
    return props.bindingCatalog;
  },
  get bindingCatalogEpoch() {
    return bindingCatalogEpoch.value;
  },
  get observedBindingIndex() {
    return observedBindingIndex.value;
  },
  get bindingValidation() {
    return bindingValidation.value;
  },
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
});

watch(
  resolvedMaterials,
  (nextMaterials) => {
    store.setMaterials(nextMaterials);
  },
  { immediate: true },
);

function onCanvasReady(handle: StageHandle): void {
  stageHandle.value = handle;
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

async function getPngBlob(pixelRatio: number): Promise<Blob> {
  const handle = stageHandle.value;
  if (!handle) throw new Error(resolvedMessages.value.feedback.canvasNotReady);
  return await handle.exportPng({ pixelRatio });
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

function openDataSources(): void {
  if (!editable.value) return;
  dataSourcesTrigger =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dataSourcesOpen.value = true;
}

function restoreDataSourcesFocus(): void {
  restoreShellFocus(dataSourcesTrigger, shellRoot.value ?? null);
  dataSourcesTrigger = null;
}

function closeDataSources(): void {
  dataSourcesOpen.value = false;
}

function setRuntimeDatasetSessionVariable(name: string, value: string): void {
  runtimeDatasetSessionVariables[name] = value;
}

useGlobalHotkeys({
  store,
  enabled: () =>
    editable.value &&
    props.hotkeys &&
    !dataSourcesOpen.value &&
    !mobileAgentOpen.value &&
    !underlayPageDialogOpen.value &&
    (hotkeyScope?.enabled() ?? false),
});

onMounted(() => {
  if (shellRoot.value) hotkeyScope = createShellHotkeyScope(shellRoot.value);
});

watch([() => props.mode, () => props.layout], () => {
  dataSourcesOpen.value = false;
  mobileAgentOpen.value = false;
});

onBeforeUnmount(() => {
  shellMounted = false;
  unsubscribeUnderlayImport();
  underlayImportSession.dispose();
  hotkeyScope?.dispose();
  shellResizeObserver?.disconnect();
  unsubscribePortEditDocumentChanges();
  agentRuntime.value?.dispose();
  bindingValidation.value.dispose();
  disposeEditorOwner(store, owner);
});

watch(
  () => props.mode,
  (mode) => {
    if (mode !== EditorMode.EDIT) {
      connectionPortEditTarget.value = null;
      underlayImportSession.cancelInFlight();
    }
  },
);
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
            :get-png-blob="getPngBlob"
            :zoom-by="zoomBy"
            :reset-view="resetView"
            :fit-to-world="fitToWorld"
            :show-view-controls="false"
            @open-data-sources="openDataSources"
          >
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
              :aria-expanded="resourcesOpen"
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
              :label="resolvedMessages.toolbar.dataSources"
              @click="openDataSources"
              ><Database :size="18"
            /></ShellTool>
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
            v-if="resolvedLayout === EditorLayout.FULL"
            :hidden="!resourcesOpen"
            data-shell-panel="resources"
            class="ek-shell-panel ek-shell-panel--left"
            :aria-label="resolvedMessages.shell.resources"
          >
            <header class="ek-shell-panel-heading">
              {{ resolvedMessages.shell.resources
              }}<ShellTool :label="resolvedMessages.shell.collapse" @click="closePanel('resources')"
                ><ChevronLeft :size="16"
              /></ShellTool>
            </header>
            <div class="ek-shell-panel-body"><MaterialPanel :editable="editable" /></div>
          </section>
          <main class="ek-shell-canvas">
            <CanvasHost
              class="h-full w-full"
              :mode="props.mode"
              :binding-values="resolvedBindingValues"
              :connection-port-edit-target="connectionPortEditTarget"
              :underlay-renderer="props.underlayRenderer"
              :resolve-underlay-src="props.resolveUnderlaySrc"
              @ready="onCanvasReady"
              @connection-port-edit-intent="onConnectionPortEditIntent"
            />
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
              <RightSidebar v-if="!agentWorkspaceEnabled" :editable="editable" embedded>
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
                  ><RightSidebar :editable="editable" embedded>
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

        <DataSourcesDrawer
          :open="dataSourcesOpen && editable"
          :editable="editable"
          :variables="runtimeDatasetVariables"
          :on-set-variable="setRuntimeDatasetSessionVariable"
          :on-observed-binding-values-change="setObservedBindingValues"
          @close="closeDataSources"
          @restore-focus="restoreDataSourcesFocus"
        />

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
