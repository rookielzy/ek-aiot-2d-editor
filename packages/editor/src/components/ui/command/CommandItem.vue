<script setup lang="ts">
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  ref,
  useId,
  watch,
  type HTMLAttributes,
} from "vue";

import { cn } from "../utils";
import { commandContextKey, commandGroupContextKey } from "./context";

const props = withDefaults(
  defineProps<{
    value: string;
    label?: string;
    keywords?: readonly string[];
    disabled?: boolean;
    class?: HTMLAttributes["class"];
  }>(),
  {
    label: undefined,
    keywords: () => [],
    disabled: false,
    class: undefined,
  },
);

const emits = defineEmits<{
  (e: "select", value: string): void;
}>();

const itemId = `ek-command-item-${useId()}`;
const itemEl = ref<HTMLButtonElement | null>(null);
const cachedText = ref("");
const context = inject(commandContextKey);
const groupId = inject(commandGroupContextKey, null);

function syncCachedText(): void {
  const text = itemEl.value?.textContent?.trim();
  if (text !== undefined && text !== cachedText.value) {
    cachedText.value = text;
  }
}

const visible = computed(() => {
  if (!context) return true;
  return context.matches({
    value: props.value,
    text: props.label ?? cachedText.value,
    keywords: props.keywords,
  });
});

const isActive = computed(() => context?.activeId.value === itemId);

function emitSelect(): void {
  if (props.disabled) return;
  emits("select", props.value);
}

function getElement(): HTMLElement | null {
  return itemEl.value;
}

context?.registerItem({
  id: itemId,
  value: props.value,
  groupId,
  order: 0,
  disabled: props.disabled,
  visible: visible.value,
  onSelect: emitSelect,
  getElement,
});

onMounted(syncCachedText);
onUpdated(syncCachedText);

watch(
  [() => props.value, () => props.disabled, visible],
  ([nextValue, nextDisabled, nextVisible]) => {
    context?.updateItem(itemId, {
      value: nextValue,
      disabled: nextDisabled,
      visible: nextVisible,
    });
  },
);

onBeforeUnmount(() => {
  context?.unregisterItem(itemId);
});

function handleMouseEnter(): void {
  if (!props.disabled) {
    context?.setActiveId(itemId);
  }
}

function handleClick(): void {
  if (props.disabled) return;
  context?.selectItem(itemId);
}
</script>

<template>
  <button
    v-if="visible"
    :id="itemId"
    ref="itemEl"
    type="button"
    role="option"
    tabindex="-1"
    data-ek-ui-control=""
    :data-value="props.value"
    :data-highlighted="isActive ? 'true' : undefined"
    :data-disabled="props.disabled ? 'true' : undefined"
    :aria-selected="isActive ? 'true' : 'false'"
    :aria-disabled="props.disabled ? 'true' : undefined"
    :disabled="props.disabled"
    :class="cn('ek-ui-command-item', props.class)"
    @mouseenter="handleMouseEnter"
    @click="handleClick"
  >
    <slot />
  </button>
</template>
