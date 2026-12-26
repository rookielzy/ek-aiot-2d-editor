<script setup lang="ts">
import {
  emphasisKinds,
  emphasisFields,
  emphasisOptions,
  changeEmphasis,
} from "@ek-aiot/2d-editor-core";
import { computed } from "vue";
import type { NodeInstance } from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import IllustrationBlockedNotice from "./IllustrationBlockedNotice.vue";
const props = defineProps<{ node: NodeInstance; editable: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);
const rule = computed(() => props.node.motion?.emphasis);
const option = computed(() => rule.value && emphasisOptions(rule.value));
function change(key: string, event: Event) {
  const target = event.target;
  if (props.editable && (target instanceof HTMLInputElement || target instanceof HTMLSelectElement))
    store.setEmphasis(props.node.id, changeEmphasis(rule.value, key, target.value));
}
</script>
<template>
  <section :class="[ui.card, 'ek-property-stack']">
    <label class="flex items-center justify-between"
      >{{ labels.emphasis }}
      <select
        name="emphasis"
        :disabled="!editable"
        :value="rule?.kind ?? 'off'"
        @change="change('kind', $event)"
      >
        <option v-for="(label, key) in emphasisKinds" :key="key" :value="key">
          {{ labels[label] }}
        </option>
      </select></label
    >
    <template v-if="rule">
      <IllustrationBlockedNotice scope="emphasis" />
      <p class="text-xs">{{ labels.emphasisHint }}</p>
      <label v-if="option" class="flex items-center justify-between"
        >{{ labels[emphasisKinds[rule.kind]] }}
        <select :value="option.value" :disabled="!editable" @change="change(option.key, $event)">
          <option v-for="[key, label] in option.options" :key="key" :value="key">
            {{ labels[label] }}
          </option>
        </select></label
      >
      <label class="flex items-center justify-between"
        >{{ labels.color
        }}<input
          type="color"
          :disabled="!editable"
          :value="rule.color"
          @change="change('color', $event)"
      /></label>
      <label v-for="field in emphasisFields(rule)" :key="field.key" class="grid gap-1"
        >{{ labels[field.label] }} {{ field.value }}
        <input
          type="range"
          :name="field.key"
          :min="field.min"
          :max="field.max"
          :step="field.step"
          :value="field.value"
          :disabled="!editable"
          @change="change(field.key, $event)"
        />
      </label>
    </template>
  </section>
</template>
