<script setup lang="ts">
import { computed, useSlots, type HTMLAttributes } from "vue";

import { cn } from "../utils";

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<{
    modelValue?: string | number;
    defaultValue?: string | number;
    size?: "sm" | "default";
    tabularNums?: boolean;
    invalid?: boolean;
    disabled?: boolean;
    class?: HTMLAttributes["class"];
    inputClass?: HTMLAttributes["class"];
  }>(),
  {
    modelValue: undefined,
    defaultValue: undefined,
    size: "default",
    tabularNums: false,
    invalid: false,
    disabled: false,
    class: undefined,
    inputClass: undefined,
  },
);

const emits = defineEmits<{
  (e: "update:modelValue", value: string): void;
}>();

const slots = useSlots();
const hasAffix = computed(() => Boolean(slots.prefix || slots.suffix));

function handleInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  emits("update:modelValue", target.value);
}
</script>

<template>
  <div
    v-if="hasAffix"
    :data-disabled="props.disabled ? 'true' : undefined"
    :class="
      cn(
        'ek-ui-input-group',
        props.size === 'sm' && 'ek-ui-input-group--sm',
        props.invalid && 'ek-ui-input-group--invalid',
        props.class,
      )
    "
  >
    <span v-if="$slots.prefix" class="ek-ui-input-affix ek-ui-input-affix--prefix">
      <slot name="prefix" />
    </span>
    <input
      v-bind="$attrs"
      data-ek-ui-control=""
      :value="props.modelValue !== undefined ? props.modelValue : props.defaultValue"
      :disabled="props.disabled"
      :aria-invalid="props.invalid ? 'true' : undefined"
      :class="
        cn(
          'ek-ui-input-group-control',
          props.tabularNums && 'ek-ui-input--tabular',
          props.inputClass,
        )
      "
      @input="handleInput"
    />
    <span v-if="$slots.suffix" class="ek-ui-input-affix ek-ui-input-affix--suffix">
      <slot name="suffix" />
    </span>
  </div>
  <input
    v-else
    v-bind="$attrs"
    data-ek-ui-control=""
    :value="props.modelValue !== undefined ? props.modelValue : props.defaultValue"
    :disabled="props.disabled"
    :aria-invalid="props.invalid ? 'true' : undefined"
    :class="
      cn(
        'ek-ui-input',
        props.size === 'sm' && 'ek-ui-input--sm',
        props.tabularNums && 'ek-ui-input--tabular',
        props.invalid && 'ek-ui-input--invalid',
        props.class,
        props.inputClass,
      )
    "
    @input="handleInput"
  />
</template>
