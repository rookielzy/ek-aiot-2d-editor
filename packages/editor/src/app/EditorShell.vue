<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from "vue";
import { Bot, PanelRight } from "@lucide/vue";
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
import EditorToolbar from "./components/EditorToolbar.vue";
import DataSourcesDrawer from "./components/datasets/DataSourcesDrawer.vue";
import MaterialPanel from "./components/MaterialPanel.vue";
import RightSidebar from "./components/RightSidebar.vue";
import { useGlobalHotkeys } from "./composables/useGlobalHotkeys";
import { useRuntimeDatasetPolling } from "./composables/useRuntimeDatasetPolling";
import { useResolvedEditorTheme } from "./composables/useResolvedEditorTheme";
import { provideEditorUiRuntime } from "./editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "./resolveEditorUiTheme";
import type {
  ConnectionPortCatalog,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  RuntimeDatasetKeyConflict,
  RuntimeDatasetVariableValues,
  RuntimeHttpDatasetConnectorError,
} from "@ek-aiot/2d-editor-core";
import {
  createDefaultConnectionPortCatalog,
  resolveConnectionPortCatalog,
} from "@ek-aiot/2d-editor-core";

const props = withDefaults(
  defineProps<{
    mode?: EditorModeValue;
    layout?: EditorLayoutValue | null;
    hotkeys?: boolean;
    bindingValues?: BindingValues;
    runtimeDatasetVariables?: RuntimeDatasetVariableValues;
    storeId?: string | null;
    theme?: EditorThemeModeValue;
    locale?: EditorLocaleValue;
    messages?: DeepPartial<EditorMessages>;
    materials?: MaterialItem[];
    connectionPortCatalog?: ConnectionPortCatalog | null;
    materialMergeStrategy?: MaterialMergeStrategyValue;
    agent?: EditorAgentConfigInput | null;
  }>(),
  {
    mode: EditorMode.EDIT,
    layout: null,
    hotkeys: true,
    bindingValues: () => ({}),
    runtimeDatasetVariables: () => ({}),
    storeId: null,
    theme: EditorThemeMode.SYSTEM,
    locale: EditorLocale.ZH_CN,
    messages: () => ({}),
    materials: () => [],
    connectionPortCatalog: null,
    materialMergeStrategy: MaterialMergeStrategy.APPEND,
    agent: null,
  },
);

const emit = defineEmits<{
  (e: "runtime-dataset-error", error: RuntimeHttpDatasetConnectorError): void;
  (e: "runtime-dataset-conflict", conflicts: RuntimeDatasetKeyConflict[]): void;
  (e: "agent-diagnostic", diagnostic: AgentDiagnostic): void;
}>();

const stageHandle = ref<StageHandle | null>(null);
const dataSourcesOpen = ref(false);
const runtimeDatasetSessionVariables = reactive<Record<string, string>>({});
// Store identity is deliberately captured during setup. A live storeId switch would break the
// existing same-Pinia/same-ID ownership contract.
const initialStoreId = props.storeId;
const store = createEditorStore(initialStoreId)();
const owner: EditorOwner = {};
const activeRightWorkspace = ref<"properties" | "agent">("properties");
const mobileAgentOpen = ref(false);
const mobileAgentTrigger = ref<HTMLButtonElement>();
const mobileAgentDialog = ref<HTMLElement>();
const mobileAgentWorkspace = ref<{ focusCloseButton(): void }>();
const resolvedAgentConfig = shallowRef<ResolvedEditorAgentConfig>(
  resolveEditorAgentConfig(props.agent),
);
const agentRuntime = shallowRef<EditorAgentRuntime | null>(null);
const pendingAgentHighlights = shallowRef<readonly AgentHighlightCandidate[] | null>(null);
const connectionPortEditTarget = shallowRef<ConnectionPortEditTarget | null>(null);
const unsubscribePortEditDocumentChanges = store.subscribeDocumentChanges((event) => {
  if (event.kind === "lifecycle" || event.commandType === "document.replace") {
    connectionPortEditTarget.value = null;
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
const resolvedTheme = useResolvedEditorTheme(() => props.theme);
const resolvedMessages = computed(() => resolveEditorMessages(props.locale, props.messages));
const resolvedConnectionPortCatalog = computed(() =>
  props.connectionPortCatalog
    ? resolveConnectionPortCatalog(props.connectionPortCatalog)
    : createDefaultConnectionPortCatalog({
        processPipingLabel: resolvedMessages.value.nodeBusiness.categoryProcessPiping,
        waterLabel: resolvedMessages.value.nodeBusiness.mediumWater,
      }),
);
const resolvedThemeTokens = computed(() => resolveEditorUiThemeTokens(resolvedTheme.value));
const resolvedCssVars = computed(() => toEditorCssVars(resolvedThemeTokens.value));
const builtinMaterials = computed(() => createBuiltinMaterials(resolvedMessages.value.materials));
const canonicalDocument = computed(() => {
  void store.documentRevision;
  return store.exportDocument();
});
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

provideEditorUiRuntime({
  get themeMode() {
    return props.theme;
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
  void nextTick(() => mobileAgentTrigger.value?.focus());
}

function onMobileAgentKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    closeMobileAgent();
    return;
  }
  if (event.key !== "Tab") return;
  const dialog = mobileAgentDialog.value;
  if (!dialog) return;
  const controls = Array.from(
    dialog.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
    ),
  );
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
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
  dataSourcesOpen.value = true;
}

function closeDataSources(): void {
  dataSourcesOpen.value = false;
}

function setRuntimeDatasetSessionVariable(name: string, value: string): void {
  runtimeDatasetSessionVariables[name] = value;
}

useGlobalHotkeys({
  store,
  enabled: () => editable.value && props.hotkeys,
});

onBeforeUnmount(() => {
  unsubscribePortEditDocumentChanges();
  agentRuntime.value?.dispose();
  disposeEditorOwner(store, owner);
});

watch(
  () => props.mode,
  (mode) => {
    if (mode !== EditorMode.EDIT) connectionPortEditTarget.value = null;
  },
);
</script>

<template>
  <div
    class="ek-editor"
    :style="[resolvedCssVars, { height: '100%', width: '100%' }]"
    :data-ek-theme="resolvedTheme"
    :data-ek-locale="props.locale"
  >
    <div class="flex h-full w-full flex-col bg-[var(--ek-shell-bg)] text-[var(--ek-text-primary)]">
      <EditorToolbar
        :mode="props.mode"
        :get-png-blob="getPngBlob"
        :zoom-by="zoomBy"
        :reset-view="resetView"
        :fit-to-world="fitToWorld"
        @open-data-sources="openDataSources"
      />

      <div class="flex min-h-0 flex-1 overflow-hidden">
        <MaterialPanel
          v-if="resolvedLayout === EditorLayout.FULL"
          :editable="editable"
          :class="agentWorkspaceEnabled ? 'hidden xl:block' : undefined"
        />

        <main class="relative min-w-0 flex-1">
          <CanvasHost
            class="h-full w-full"
            :mode="props.mode"
            :binding-values="resolvedBindingValues"
            :connection-port-edit-target="connectionPortEditTarget"
            @ready="onCanvasReady"
            @connection-port-edit-intent="onConnectionPortEditIntent"
          />
          <button
            v-if="agentWorkspaceEnabled"
            ref="mobileAgentTrigger"
            type="button"
            data-testid="agent-mobile-trigger"
            :aria-label="resolvedMessages.agentWorkspace.title"
            :title="resolvedMessages.agentWorkspace.title"
            class="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow xl:hidden"
            @click="openMobileAgent"
          >
            <Bot :size="19" aria-hidden="true" />
          </button>
        </main>

        <RightSidebar
          v-if="resolvedLayout === EditorLayout.FULL && !agentWorkspaceEnabled"
          :editable="editable"
        />
        <aside
          v-else-if="agentWorkspaceEnabled"
          class="hidden min-h-0 w-[min(32rem,40vw)] shrink-0 flex-col border-l border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] xl:flex"
        >
          <div
            class="grid h-11 shrink-0 grid-cols-2 border-b border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-1"
          >
            <button
              type="button"
              class="flex min-h-9 items-center justify-center gap-2 rounded text-xs font-medium"
              :class="
                activeRightWorkspace === 'properties'
                  ? 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow-sm'
                  : 'text-[var(--ek-text-muted)] hover:text-[var(--ek-text-primary)]'
              "
              @click="showPropertiesWorkspace"
            >
              <PanelRight :size="16" aria-hidden="true" />
              {{ resolvedMessages.agentWorkspace.properties }}
            </button>
            <button
              type="button"
              data-testid="agent-tab"
              class="flex min-h-9 items-center justify-center gap-2 rounded text-xs font-medium"
              :class="
                activeRightWorkspace === 'agent'
                  ? 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow-sm'
                  : 'text-[var(--ek-text-muted)] hover:text-[var(--ek-text-primary)]'
              "
              @click="showAgentWorkspace"
            >
              <Bot :size="16" aria-hidden="true" />
              {{ resolvedMessages.agentWorkspace.title }}
            </button>
          </div>
          <RightSidebar
            v-if="activeRightWorkspace === 'properties'"
            :editable="editable"
            embedded
          />
          <AgentWorkspace
            v-else-if="agentRuntime"
            :runtime="agentRuntime"
            :messages="resolvedMessages.agentWorkspace"
          />
        </aside>
      </div>

      <DataSourcesDrawer
        :open="dataSourcesOpen && editable"
        :editable="editable"
        :variables="runtimeDatasetVariables"
        :on-set-variable="setRuntimeDatasetSessionVariable"
        @close="closeDataSources"
      />

      <div
        v-if="agentWorkspaceEnabled && mobileAgentOpen && agentRuntime"
        ref="mobileAgentDialog"
        data-testid="agent-mobile-overlay"
        role="dialog"
        aria-modal="true"
        :aria-label="resolvedMessages.agentWorkspace.title"
        class="fixed inset-0 z-[100] flex overflow-hidden bg-black/40 xl:hidden"
        @click.self="closeMobileAgent"
        @keydown="onMobileAgentKeydown"
      >
        <section
          class="ml-auto flex h-full min-w-0 w-full max-w-lg flex-col bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow-2xl"
        >
          <AgentWorkspace
            ref="mobileAgentWorkspace"
            :runtime="agentRuntime"
            :messages="resolvedMessages.agentWorkspace"
            closable
            @close="closeMobileAgent"
          />
        </section>
      </div>
    </div>
  </div>
</template>
