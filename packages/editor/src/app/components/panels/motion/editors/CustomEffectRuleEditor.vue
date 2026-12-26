<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { AlertCircle } from "@lucide/vue";
import {
  effectKey,
  motionEffects,
  observeMotionEffects,
  resolveEffect,
  type CustomEffect,
  type MotionEffect,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { Input } from "../../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../../components/ui/select";
import { Slider } from "../../../../../components/ui/slider";
import { Switch } from "../../../../../components/ui/switch";
import { useEditorScopedStore } from "../../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "../motionUiHelpers";

interface FieldDraftEntry {
  bound: boolean;
  value: string;
}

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
const mp = computed(() => runtime.messages.motionPanel);

const registeredEffects = shallowRef<readonly MotionEffect[]>(motionEffects());
let stopObservingEffects: (() => void) | null = null;

onMounted(() => {
  registeredEffects.value = motionEffects();
  stopObservingEffects = observeMotionEffects(() => {
    registeredEffects.value = motionEffects();
  });
});

onBeforeUnmount(() => {
  stopObservingEffects?.();
});

const saved = computed(() => props.node.motion?.custom);
const availableEffects = computed(() =>
  registeredEffects.value.filter((effect) => effect.targets.includes(props.node.type)),
);

const selectedKey = ref(saved.value ? effectKey(saved.value) : "");
const fieldDrafts = ref<Record<string, FieldDraftEntry>>({});
let lastCommittedKey = JSON.stringify(saved.value ?? null);

const selectedDef = computed(() =>
  availableEffects.value.find((effect) => effectKey(effect) === selectedKey.value),
);

function buildFieldDrafts(def: MotionEffect | undefined, rule: CustomEffect | undefined) {
  const next: Record<string, FieldDraftEntry> = {};
  if (!def) return next;
  const matched = rule && effectKey(rule) === effectKey(def) ? rule : undefined;
  for (const field of def.fields) {
    const prior = matched?.params[field.key];
    const isBound = Boolean(field.bindable && prior && typeof prior === "object");
    next[field.key] = {
      bound: isBound,
      value: isBound
        ? typeof prior === "object"
          ? prior.propertyId
          : ""
        : String(typeof prior === "number" ? prior : field.initial),
    };
  }
  return next;
}

function syncFromSaved(): void {
  selectedKey.value = saved.value ? effectKey(saved.value) : "";
  fieldDrafts.value = buildFieldDrafts(selectedDef.value, saved.value);
}

syncFromSaved();

watch([saved, registeredEffects], () => {
  const key = JSON.stringify(saved.value ?? null);
  if (key === lastCommittedKey) {
    // Still refresh field drafts if an extension just registered dynamically
    if (selectedDef.value && Object.keys(fieldDrafts.value).length === 0) {
      fieldDrafts.value = buildFieldDrafts(selectedDef.value, saved.value);
    }
    return;
  }
  lastCommittedKey = key;
  syncFromSaved();
});

const savedStatusError = computed(() => {
  const current = saved.value;
  if (!current || effectKey(current) !== selectedKey.value) return null;
  const resolved = resolveEffect(current, props.node.type, () => undefined);
  if (typeof resolved === "string" && resolved !== "waitingEffect") {
    return `${labels.value[resolved]} · ${selectedKey.value}`;
  }
  return null;
});

function isFieldInvalid(field: MotionEffect["fields"][number]): boolean {
  const entry = fieldDrafts.value[field.key];
  if (!entry) return true;
  if (entry.bound) {
    return !entry.value.trim() || entry.value.includes("\0");
  }
  const n = Number(entry.value);
  return !entry.value.trim() || !Number.isFinite(n) || n < field.min || n > field.max;
}

function commitIfValid(def: MotionEffect, drafts: Record<string, FieldDraftEntry>): void {
  if (!props.editable) return;
  const params: CustomEffect["params"] = {};
  for (const field of def.fields) {
    const entry = drafts[field.key];
    if (!entry) return;
    if (entry.bound) {
      const prop = entry.value.trim();
      if (!prop || prop.includes("\0")) return;
      params[field.key] = { propertyId: prop };
    } else {
      const n = Number(entry.value);
      if (!entry.value.trim() || !Number.isFinite(n) || n < field.min || n > field.max) return;
      params[field.key] = n;
    }
  }
  const nextRule: CustomEffect = { id: def.id, version: def.version, params };
  const key = JSON.stringify(nextRule);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  store.setCustomEffect(props.node.id, nextRule);
}

function handleSelectExtension(raw: unknown): void {
  if (!props.editable) return;
  const nextKey = decodeSelectValue(raw);
  if (!nextKey) {
    selectedKey.value = "";
    fieldDrafts.value = {};
    return;
  }
  selectedKey.value = nextKey;
  const def = availableEffects.value.find((effect) => effectKey(effect) === nextKey);
  const nextDrafts = buildFieldDrafts(def, saved.value);
  fieldDrafts.value = nextDrafts;
  if (def) commitIfValid(def, nextDrafts);
}

function toggleFieldBind(field: MotionEffect["fields"][number], bound: boolean): void {
  if (!props.editable || !selectedDef.value) return;
  const current = fieldDrafts.value[field.key];
  const prior =
    saved.value && effectKey(saved.value) === selectedKey.value
      ? saved.value.params[field.key]
      : undefined;
  const nextValue = bound
    ? typeof prior === "object"
      ? prior.propertyId
      : ""
    : String(typeof prior === "number" ? prior : field.initial);
  const nextDrafts = {
    ...fieldDrafts.value,
    [field.key]: { bound, value: current && current.bound === bound ? current.value : nextValue },
  };
  fieldDrafts.value = nextDrafts;
  commitIfValid(selectedDef.value, nextDrafts);
}

function updateFieldValueDraftOnly(field: MotionEffect["fields"][number], value: string): void {
  if (!props.editable || !selectedDef.value) return;
  const current = fieldDrafts.value[field.key] ?? { bound: false, value: "" };
  fieldDrafts.value = {
    ...fieldDrafts.value,
    [field.key]: { ...current, value },
  };
}

function updateFieldValue(field: MotionEffect["fields"][number], value: string): void {
  if (!props.editable || !selectedDef.value) return;
  const current = fieldDrafts.value[field.key] ?? { bound: false, value: "" };
  const nextDrafts = {
    ...fieldDrafts.value,
    [field.key]: { ...current, value },
  };
  fieldDrafts.value = nextDrafts;
  commitIfValid(selectedDef.value, nextDrafts);
}

function sliderNumeric(field: MotionEffect["fields"][number]): number {
  const raw = Number(fieldDrafts.value[field.key]?.value);
  if (!Number.isFinite(raw)) return field.initial;
  return Math.min(field.max, Math.max(field.min, raw));
}

function sliderStep(field: MotionEffect["fields"][number]): number {
  const span = field.max - field.min;
  if (span <= 2) return 0.05;
  if (span <= 20) return 0.5;
  return 1;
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
    <section class="ek-motion-section" data-testid="custom-effect-core-section">
      <div class="ek-motion-field">
        <label class="ek-motion-field-label" for="ek-custom-ext">
          {{ labels.customEffect }}
        </label>
        <Select
          :model-value="encodeSelectValue(selectedKey)"
          :disabled="!props.editable"
          @update:model-value="handleSelectExtension"
        >
          <SelectTrigger
            id="ek-custom-ext"
            size="sm"
            name="customEffect"
            data-testid="custom-effect-select"
            :aria-label="labels.customEffect"
          >
            <SelectValue :placeholder="mp.customNoneOption">{{
              selectedDef
                ? `${selectedDef.label} · ${effectKey(selectedDef)}`
                : selectedKey || mp.customNoneOption
            }}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem :value="EMPTY_SELECT_VALUE">{{ mp.customNoneOption }}</SelectItem>
            <SelectItem
              v-for="choice in availableEffects"
              :key="effectKey(choice)"
              :value="effectKey(choice)"
            >
              {{ choice.label }} · {{ effectKey(choice) }}
            </SelectItem>
            <SelectItem v-if="selectedKey && !selectedDef" :value="selectedKey">
              {{ selectedKey }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div
        v-if="savedStatusError"
        class="ek-motion-inline-alert"
        role="status"
        data-testid="custom-effect-status"
      >
        <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span class="break-words">{{ savedStatusError }}</span>
      </div>

      <p v-if="!availableEffects.length && !savedStatusError" :class="ui.helperText">
        {{ mp.customNoExtensionsHint }}
      </p>

      <template v-if="selectedDef">
        <div
          v-for="field in selectedDef.fields"
          :key="field.key"
          class="flex flex-col gap-1.5 rounded-md border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-2"
          :data-testid="'custom-field-' + field.key"
        >
          <div class="flex items-center justify-between gap-2">
            <label class="ek-motion-field-label" :for="'ek-custom-param-' + field.key">
              <span>{{ field.label }}</span>
              <span class="text-[10px] font-normal text-[var(--ek-text-muted)] tabular-nums">
                ({{ field.min }} – {{ field.max }})
              </span>
            </label>
            <div v-if="field.bindable" class="flex items-center gap-1.5">
              <span class="text-[10px] text-[var(--ek-text-muted)]">
                {{ fieldDrafts[field.key]?.bound ? mp.customBindField : mp.customStaticValue }}
              </span>
              <Switch
                size="sm"
                :model-value="Boolean(fieldDrafts[field.key]?.bound)"
                :disabled="!props.editable"
                :name="'bind-' + field.key"
                :data-testid="'custom-bind-' + field.key"
                :aria-label="`${labels.bindEffect} · ${field.label}`"
                @update:model-value="toggleFieldBind(field, $event)"
              />
            </div>
          </div>

          <Input
            v-if="fieldDrafts[field.key]?.bound"
            :id="'ek-custom-param-' + field.key"
            size="sm"
            type="text"
            :name="'custom-' + field.key"
            :data-testid="'custom-input-' + field.key"
            :disabled="!props.editable"
            :invalid="isFieldInvalid(field)"
            :placeholder="labels.parameterField"
            :model-value="fieldDrafts[field.key]?.value ?? ''"
            @update:model-value="updateFieldValue(field, $event)"
          />
          <div v-else class="ek-motion-slider-row">
            <Slider
              :model-value="[sliderNumeric(field)]"
              :min="field.min"
              :max="field.max"
              :step="sliderStep(field)"
              :disabled="!props.editable"
              :aria-label="field.label"
              :data-testid="'custom-slider-' + field.key"
              @update:model-value="
                if ($event?.length) updateFieldValueDraftOnly(field, String($event[0]!));
              "
              @value-commit="if ($event?.length) updateFieldValue(field, String($event[0]!));"
            />
            <Input
              :id="'ek-custom-param-' + field.key"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              class="w-20"
              :min="field.min"
              :max="field.max"
              :name="'custom-' + field.key"
              :data-testid="'custom-input-' + field.key"
              :disabled="!props.editable"
              :invalid="isFieldInvalid(field)"
              :model-value="fieldDrafts[field.key]?.value ?? ''"
              @update:model-value="updateFieldValue(field, $event)"
            />
          </div>
        </div>
      </template>
    </section>
  </MotionRuleDetailLayout>
</template>
