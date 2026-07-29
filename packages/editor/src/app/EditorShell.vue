<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";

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
import type { EditorAgentConfig } from "../types/agent";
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
import AgentDock from "./components/agent/AgentDock.vue";
import DataSourcesDrawer from "./components/datasets/DataSourcesDrawer.vue";
import MaterialPanel from "./components/MaterialPanel.vue";
import RightSidebar from "./components/RightSidebar.vue";
import { useGlobalHotkeys } from "./composables/useGlobalHotkeys";
import { useEditorAgent } from "./composables/useEditorAgent";
import { useRuntimeDatasetPolling } from "./composables/useRuntimeDatasetPolling";
import { useResolvedEditorTheme } from "./composables/useResolvedEditorTheme";
import { provideEditorUiRuntime } from "./editorUiRuntimeContext";
import { isEditorAgentEnabled } from "./agent/editorAgentHost";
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
    agent?: EditorAgentConfig | null;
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
    agent: null,
  },
);

const emit = defineEmits<{
  (e: "runtime-dataset-error", error: RuntimeHttpDatasetConnectorError): void;
  (e: "runtime-dataset-conflict", conflicts: RuntimeDatasetKeyConflict[]): void;
}>();

const stageHandle = ref<StageHandle | null>(null);
const dataSourcesOpen = ref(false);
const runtimeDatasetSessionVariables = reactive<Record<string, string>>({});
// Store identity is deliberately captured during setup. A live storeId switch would break the
// existing same-Pinia/same-ID ownership contract.
const initialStoreId = props.storeId;
const store = createEditorStore(initialStoreId)();
const owner: EditorOwner = {};

provideEditorStore(store);
provideEditorOwner(owner);

const resolvedLayout = computed<EditorLayoutValue>(() => {
  if (props.layout) return props.layout;
  return props.mode === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL;
});
const editable = computed(() => props.mode === EditorMode.EDIT);
const agentEnabled = computed(() =>
  isEditorAgentEnabled({
    mode: props.mode,
    layout: resolvedLayout.value,
    agent: props.agent,
  }),
);
const editorAgent = useEditorAgent({
  store,
  getEnabled: () => agentEnabled.value,
  getConfig: () => props.agent,
  getPromptLocale: () => props.locale,
});
const agentSnapshot = editorAgent.snapshot;
const documentMutationLocked = computed(() => agentSnapshot.value?.editorMutationLocked === true);
const documentEditable = computed(() => editable.value && !documentMutationLocked.value);
const resolvedTheme = useResolvedEditorTheme(() => props.theme);
const resolvedMessages = computed(() => resolveEditorMessages(props.locale, props.messages));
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
  if (!documentEditable.value) return;
  dataSourcesOpen.value = true;
}

function closeDataSources(): void {
  dataSourcesOpen.value = false;
}

function setRuntimeDatasetSessionVariable(name: string, value: string): void {
  runtimeDatasetSessionVariables[name] = value;
}

function submitAgentRequest(message: string): void {
  void editorAgent.submit(message);
}

function respondToAgentClarification(answer: string): void {
  void editorAgent.respondToClarification(answer);
}

function approveAgentPlan(options: { readonly enhancedConfirmation?: boolean }): void {
  void editorAgent.approve(options);
}

useGlobalHotkeys({
  store,
  enabled: () => editable.value && props.hotkeys,
});

onBeforeUnmount(() => {
  disposeEditorOwner(store, owner);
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
        :document-mutation-locked="documentMutationLocked"
        :get-png-blob="getPngBlob"
        :zoom-by="zoomBy"
        :reset-view="resetView"
        :fit-to-world="fitToWorld"
        @open-data-sources="openDataSources"
      />

      <div class="flex min-h-0 flex-1 overflow-hidden">
        <MaterialPanel
          v-if="resolvedLayout === EditorLayout.FULL"
          class="hidden xl:block"
          :editable="documentEditable"
        />

        <main class="flex min-w-0 flex-1 flex-col">
          <div class="min-h-0 flex-1">
            <CanvasHost
              class="h-full w-full"
              :mode="props.mode"
              :binding-values="resolvedBindingValues"
              :document-mutation-locked="documentMutationLocked"
              @ready="onCanvasReady"
            />
          </div>
          <AgentDock
            v-if="agentEnabled && agentSnapshot"
            :snapshot="agentSnapshot"
            :messages="resolvedMessages.agent"
            @submit="submitAgentRequest"
            @respond="respondToAgentClarification"
            @approve="approveAgentPlan"
            @cancel="editorAgent.cancel"
            @reset="editorAgent.reset"
          />
        </main>

        <RightSidebar
          v-if="resolvedLayout === EditorLayout.FULL"
          class="hidden xl:block"
          :editable="documentEditable"
        />
      </div>

      <DataSourcesDrawer
        :open="dataSourcesOpen && documentEditable"
        :editable="documentEditable"
        :variables="runtimeDatasetVariables"
        :on-set-variable="setRuntimeDatasetSessionVariable"
        @close="closeDataSources"
      />
    </div>
  </div>
</template>
