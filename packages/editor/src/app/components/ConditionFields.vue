<script setup lang="ts">
import type { ConditionRow } from "@ek-aiot/2d-editor-core";
import { AlertCircle } from "@lucide/vue";

import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import DataFieldPicker from "./panels/node/DataFieldPicker.vue";
import { decodeSelectValue, encodeSelectValue } from "./panels/motion/motionUiHelpers";

const props = withDefaults(
  defineProps<{
    row: ConditionRow;
    refresh: () => void;
    editable?: boolean;
    nested?: boolean;
  }>(),
  {
    editable: true,
    nested: false,
  },
);

function encodeOption(value: string): string {
  return encodeSelectValue(value);
}

function decodeOption(value: unknown): string {
  return decodeSelectValue(value);
}
</script>

<template>
  <article
    :class="['ek-condition-node', props.nested && 'ek-condition-node--nested']"
    :data-condition-path="props.row.path"
  >
    <header class="ek-condition-node-head">
      <div class="ek-condition-node-title">
        <span class="break-words">{{ props.row.title }}</span>
        <output
          v-if="props.row.result"
          class="ek-condition-node-output"
          :name="'result-' + props.row.path"
          :data-testid="'condition-result-' + props.row.path"
        >
          {{ props.row.result }}
        </output>
      </div>
      <div v-if="props.row.actions.length" class="flex flex-wrap items-center gap-1">
        <Button
          v-for="action in props.row.actions"
          :key="action.name"
          type="button"
          size="sm"
          variant="outline"
          :name="action.name"
          :data-testid="'condition-action-' + action.name"
          :disabled="!props.editable"
          @click="action.run"
        >
          {{ action.label }}
        </Button>
      </div>
    </header>

    <div v-if="props.row.error" class="ek-motion-inline-alert" role="alert">
      <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span class="break-words">{{ props.row.error }}</span>
    </div>

    <DataFieldPicker
      v-if="props.row.select"
      :editable="props.editable"
      :motion-slot="props.row.numeric ? 'parameter' : 'style'"
      :binding="props.row.binding"
      @change="props.row.select"
      @sample="props.refresh"
    />

    <div v-if="props.row.controls.length" class="ek-motion-grid-2">
      <div v-for="ctrl in props.row.controls" :key="ctrl.name" class="ek-motion-field">
        <label class="ek-motion-field-label" :for="'ek-cond-' + ctrl.name">
          <span class="truncate" :title="ctrl.label">{{ ctrl.label }}</span>
        </label>
        <Select
          v-if="ctrl.options"
          :model-value="encodeOption(ctrl.value)"
          :disabled="!props.editable"
          @update:model-value="ctrl.change(decodeOption($event))"
        >
          <SelectTrigger
            :id="'ek-cond-' + ctrl.name"
            size="sm"
            :name="ctrl.name"
            :data-testid="'condition-select-' + ctrl.name"
            :aria-label="ctrl.label"
          >
            <SelectValue>{{
              ctrl.options.find((o) => o.key === ctrl.value)?.label ?? ""
            }}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="option in ctrl.options"
              :key="encodeOption(option.key)"
              :value="encodeOption(option.key)"
            >
              {{ option.label }}
            </SelectItem>
          </SelectContent>
        </Select>
        <Input
          v-else
          :id="'ek-cond-' + ctrl.name"
          size="sm"
          tabular-nums
          :disabled="!props.editable"
          :name="ctrl.name"
          :data-testid="'condition-input-' + ctrl.name"
          :aria-label="ctrl.label"
          :model-value="ctrl.value"
          @update:model-value="ctrl.change($event)"
        />
      </div>
    </div>

    <div v-if="props.row.children?.length" class="flex flex-col gap-2">
      <ConditionFields
        v-for="child in props.row.children"
        :key="child.path"
        :row="child"
        :refresh="props.refresh"
        :editable="props.editable"
        nested
      />
    </div>
  </article>
</template>
