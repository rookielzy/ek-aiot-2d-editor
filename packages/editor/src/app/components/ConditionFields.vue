<script setup lang="ts">
import type { ConditionRow } from "@ek-aiot/2d-editor-core";
import DataFieldPicker from "./panels/node/DataFieldPicker.vue";
import { Button } from "../../components/ui/button";
import { editorUiClassNames as ui } from "../editorUiClassNames";
defineProps<{ row: ConditionRow; refresh: () => void }>();
</script>
<template>
  <details open class="min-w-0 border-l pl-2">
    <summary class="cursor-pointer break-words">
      {{ row.title }} · <output :name="'result-' + row.path">{{ row.result }}</output
      ><span v-if="row.error" role="alert" class="text-red-600"> · {{ row.error }}</span>
    </summary>
    <DataFieldPicker
      v-if="row.select"
      editable
      :motion-slot="row.numeric ? 'parameter' : 'style'"
      :binding="row.binding"
      @change="row.select"
      @sample="refresh"
    />
    <label v-for="x in row.controls" :key="x.name" :class="ui.fieldLabel"
      >{{ x.label }}
      <select
        v-if="x.options"
        :class="ui.select"
        :name="x.name"
        :value="x.value"
        @change="x.change(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="o in x.options" :key="o.key" :value="o.key">{{ o.label }}</option>
      </select>
      <input
        v-else
        :class="ui.input"
        :name="x.name"
        :value="x.value"
        @input="x.change(($event.target as HTMLInputElement).value)"
      />
    </label>
    <div class="flex flex-wrap gap-1">
      <Button
        v-for="x in row.actions"
        :key="x.name"
        type="button"
        size="sm"
        variant="outline"
        :name="x.name"
        @click="x.run"
        >{{ x.label }}</Button
      >
    </div>
    <ConditionFields
      v-for="child in row.children"
      :key="child.path"
      :row="child"
      :refresh="refresh"
    />
  </details>
</template>
