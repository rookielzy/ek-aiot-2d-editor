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
import DataSourcesDrawer from "./components/datasets/DataSourcesDrawer.vue";
import MaterialPanel from "./components/MaterialPanel.vue";
import RightSidebar from "./components/RightSidebar.vue";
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
        :get-png-blob="getPngBlob"
        :zoom-by="zoomBy"
        :reset-view="resetView"
        :fit-to-world="fitToWorld"
        @open-data-sources="openDataSources"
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
    </div>
  </div>
</template>
