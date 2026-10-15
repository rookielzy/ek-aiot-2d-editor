<script setup lang="ts">
import { computed, watch, ref, onScopeDispose } from "vue";
import {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetContent,
  SheetTitle,
} from "../../../components/ui/sheet";

import { collectRequiredBindingKeys } from "../../../runtime/requiredBindingKeys";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { useRuntimeDatasetDrafts } from "../../composables/useRuntimeDatasetDrafts";
import { useRuntimeDatasetTestSession } from "../../composables/useRuntimeDatasetTestSession";
import DatasetList from "./DatasetList.vue";
import DatasetMappingForm from "./DatasetMappingForm.vue";
import DatasetRequestForm from "./DatasetRequestForm.vue";
import DatasetTestPreview from "./DatasetTestPreview.vue";
import type { RuntimeDatasetVariableValues } from "@ek-aiot/2d-editor-core";
import type { BindingValues } from "../../../types/runtime";

const props = defineProps<{
  open: boolean;
  editable: boolean;
  variables: RuntimeDatasetVariableValues;
  onSetVariable: (name: string, value: string) => void;
  onObservedBindingValuesChange: (values: BindingValues) => void;
}>();

const emit = defineEmits<{
  close: [];
  restoreFocus: [];
}>();

const closeButton = ref<HTMLButtonElement>();
const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.dataSources);
const datasets = computed(() => store.runtimeDatasets);
const enabled = computed(() => props.editable && props.open);
const requiredKeys = computed(() => collectRequiredBindingKeys(store.exportDocument()));

const drafts = useRuntimeDatasetDrafts({
  datasets,
  enabled,
  addDataset: (params) => store.addRuntimeHttpDataset(params),
  patchDataset: (dataset) => store.patchRuntimeHttpDataset({ dataset }),
  duplicateDataset: (params) => store.duplicateRuntimeHttpDataset(params),
  removeDataset: (datasetId) => store.removeRuntimeHttpDataset({ datasetId }),
  setDatasetEnabled: (params) => store.setRuntimeHttpDatasetEnabled(params),
  reorderDataset: (params) => store.reorderRuntimeHttpDataset(params),
  resolveFreshDatasets: () => store.runtimeDatasets,
});

const testSession = useRuntimeDatasetTestSession({
  datasets,
  requiredKeys,
  variables: computed(() => props.variables),
  setVariable: props.onSetVariable,
});

const selectedDataset = computed(() => drafts.selectedDataset.value);
const selectedDraft = computed(() => drafts.selectedDraft.value);
const selectedIndex = computed(() =>
  datasets.value.findIndex((dataset) => dataset.id === drafts.selectedDatasetId.value),
);

function cancelBeforeDiscreteAction(event: PointerEvent): void {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('button, select, input[type="checkbox"]')) drafts.cancelActiveDraft();
}

function cancelBeforeOverlayDismiss(event: PointerEvent): void {
  if (event.target === event.currentTarget) drafts.cancelActiveDraft();
}
const testVariables = computed(() => testSession.variables.value);
const selectedResult = computed(() => {
  const id = drafts.selectedDatasetId.value;
  return id ? (testSession.resultByDatasetId[id] ?? null) : null;
});
const conflictKeysByDatasetId = computed<Record<string, string[]>>(() => {
  const out: Record<string, string[]> = {};
  for (const conflict of testSession.conflicts.value) {
    for (const datasetId of conflict.datasetIds) {
      const list = out[datasetId] ?? [];
      list.push(conflict.key);
      out[datasetId] = list;
    }
  }
  return out;
});
const testStatusByDatasetId = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {};
  for (const dataset of datasets.value) {
    out[dataset.id] = testSession.resultByDatasetId[dataset.id]?.status ?? "idle";
  }
  return out;
});
const selectedPlaceholders = computed(() => {
  const id = drafts.selectedDatasetId.value;
  if (!id) return [];
  return testSession.placeholderNamesByDatasetId.value[id] ?? [];
});

async function testSelectedDataset(): Promise<void> {
  const dataset = selectedDataset.value;
  if (!dataset) return;
  await testSession.testDataset(dataset);
}

function clearSelectedResult(): void {
  const id = drafts.selectedDatasetId.value;
  if (!id) return;
  testSession.clearResult(id);
}

watch(
  () => drafts.selectedDatasetId.value,
  (id) => {
    testSession.cancelPendingTests();
    testSession.activeDatasetId.value = id;
  },
  { immediate: true, flush: "sync" },
);
watch(
  () => props.open,
  () => testSession.cancelPendingTests(),
  { flush: "sync" },
);
// Successful edit-time test responses become observed binding candidates for the pickers.
watch(
  () => testSession.mergedValues.value,
  (values) => props.onObservedBindingValuesChange(values),
  { immediate: true, flush: "sync" },
);
onScopeDispose(() => props.onObservedBindingValuesChange({}));
</script>

<template>
  <Sheet
    :open="open"
    @update:open="
      (value) => {
        if (!value) emit('close');
      }
    "
  >
    <SheetPortal>
      <div
        v-if="open"
        class="ek-editor"
        :style="[uiRuntime.cssVars, { display: 'contents' }]"
        :data-ek-theme="uiRuntime.resolvedTheme"
      >
        <SheetOverlay
          class="fixed inset-0 z-50 flex justify-end bg-black/25"
          @pointerdown.capture="cancelBeforeOverlayDismiss"
        >
          <SheetContent
            aria-modal="true"
            :aria-describedby="undefined"
            class="flex h-full w-full max-w-5xl flex-col border-l border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-xs text-[var(--ek-text-primary)] shadow-2xl"
            :style="uiRuntime.cssVars"
            @open-auto-focus="
              (event) => {
                event.preventDefault();
                closeButton?.focus();
              }
            "
            @close-auto-focus="
              (event) => {
                event.preventDefault();
                emit('restoreFocus');
              }
            "
            @escape-key-down="
              (event) => {
                if (!event.defaultPrevented && drafts.cancelActiveDraft()) event.preventDefault();
              }
            "
            @pointerdown.capture="cancelBeforeDiscreteAction"
            @pointer-down-outside="drafts.cancelActiveDraft()"
          >
            <header
              class="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ek-panel-border)] px-3"
            >
              <div class="flex min-w-0 items-center gap-3">
                <SheetTitle :class="ui.sectionTitle">{{ messages.title }}</SheetTitle>
                <div class="truncate text-[11px] text-[var(--ek-text-muted)]">
                  {{ datasets.length }} · {{ messages.outputKeys }}
                  {{ Object.keys(testSession.mergedValues.value).length }}
                </div>
              </div>
              <button
                ref="closeButton"
                type="button"
                :class="ui.buttonSecondaryToolbar"
                @click="emit('close')"
              >
                {{ messages.close }}
              </button>
            </header>

            <div class="flex min-h-0 flex-1 flex-col md:flex-row">
              <DatasetList
                :datasets="datasets"
                :selected-dataset-id="drafts.selectedDatasetId.value"
                :conflict-keys-by-dataset-id="conflictKeysByDatasetId"
                :test-status-by-dataset-id="testStatusByDatasetId"
                :editable="editable"
                :on-select="drafts.selectDataset"
                :on-add="drafts.addDataset"
                :on-set-enabled="drafts.setDatasetEnabled"
              />

              <main class="min-h-0 min-w-0 flex-1 overflow-auto p-3">
                <div v-if="!selectedDraft" :class="[ui.card, ui.helperText]">
                  {{ messages.empty }}
                </div>

                <div v-else class="space-y-3">
                  <section :class="ui.card">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <label class="block min-w-0 flex-1 basis-64">
                        <div :class="ui.fieldLabel">{{ messages.name }}</div>
                        <input
                          :class="ui.input"
                          type="text"
                          :disabled="!editable"
                          :value="selectedDraft.name"
                          @focus="drafts.onFocus('name')"
                          @input="
                            drafts.setField('name', ($event.target as HTMLInputElement).value)
                          "
                          @blur="drafts.onBlur"
                          @keydown="drafts.onKeydown"
                        />
                      </label>

                      <div class="flex flex-wrap gap-2 pt-5">
                        <button
                          type="button"
                          :class="ui.buttonSecondary"
                          :disabled="!editable || selectedIndex <= 0"
                          @click="drafts.moveSelectedDataset(-1)"
                        >
                          {{ messages.moveUp }}
                        </button>
                        <button
                          type="button"
                          :class="ui.buttonSecondary"
                          :disabled="!editable || selectedIndex >= datasets.length - 1"
                          @click="drafts.moveSelectedDataset(1)"
                        >
                          {{ messages.moveDown }}
                        </button>
                        <button
                          type="button"
                          :class="ui.buttonSecondary"
                          :disabled="!editable"
                          @click="drafts.duplicateSelectedDataset(' Copy')"
                        >
                          {{ messages.duplicate }}
                        </button>
                        <button
                          type="button"
                          :class="[
                            ui.buttonDangerText,
                            'rounded border-0 bg-transparent px-2 py-1',
                          ]"
                          :disabled="!editable"
                          @click="drafts.removeSelectedDataset"
                        >
                          {{ messages.remove }}
                        </button>
                      </div>
                    </div>
                  </section>

                  <DatasetRequestForm
                    :draft="selectedDraft"
                    :editable="editable"
                    :on-set-field="drafts.setField"
                    :on-set-entry-field="drafts.setEntryField"
                    :on-add-entry="drafts.addEntry"
                    :on-remove-entry="drafts.removeEntry"
                    :on-focus="drafts.onFocus"
                    :on-blur="drafts.onBlur"
                    :on-keydown="drafts.onKeydown"
                  />

                  <DatasetMappingForm
                    :draft="selectedDraft"
                    :editable="editable"
                    :on-set-field="drafts.setField"
                    :on-focus="drafts.onFocus"
                    :on-blur="drafts.onBlur"
                    :on-keydown="drafts.onKeydown"
                  />

                  <DatasetTestPreview
                    :result="selectedResult"
                    :variables="testVariables"
                    :placeholder-names="selectedPlaceholders"
                    :required-keys="requiredKeys"
                    :merged-values="testSession.mergedValues.value"
                    :conflicts="testSession.conflicts.value"
                    :editable="editable"
                    :on-set-variable="testSession.setVariable"
                    :on-test="testSelectedDataset"
                    :on-clear-result="clearSelectedResult"
                  />
                </div>
              </main>
            </div>
          </SheetContent>
        </SheetOverlay>
      </div>
    </SheetPortal>
  </Sheet>
</template>
