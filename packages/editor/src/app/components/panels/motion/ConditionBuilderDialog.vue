<script setup lang="ts">
import { computed, ref } from "vue";
import {
  compileConditions,
  conditionForm,
  triggerForm,
  validTrigger,
  type ConditionDraft,
  type TemporalTrigger,
} from "@ek-aiot/2d-editor-core";
import { AlertTriangle, CheckCircle2 } from "@lucide/vue";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Input } from "../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { Separator } from "../../../../components/ui/separator";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import ConditionFields from "../../ConditionFields.vue";

const props = defineProps<{
  open: boolean;
  editable: boolean;
  conditions: ConditionDraft;
  trigger?: TemporalTrigger;
}>();

const emit = defineEmits<{
  "update:open": [open: boolean];
  "update:conditions": [draft: ConditionDraft];
  "update:trigger": [trigger: TemporalTrigger];
}>();

const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);

const sampleTick = ref(0);
function refreshSamples(): void {
  sampleTick.value += 1;
}

const rootRow = computed(() => {
  void sampleTick.value;
  return conditionForm(
    props.conditions,
    labels.value.conditionLocale,
    runtime.dataSources?.service,
    (next) => emit("update:conditions", next),
  );
});

const triggerState = computed(() =>
  triggerForm(props.conditions, props.trigger, labels.value.conditionLocale, (next) =>
    emit("update:trigger", next),
  ),
);

const triggerModeLabel = computed(
  () => triggerState.value?.options.find((o) => o.value === triggerState.value?.mode)?.label ?? "",
);

const compiled = computed(() => compileConditions(props.conditions));
const triggerValid = computed(() => {
  if (!compiled.value) return false;
  if (!props.trigger) return true;
  return validTrigger(props.trigger, compiled.value);
});
const allValid = computed(() => Boolean(compiled.value && triggerValid.value));
</script>

<template>
  <Dialog :open="props.open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="ek-motion-wide-dialog"
      data-testid="condition-builder-dialog"
      :close-label="mp.closeDialog"
      @keydown.stop
    >
      <DialogHeader>
        <DialogTitle class="flex flex-wrap items-center gap-2">
          <span>{{ mp.conditionDialogTitle }}</span>
          <Badge :variant="allValid ? 'live' : 'pending'" data-testid="condition-dialog-validity">
            {{ rootRow.result }}
          </Badge>
        </DialogTitle>
        <DialogDescription>{{ mp.conditionDialogDesc }}</DialogDescription>
      </DialogHeader>

      <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
        <ConditionFields :row="rootRow" :refresh="refreshSamples" :editable="props.editable" />

        <template v-if="triggerState">
          <Separator />
          <section class="ek-motion-section" data-testid="condition-trigger-section">
            <div class="ek-motion-section-title">{{ triggerState.title }}</div>
            <div class="ek-motion-grid-2">
              <div class="ek-motion-field">
                <label class="ek-motion-field-label" for="ek-trigger-mode">
                  {{ triggerState.title }}
                </label>
                <Select
                  :model-value="triggerState.mode"
                  :disabled="!props.editable"
                  @update:model-value="triggerState.select(String($event))"
                >
                  <SelectTrigger
                    id="ek-trigger-mode"
                    size="sm"
                    name="triggerMode"
                    data-testid="trigger-mode-select"
                    :aria-label="triggerState.title"
                  >
                    <SelectValue>{{ triggerModeLabel }}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      v-for="option in triggerState.options"
                      :key="option.value"
                      :value="option.value"
                    >
                      {{ option.label }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div v-for="field in triggerState.inputs" :key="field.key" class="ek-motion-field">
                <label class="ek-motion-field-label" :for="'ek-trigger-' + field.key">
                  {{ field.label }}
                </label>
                <Input
                  :id="'ek-trigger-' + field.key"
                  size="sm"
                  type="number"
                  step="any"
                  tabular-nums
                  :disabled="!props.editable"
                  :invalid="!triggerValid && field.value !== ''"
                  :name="field.key"
                  :data-testid="'trigger-input-' + field.key"
                  :aria-label="field.label"
                  :model-value="String(field.value)"
                  @update:model-value="field.input($event)"
                />
              </div>
            </div>
          </section>
        </template>
      </div>

      <DialogFooter class="justify-between">
        <div
          class="flex items-center gap-1.5 text-[11px]"
          :class="allValid ? 'text-[var(--ek-text-muted)]' : 'text-[var(--ek-warning)]'"
          role="status"
          data-testid="condition-sync-status"
        >
          <CheckCircle2 v-if="allValid" :size="13" class="shrink-0" aria-hidden="true" />
          <AlertTriangle v-else :size="13" class="shrink-0" aria-hidden="true" />
          <span>{{ allValid ? mp.syncActiveNotice : mp.syncPendingNotice }}</span>
        </div>
        <Button
          type="button"
          size="sm"
          data-testid="condition-dialog-close"
          @click="emit('update:open', false)"
        >
          {{ mp.closeDialog }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
