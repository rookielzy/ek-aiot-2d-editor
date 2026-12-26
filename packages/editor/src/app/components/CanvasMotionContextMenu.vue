<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { SlidersHorizontal, Sparkles } from "@lucide/vue";
import { restoreShellFocus } from "@ek-aiot/2d-editor-core";

import { Popover, PopoverAnchor, PopoverContent } from "../../components/ui/popover";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";

const props = defineProps<{
  open: boolean;
  x: number;
  y: number;
  nodeName: string;
  hasMotion: boolean;
}>();

const emit = defineEmits<{
  "update:open": [value: boolean];
  addMotion: [];
  viewMotion: [];
}>();

const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);

const menuRef = ref<HTMLElement | null>(null);

function menuItems(): HTMLButtonElement[] {
  return Array.from(menuRef.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
}

function focusFirstItem(): void {
  void nextTick(() => {
    menuItems()[0]?.focus();
  });
}

function handleOpenAutoFocus(event: Event): void {
  event.preventDefault();
  focusFirstItem();
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) focusFirstItem();
  },
);

function closeAndRestoreShellFocus(): void {
  const shell = menuRef.value?.closest<HTMLElement>(".ek-shell") ?? null;
  emit("update:open", false);
  void nextTick(() => {
    restoreShellFocus(null, shell);
  });
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeAndRestoreShellFocus();
    return;
  }

  const items = menuItems();
  if (!items.length) return;
  const current = items.findIndex((item) => item === document.activeElement);

  if (event.key === "ArrowDown") {
    event.preventDefault();
    event.stopPropagation();
    const next = current < 0 ? 0 : (current + 1) % items.length;
    items[next]?.focus();
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    event.stopPropagation();
    const next = current <= 0 ? items.length - 1 : current - 1;
    items[next]?.focus();
    return;
  }
  if (event.key === "Home") {
    event.preventDefault();
    event.stopPropagation();
    items[0]?.focus();
    return;
  }
  if (event.key === "End") {
    event.preventDefault();
    event.stopPropagation();
    items[items.length - 1]?.focus();
  }
}

function chooseAdd(): void {
  emit("update:open", false);
  emit("addMotion");
}

function chooseView(): void {
  emit("update:open", false);
  emit("viewMotion");
}
</script>

<template>
  <Popover :open="props.open" @update:open="emit('update:open', $event)">
    <PopoverAnchor as-child>
      <span
        class="ek-canvas-context-anchor"
        :style="{ left: `${props.x}px`, top: `${props.y}px` }"
        aria-hidden="true"
      />
    </PopoverAnchor>
    <PopoverContent
      v-if="props.open"
      side="bottom"
      align="start"
      :side-offset="2"
      class="ek-canvas-context-menu"
      data-testid="canvas-motion-context-menu"
      @open-auto-focus="handleOpenAutoFocus"
      @keydown="handleKeydown"
    >
      <div
        ref="menuRef"
        role="menu"
        :aria-label="mp.contextMenuLabel"
        class="flex flex-col gap-0.5"
      >
        <button
          type="button"
          role="menuitem"
          name="contextMotion"
          class="ek-canvas-context-item"
          data-testid="canvas-context-add-motion"
          @click="chooseAdd"
        >
          <Sparkles :size="14" class="shrink-0 text-[var(--ek-accent)]" aria-hidden="true" />
          <span>{{ mp.contextAddMotion }}</span>
          <span v-if="props.nodeName" class="ek-canvas-context-target">{{ props.nodeName }}</span>
        </button>
        <button
          v-if="props.hasMotion"
          type="button"
          role="menuitem"
          class="ek-canvas-context-item"
          data-testid="canvas-context-view-motion"
          @click="chooseView"
        >
          <SlidersHorizontal :size="14" class="shrink-0 opacity-75" aria-hidden="true" />
          <span>{{ mp.contextViewMotion }}</span>
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>
