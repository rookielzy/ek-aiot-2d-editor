<script setup lang="ts">
import type { PolicyRow, ROTATION_FEEDBACK_LABELS } from "@ek-aiot/2d-editor-core";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
defineProps<{
  rows: PolicyRow[];
  prefix?: string;
  labels: typeof ROTATION_FEEDBACK_LABELS.zh;
  change: (row: PolicyRow, choice: string, text?: string) => void;
}>();
</script>
<template>
  <details v-if="rows.length" class="ek-motion-advanced">
    <summary>{{ labels.fallback }}</summary>
    <div
      v-for="row in rows"
      :key="prefix ? prefix + '-' + row.reason : row.name"
      class="grid min-w-0 gap-1"
    >
      <label
        >{{ row.label
        }}<select
          :name="prefix ? prefix + '-' + row.reason : row.name"
          :class="ui.input"
          :value="row.choice"
          @change="change(row, ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="[key, label] in row.choices" :key="key" :value="key">
            {{ label }}
          </option>
        </select></label
      >
      <input
        v-if="row.choice === 'substitute'"
        :aria-label="row.label + ' · ' + labels.substitute"
        :name="(prefix ? prefix + '-' + row.reason : row.name) + '-value'"
        :class="ui.input"
        :value="row.text"
        @input="change(row, row.choice, ($event.target as HTMLInputElement).value)"
      />
    </div>
  </details>
</template>
