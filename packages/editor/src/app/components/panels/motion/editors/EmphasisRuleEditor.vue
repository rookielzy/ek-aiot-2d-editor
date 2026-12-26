<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  changeEmphasis,
  emphasisFields,
  emphasisKinds,
  emphasisOptions,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { ColorSwatchInput } from "../../../../../components/ui/color-swatch-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../../components/ui/select";
import { Slider } from "../../../../../components/ui/slider";
import { useEditorScopedStore } from "../../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import IllustrationBlockedNotice from "../../node/IllustrationBlockedNotice.vue";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

const ACTIVE_EMPHASIS_KINDS = ["glow", "blink", "shake"] as const;

const props = defineProps<{
  node: NodeInstance;
  detail: MotionRuleDetailMeta;
  editable: boolean;
  previewing: boolean;
  previewRate: MotionPreviewRate;
  focusField?: string;
}>();

const emit = defineEmits<{
  back: [];
  toggle: [enabled: boolean];
  delete: [];
  bindDevice: [];
  togglePreview: [];
  "update:previewRate": [rate: MotionPreviewRate];
  focusFieldHandled: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);

const rule = computed(() => props.node.motion?.emphasis);
const subOption = computed(() => (rule.value ? emphasisOptions(rule.value) : null));
const subOptionLabel = computed(() => {
  const opt = subOption.value;
  if (!opt) return "";
  const matched = opt.options.find(([k]) => k === opt.value);
  return matched ? labels.value[matched[1]] : "";
});
const sliderFields = computed(() => (rule.value ? emphasisFields(rule.value) : []));
const draggingValues = ref<Record<string, number>>({});

watch(rule, () => {
  draggingValues.value = {};
});

function displaySliderValue(field: { key: string; value: number }): number {
  return draggingValues.value[field.key] ?? field.value;
}

function handleSliderDrag(key: string, values: number[] | undefined): void {
  if (!props.editable || !values?.length) return;
  draggingValues.value = { ...draggingValues.value, [key]: values[0]! };
}

function handleSliderCommit(key: string, values: number[] | undefined): void {
  if (!props.editable || !values?.length) return;
  const next = { ...draggingValues.value };
  delete next[key];
  draggingValues.value = next;
  updateEmphasis(key, String(values[0]!));
}

function updateEmphasis(key: string, value: string): void {
  if (!props.editable || !rule.value) return;
  const next = changeEmphasis(rule.value, key, value);
  if (next) {
    store.setEmphasis(
      props.node.id,
      rule.value.enabled === false ? { ...next, enabled: false } : next,
    );
  }
}
</script>

<template>
  <MotionRuleDetailLayout
    :detail="props.detail"
    :editable="props.editable"
    :previewing="props.previewing"
    :preview-rate="props.previewRate"
    :show-sample-input="false"
    :focus-field="props.focusField"
    @back="emit('back')"
    @toggle="emit('toggle', $event)"
    @delete="emit('delete')"
    @bind-device="emit('bindDevice')"
    @toggle-preview="emit('togglePreview')"
    @update:preview-rate="emit('update:previewRate', $event)"
    @focus-field-handled="emit('focusFieldHandled')"
  >
    <template v-if="rule">
      <IllustrationBlockedNotice scope="emphasis" />

      <section class="ek-motion-section" data-testid="emphasis-core-section">
        <p :class="ui.helperText">{{ labels.emphasisHint }}</p>

        <div class="ek-motion-grid-2">
          <div class="ek-motion-field" :class="!subOption ? 'col-span-2' : ''">
            <label class="ek-motion-field-label" for="ek-emphasis-kind">{{
              labels.emphasis
            }}</label>
            <Select
              :model-value="rule.kind"
              :disabled="!props.editable"
              @update:model-value="updateEmphasis('kind', String($event))"
            >
              <SelectTrigger
                id="ek-emphasis-kind"
                size="sm"
                name="emphasis"
                data-testid="emphasis-kind-select"
                :aria-label="labels.emphasis"
              >
                <SelectValue>{{ labels[emphasisKinds[rule.kind]] }}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="kind in ACTIVE_EMPHASIS_KINDS" :key="kind" :value="kind">
                  {{ labels[emphasisKinds[kind]] }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div v-if="subOption" class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-emphasis-sub">
              {{ labels[emphasisKinds[rule.kind]] }}
            </label>
            <Select
              :model-value="subOption.value"
              :disabled="!props.editable"
              @update:model-value="updateEmphasis(subOption.key, String($event))"
            >
              <SelectTrigger
                id="ek-emphasis-sub"
                size="sm"
                data-testid="emphasis-sub-select"
                :aria-label="labels[emphasisKinds[rule.kind]]"
              >
                <SelectValue>{{ subOptionLabel }}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="[key, labelKey] in subOption.options" :key="key" :value="key">
                  {{ labels[labelKey] }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div class="ek-motion-field">
          <span class="ek-motion-field-label">{{ labels.color }}</span>
          <ColorSwatchInput
            size="sm"
            :model-value="rule.color"
            :disabled="!props.editable"
            :aria-label="labels.color"
            data-testid="emphasis-color-input"
            @update:model-value="updateEmphasis('color', $event)"
          />
        </div>

        <div v-for="field in sliderFields" :key="field.key" class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels[field.label] }}</span>
            <span class="tabular-nums">{{ displaySliderValue(field) }}</span>
          </div>
          <Slider
            :model-value="[displaySliderValue(field)]"
            :min="field.min"
            :max="field.max"
            :step="field.step"
            :disabled="!props.editable"
            :aria-label="labels[field.label]"
            :data-testid="'emphasis-slider-' + field.key"
            @update:model-value="handleSliderDrag(field.key, $event)"
            @value-commit="handleSliderCommit(field.key, $event)"
          />
        </div>
      </section>
    </template>
  </MotionRuleDetailLayout>
</template>
