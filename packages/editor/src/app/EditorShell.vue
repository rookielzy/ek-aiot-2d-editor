<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";

import { resolveEditorMessages } from "../i18n/messages";
import { createBuiltinMaterials } from "../materials";
import { resolveEditorMaterials } from "../materials/resolve";
import CanvasHost from "../canvas/CanvasHost.vue";
import { collectRequiredBindingKeys } from "../runtime/requiredBindingKeys";
import type { StageHandle } from "../canvas/createStage";
import { createEditorStore } from "../stores/editor.store";
import { provideEditorStore } from "../stores/editorStoreContext";
import {
  EditorLayout,
  EditorMode,
  type EditorLayout as EditorLayoutValue,
  type EditorMode as EditorModeValue,
} from "../types/interaction";
import type { BindingValues } from "../types/runtime";
import type {
  EditorAgentError,
  EditorAgentProposalAppliedEvent,
  EditorAgentProposalDeniedEvent,
  EditorAgentRuntime,
  EditorAgentSuccessResponse,
} from "../types/agent";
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

import EditorToolbar from "./components/EditorToolbar.vue";
import AgentPanel from "./components/agent/AgentPanel.vue";
import DataSourcesDrawer from "./components/datasets/DataSourcesDrawer.vue";
import MaterialPanel from "./components/MaterialPanel.vue";
import RightSidebar from "./components/RightSidebar.vue";
import { useEditorAgentSession } from "./composables/useEditorAgentSession";
import { useGlobalHotkeys } from "./composables/useGlobalHotkeys";
import { useRuntimeDatasetPolling } from "./composables/useRuntimeDatasetPolling";
import { useResolvedEditorTheme } from "./composables/useResolvedEditorTheme";
import { provideEditorUiRuntime } from "./editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "./resolveEditorUiTheme";
import type {
  RuntimeDatasetKeyConflict,
  RuntimeDatasetVariableValues,
  RuntimeHttpDatasetConnectorError,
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
    materialMergeStrategy?: MaterialMergeStrategyValue;
    agentRuntime?: EditorAgentRuntime | null;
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
    materialMergeStrategy: MaterialMergeStrategy.APPEND,
    agentRuntime: null,
  },
);

const emit = defineEmits<{
  (e: "runtime-dataset-error", error: RuntimeHttpDatasetConnectorError): void;
  (e: "runtime-dataset-conflict", conflicts: RuntimeDatasetKeyConflict[]): void;
  (e: "agent-error", error: EditorAgentError): void;
  (e: "agent-audit-complete", response: EditorAgentSuccessResponse): void;
  (e: "agent-proposal-applied", event: EditorAgentProposalAppliedEvent): void;
  (e: "agent-proposal-denied", event: EditorAgentProposalDeniedEvent): void;
}>();

const stageHandle = ref<StageHandle | null>(null);
const dataSourcesOpen = ref(false);
const agentPanelOpen = ref(false);
const runtimeDatasetSessionVariables = reactive<Record<string, string>>({});
const store = createEditorStore(props.storeId)();

provideEditorStore(store);

const resolvedLayout = computed<EditorLayoutValue>(() => {
  if (props.layout) return props.layout;
  return props.mode === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL;
});
const editable = computed(() => props.mode === EditorMode.EDIT);
const resolvedTheme = useResolvedEditorTheme(() => props.theme);
const resolvedMessages = computed(() => resolveEditorMessages(props.locale, props.messages));
const resolvedThemeTokens = computed(() => resolveEditorUiThemeTokens(resolvedTheme.value));
const resolvedCssVars = computed(() => toEditorCssVars(resolvedThemeTokens.value));
const builtinMaterials = computed(() => createBuiltinMaterials(resolvedMessages.value.materials));
const runtimeDatasets = computed(() => store.runtimeDatasets);
const runtimeDatasetVariables = computed<RuntimeDatasetVariableValues>(() => ({
  ...props.runtimeDatasetVariables,
  ...runtimeDatasetSessionVariables,
}));
const requiredBindingKeys = computed(() => collectRequiredBindingKeys(store.exportDocument()));
const resolvedMaterials = computed(() =>
  resolveEditorMaterials({
    builtinMaterials: builtinMaterials.value,
    runtimeMaterials: props.materials,
    strategy: props.materialMergeStrategy,
  }),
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
const agentEnabled = computed(() => Boolean(props.agentRuntime));
const nodeNamesById = computed<Record<string, string>>(() =>
  Object.fromEntries(store.nodes.map((node) => [node.id, node.name])),
);

const agentSession = useEditorAgentSession({
  getRuntime: () => props.agentRuntime,
  getMode: () => props.mode,
  getDocument: () => store.exportDocument(),
  getSelectedNodeIds: () => [...store.selectedNodeIds],
  getMaterials: () => resolvedMaterials.value,
  getRequiredBindingKeys: () => requiredBindingKeys.value,
  getRuntimeDatasetVariableNames: () => Object.keys(runtimeDatasetVariables.value),
  onAuditComplete: (response) => emit("agent-audit-complete", response),
  onError: (error) => emit("agent-error", error),
  onProposalApplied: (event) => emit("agent-proposal-applied", event),
  onProposalDenied: (event) => emit("agent-proposal-denied", event),
});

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
});

watch(
  resolvedMaterials,
  (nextMaterials) => {
    store.setMaterials(nextMaterials);
  },
  { immediate: true },
);

watch(agentEnabled, (enabled) => {
  if (!enabled) agentPanelOpen.value = false;
});

function onCanvasReady(handle: StageHandle): void {
  stageHandle.value = handle;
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

function toggleAgentPanel(): void {
  if (!agentEnabled.value) return;
  agentPanelOpen.value = !agentPanelOpen.value;
}

function closeAgentPanel(): void {
  agentPanelOpen.value = false;
}

async function applyAgentProposal(): Promise<void> {
  await agentSession.applyProposal(store);
}

function setRuntimeDatasetSessionVariable(name: string, value: string): void {
  runtimeDatasetSessionVariables[name] = value;
}

useGlobalHotkeys({
  store,
  enabled: () => editable.value && props.hotkeys,
});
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
        :agent-enabled="agentEnabled"
        :agent-panel-open="agentPanelOpen"
        @open-data-sources="openDataSources"
        @toggle-agent="toggleAgentPanel"
      />

      <div class="flex min-h-0 flex-1 overflow-hidden">
        <MaterialPanel v-if="resolvedLayout === EditorLayout.FULL" :editable="editable" />

        <main class="min-w-0 flex-1">
          <CanvasHost
            class="h-full w-full"
            :mode="props.mode"
            :binding-values="resolvedBindingValues"
            @ready="onCanvasReady"
          />
        </main>

        <RightSidebar v-if="resolvedLayout === EditorLayout.FULL" :editable="editable" />
      </div>

      <DataSourcesDrawer
        :open="dataSourcesOpen && editable"
        :editable="editable"
        :variables="runtimeDatasetVariables"
        :on-set-variable="setRuntimeDatasetSessionVariable"
        @close="closeDataSources"
      />

      <AgentPanel
        :open="agentPanelOpen && agentEnabled"
        :mode="props.mode"
        :session="agentSession"
        :node-names-by-id="nodeNamesById"
        :on-apply-proposal="applyAgentProposal"
        @close="closeAgentPanel"
      />
    </div>
  </div>
</template>
