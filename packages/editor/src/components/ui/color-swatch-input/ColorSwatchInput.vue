<script setup lang="ts">
import { computed, ref, watch, type HTMLAttributes } from "vue";

import { Popover, PopoverContent, PopoverTrigger } from "../popover";
import { cn } from "../utils";
import { INDUSTRIAL_COLOR_PRESETS, normalizeHexColor, type IndustrialColorPreset } from "./presets";

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    presets?: readonly IndustrialColorPreset[];
    size?: "sm" | "default";
    disabled?: boolean;
    id?: string;
    ariaLabel?: string;
    swatchLabel?: string;
    paletteTitle?: string;
    placeholder?: string;
    class?: HTMLAttributes["class"];
  }>(),
  {
    modelValue: "",
    presets: () => INDUSTRIAL_COLOR_PRESETS,
    size: "default",
    disabled: false,
    id: undefined,
    ariaLabel: "颜色值",
    swatchLabel: "选择颜色",
    paletteTitle: "工业状态色板",
    placeholder: "#000000",
    class: undefined,
  },
);

const emits = defineEmits<{
  (e: "update:modelValue", value: string): void;
  (e: "commit", value: string): void;
}>();

const open = ref(false);
const draft = ref(props.modelValue);
const invalid = ref(false);
const lastCommitted = ref<string | null>(normalizeHexColor(props.modelValue));

watch(
  () => props.modelValue,
  (next) => {
    const normalizedNext = normalizeHexColor(next);
    const normalizedDraft = normalizeHexColor(draft.value);
    if (normalizedNext !== normalizedDraft) {
      draft.value = next;
      invalid.value = false;
      lastCommitted.value = normalizedNext;
    }
  },
);

const normalizedCurrent = computed(() => normalizeHexColor(props.modelValue));

function handleInput(event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  draft.value = value;
  const normalized = normalizeHexColor(value);
  if (normalized) {
    invalid.value = false;
    if (normalized !== normalizedCurrent.value) {
      emits("update:modelValue", normalized);
    }
  } else {
    invalid.value = true;
  }
}

function commitDraft(): void {
  const normalized = normalizeHexColor(draft.value);
  if (!normalized) {
    invalid.value = true;
    return;
  }
  draft.value = normalized;
  invalid.value = false;
  if (normalized !== normalizedCurrent.value) {
    emits("update:modelValue", normalized);
  }
  if (normalized !== lastCommitted.value) {
    lastCommitted.value = normalized;
    emits("commit", normalized);
  }
}

function handleKeyDown(event: KeyboardEvent): void {
  if (event.key === "Enter") {
    event.preventDefault();
    commitDraft();
  } else if (event.key === "Escape") {
    event.preventDefault();
    draft.value = props.modelValue;
    invalid.value = false;
  }
}

function selectPreset(hex: string): void {
  if (props.disabled) return;
  const normalized = normalizeHexColor(hex);
  if (!normalized) return;
  draft.value = normalized;
  invalid.value = false;
  if (normalized !== normalizedCurrent.value) {
    emits("update:modelValue", normalized);
  }
  if (normalized !== lastCommitted.value) {
    lastCommitted.value = normalized;
    emits("commit", normalized);
  }
  open.value = false;
}
</script>

<template>
  <div
    :data-disabled="props.disabled ? 'true' : undefined"
    :class="
      cn(
        'ek-ui-color-input-root',
        props.size === 'sm' && 'ek-ui-color-input-root--sm',
        invalid && 'ek-ui-color-input-root--invalid',
        props.class,
      )
    "
  >
    <Popover v-model:open="open">
      <PopoverTrigger as-child>
        <button
          type="button"
          class="ek-ui-color-trigger"
          data-ek-ui-control=""
          :disabled="props.disabled"
          :aria-label="props.swatchLabel"
        >
          <span
            class="ek-ui-color-trigger-fill"
            :style="{ backgroundColor: normalizedCurrent ?? 'transparent' }"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" class="ek-ui-color-popover">
        <div class="ek-ui-color-popover-title">{{ props.paletteTitle }}</div>
        <div class="ek-ui-color-grid">
          <button
            v-for="preset in props.presets"
            :key="preset.value"
            type="button"
            class="ek-ui-color-swatch"
            data-ek-ui-control=""
            :data-color="preset.value"
            :aria-label="preset.label"
            :aria-pressed="normalizedCurrent === preset.value ? 'true' : 'false'"
            :disabled="props.disabled"
            :style="{ backgroundColor: preset.value }"
            @click="selectPreset(preset.value)"
          />
        </div>
      </PopoverContent>
    </Popover>
    <input
      :id="props.id"
      type="text"
      spellcheck="false"
      maxlength="7"
      data-ek-ui-control=""
      class="ek-ui-color-hex-input"
      :value="draft"
      :disabled="props.disabled"
      :placeholder="props.placeholder"
      :aria-label="props.ariaLabel"
      :aria-invalid="invalid ? 'true' : undefined"
      @input="handleInput"
      @blur="commitDraft"
      @keydown="handleKeyDown"
    />
  </div>
</template>
