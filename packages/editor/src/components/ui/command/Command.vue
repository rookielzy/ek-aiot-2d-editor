<script setup lang="ts">
import { computed, nextTick, provide, ref, useId, watch, type HTMLAttributes } from "vue";

import { cn } from "../utils";
import {
  commandContextKey,
  defaultCommandFilter,
  type CommandFilterFn,
  type CommandFilterItem,
  type RegisteredCommandItem,
} from "./context";

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    filter?: CommandFilterFn;
    class?: HTMLAttributes["class"];
  }>(),
  {
    modelValue: undefined,
    filter: undefined,
    class: undefined,
  },
);

const emits = defineEmits<{
  (e: "update:modelValue", value: string): void;
  (e: "escape"): void;
}>();

const internalSearch = ref(props.modelValue ?? "");
watch(
  () => props.modelValue,
  (next) => {
    if (next !== undefined && next !== internalSearch.value) {
      internalSearch.value = next;
    }
  },
);

const search = computed({
  get: () => (props.modelValue !== undefined ? props.modelValue : internalSearch.value),
  set: (value: string) => {
    internalSearch.value = value;
    emits("update:modelValue", value);
  },
});

const listId = `ek-command-list-${useId()}`;
const items = ref<RegisteredCommandItem[]>([]);
const activeId = ref<string | null>(null);
let nextOrder = 0;

function compareItems(a: RegisteredCommandItem, b: RegisteredCommandItem): number {
  const elA = a.getElement();
  const elB = b.getElement();
  if (elA && elB && elA !== elB) {
    const pos = elA.compareDocumentPosition(elB);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
  }
  return a.order - b.order;
}

const enabledVisibleItems = computed(() =>
  items.value.filter((item) => item.visible && !item.disabled).sort(compareItems),
);

function syncActiveItem(): void {
  const candidates = enabledVisibleItems.value;
  if (candidates.length === 0) {
    activeId.value = null;
    return;
  }
  if (!candidates.some((item) => item.id === activeId.value)) {
    activeId.value = candidates[0]!.id;
  }
}

watch(enabledVisibleItems, syncActiveItem, { immediate: true });

function matches(item: CommandFilterItem): boolean {
  const fn = props.filter ?? defaultCommandFilter;
  return fn(item, search.value);
}

function registerItem(item: Omit<RegisteredCommandItem, "order">): void {
  const existingIndex = items.value.findIndex((entry) => entry.id === item.id);
  const entry: RegisteredCommandItem = { ...item, order: nextOrder++ };
  if (existingIndex >= 0) {
    const next = [...items.value];
    next[existingIndex] = { ...entry, order: items.value[existingIndex]!.order };
    items.value = next;
  } else {
    items.value = [...items.value, entry];
  }
}

function updateItem(id: string, patch: Partial<Omit<RegisteredCommandItem, "id" | "order">>): void {
  const index = items.value.findIndex((entry) => entry.id === id);
  if (index < 0) return;
  const current = items.value[index]!;
  if (
    (patch.value === undefined || patch.value === current.value) &&
    (patch.groupId === undefined || patch.groupId === current.groupId) &&
    (patch.disabled === undefined || patch.disabled === current.disabled) &&
    (patch.visible === undefined || patch.visible === current.visible) &&
    (patch.onSelect === undefined || patch.onSelect === current.onSelect) &&
    (patch.getElement === undefined || patch.getElement === current.getElement)
  ) {
    return;
  }
  const next = [...items.value];
  next[index] = { ...current, ...patch };
  items.value = next;
}

function unregisterItem(id: string): void {
  items.value = items.value.filter((entry) => entry.id !== id);
}

function selectItem(id: string): void {
  const target = items.value.find((item) => item.id === id && item.visible && !item.disabled);
  if (!target) return;
  activeId.value = target.id;
  target.onSelect();
}

function activateAndScroll(target: RegisteredCommandItem): void {
  activeId.value = target.id;
  void nextTick(() => {
    target.getElement()?.scrollIntoView?.({ block: "nearest" });
  });
}

function handleKeyDown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return;
  const candidates = enabledVisibleItems.value;
  if (event.key === "Escape") {
    emits("escape");
    return;
  }
  if (candidates.length === 0) return;

  const currentIndex = candidates.findIndex((item) => item.id === activeId.value);

  if (event.key === "ArrowDown") {
    event.preventDefault();
    const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % candidates.length;
    activateAndScroll(candidates[nextIndex]!);
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    const nextIndex =
      currentIndex <= 0 ? candidates.length - 1 : (currentIndex - 1) % candidates.length;
    activateAndScroll(candidates[nextIndex]!);
    return;
  }
  if (event.key === "Home") {
    event.preventDefault();
    activateAndScroll(candidates[0]!);
    return;
  }
  if (event.key === "End") {
    event.preventDefault();
    activateAndScroll(candidates[candidates.length - 1]!);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    const active = candidates[currentIndex >= 0 ? currentIndex : 0];
    if (active) active.onSelect();
  }
}

provide(commandContextKey, {
  listId,
  search,
  activeId,
  setSearch: (value) => {
    search.value = value;
  },
  setActiveId: (id) => {
    activeId.value = id;
  },
  matches,
  registerItem,
  updateItem,
  unregisterItem,
  hasVisibleItems: () => items.value.some((item) => item.visible),
  hasVisibleItemsInGroup: (groupId) =>
    items.value.some((item) => item.groupId === groupId && item.visible),
  selectItem,
});
</script>

<template>
  <div
    data-ek-ui-overlay="command"
    :class="cn('ek-ui-command', props.class)"
    @keydown="handleKeyDown"
  >
    <slot />
  </div>
</template>
