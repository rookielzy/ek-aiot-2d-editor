<script setup lang="ts">
import type { PolicyRow, ROTATION_FEEDBACK_LABELS } from "@ek-aiot/2d-editor-core";

import { Input } from "../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";

const DEFAULT_CHOICE = "__default__";

const props = withDefaults(
  defineProps<{
    rows: PolicyRow[];
    prefix?: string;
    editable?: boolean;
    labels: typeof ROTATION_FEEDBACK_LABELS.zh;
    change: (row: PolicyRow, choice: string, text?: string) => void;
  }>(),
  {
    prefix: undefined,
    editable: true,
  },
);

function fieldName(row: PolicyRow): string {
  return props.prefix ? `${props.prefix}-${row.reason}` : row.name;
}

function encodeChoice(choice: string): string {
  return choice === "" ? DEFAULT_CHOICE : choice;
}

function decodeChoice(value: unknown): string {
  const str = String(value ?? "");
  return str === DEFAULT_CHOICE ? "" : str;
}

function isSubstituteInvalid(row: PolicyRow): boolean {
  if (row.choice !== "substitute") return false;
  if (row.slot === "parameter") {
    return !row.text.trim() || !Number.isFinite(Number(row.text));
  }
  if (row.initial === "true" || row.initial === "false") {
    return row.text !== "true" && row.text !== "false";
  }
  if (row.initial !== "" && Number.isFinite(Number(row.initial))) {
    return !row.text.trim() || !Number.isFinite(Number(row.text));
  }
  return false;
}
</script>

<template>
  <section v-if="props.rows.length" class="flex min-w-0 flex-col gap-2" data-testid="policy-fields">
    <div class="ek-motion-section-title">{{ props.labels.fallback }}</div>
    <div class="ek-policy-grid">
      <div
        v-for="row in props.rows"
        :key="fieldName(row)"
        class="ek-motion-field"
        :data-testid="'policy-row-' + fieldName(row)"
      >
        <label class="ek-motion-field-label" :for="'ek-policy-' + fieldName(row)">
          <span class="truncate" :title="row.label">{{ row.label }}</span>
        </label>
        <Select
          :model-value="encodeChoice(row.choice)"
          :disabled="!props.editable"
          @update:model-value="props.change(row, decodeChoice($event))"
        >
          <SelectTrigger
            :id="'ek-policy-' + fieldName(row)"
            size="sm"
            :name="fieldName(row)"
            :data-focus-field="fieldName(row)"
            :data-testid="'policy-select-' + fieldName(row)"
            :aria-label="row.label"
          >
            <SelectValue>{{ row.choices.find(([k]) => k === row.choice)?.[1] ?? "" }}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="[key, label] in row.choices"
              :key="encodeChoice(key)"
              :value="encodeChoice(key)"
            >
              {{ label }}
            </SelectItem>
          </SelectContent>
        </Select>
        <Input
          v-if="row.choice === 'substitute'"
          size="sm"
          tabular-nums
          :disabled="!props.editable"
          :invalid="isSubstituteInvalid(row)"
          :aria-label="`${row.label} · ${props.labels.substitute}`"
          :name="fieldName(row) + '-value'"
          :data-testid="'policy-value-' + fieldName(row)"
          :model-value="row.text"
          @update:model-value="props.change(row, row.choice, $event)"
        />
      </div>
    </div>
  </section>
</template>
