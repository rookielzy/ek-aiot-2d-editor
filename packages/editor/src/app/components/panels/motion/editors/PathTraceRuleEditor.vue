<script setup lang="ts">
import { computed } from "vue";
import {
  defaultTrace,
  pathFields,
  pathValue,
  type NodeInstance,
  type PathTrace,
} from "@ek-aiot/2d-editor-core";

import { ColorSwatchInput } from "../../../../../components/ui/color-swatch-input";
import { Input } from "../../../../../components/ui/input";
import { Slider } from "../../../../../components/ui/slider";
import { Switch } from "../../../../../components/ui/switch";
import { useEditorScopedStore } from "../../../../../stores/editorStoreContext";
import { useControlDraftSession } from "../../../../composables/useControlDraftSession";
import { editorUiClassNames as ui } from "../../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import IllustrationBlockedNotice from "../../node/IllustrationBlockedNotice.vue";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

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

const rule = computed(() => props.node.motion?.trace ?? defaultTrace);
const canEdit = computed(() => props.editable && Boolean(props.node.motion?.trace));

function updateTrace(patch: Partial<PathTrace>) {
  if (!canEdit.value) return { status: "no-op" as const };
  return store.setTrace(props.node.id, { ...rule.value, ...patch });
}

const fields = computed(() => pathFields(rule.value));
const drafts = pathFields(defaultTrace).map(({ key }, index) => {
  const field = computed(() => fields.value[index]!);
  const draft = useControlDraftSession({
    targetKey: computed(() => `node:${props.node.id}`),
    fieldKey: `trace.${key}`,
    enabled: canEdit,
    canonicalValue: computed(() => String(field.value.value)),
    commit(raw) {
      const n = pathValue(field.value, raw);
      return n === null ? { status: "no-op" as const } : updateTrace({ [key]: n });
    },
  });
  return { key, field, draft };
});

function fieldUnit(key: string): string {
  return key === "width" ? "px" : "%";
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
    <template v-if="props.node.motion?.trace">
      <IllustrationBlockedNotice scope="trace" />

      <section class="ek-motion-section" data-testid="trace-core-section">
        <p :class="ui.helperText">{{ labels.traceHint }}</p>

        <div class="ek-motion-field">
          <span class="ek-motion-field-label">{{ labels.color }}</span>
          <ColorSwatchInput
            size="sm"
            :model-value="rule.color"
            :disabled="!canEdit"
            :aria-label="labels.color"
            data-testid="trace-color-input"
            @update:model-value="updateTrace({ color: $event })"
          />
        </div>

        <div class="ek-motion-row-toggle">
          <span class="ek-motion-row-toggle-label">{{ labels.flowReverse }}</span>
          <Switch
            size="sm"
            :model-value="rule.reverse"
            :disabled="!canEdit"
            :aria-label="labels.flowReverse"
            data-testid="trace-reverse-switch"
            @update:model-value="updateTrace({ reverse: $event })"
          />
        </div>

        <div v-for="{ key, field, draft } in drafts" :key="key" class="ek-motion-field">
          <div class="ek-motion-field-label">
            <label :for="'ek-trace-' + key">{{ labels[key] }}</label>
            <span class="tabular-nums">{{ draft.value.value }} {{ fieldUnit(key) }}</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[
                Number.isFinite(Number(draft.value.value))
                  ? Number(draft.value.value)
                  : field.value.value,
              ]"
              :min="field.value.min"
              :max="field.value.max"
              :step="1"
              :disabled="!canEdit"
              :aria-label="labels[key]"
              :data-testid="'trace-slider-' + key"
              @update:model-value="if ($event?.length) draft.onInput(String($event[0]!));"
              @value-commit="if ($event?.length) updateTrace({ [key]: $event[0]! });"
            />
            <Input
              :id="'ek-trace-' + key"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              class="w-20"
              :min="field.value.min"
              :max="field.value.max"
              :disabled="!canEdit"
              :invalid="pathValue(field.value, draft.value.value) === null"
              :name="'trace-' + key"
              :data-testid="'trace-input-' + key"
              :model-value="draft.value.value"
              @update:model-value="draft.onInput($event)"
              @blur="draft.onBlur"
              @keydown="draft.onKeydown"
            >
              <template #suffix>{{ fieldUnit(key) }}</template>
            </Input>
          </div>
        </div>
      </section>
    </template>
  </MotionRuleDetailLayout>
</template>
