<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { Check, ChevronDown } from "@lucide/vue";
import type { CanvasPurpose } from "@ek-aiot/2d-editor-core";

import { Badge } from "../../components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";
import { getCanvasPurposeOption, listCanvasPurposeOptions } from "../utils/canvasPurpose";

const props = withDefaults(
  defineProps<{
    editable: boolean;
    canOpenSettings?: boolean;
  }>(),
  {
    canOpenSettings: true,
  },
);

const emit = defineEmits<{
  openSettings: [];
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const open = ref(false);
const suppressCloseAutoFocus = ref(false);
const optionRefs = ref<Array<HTMLButtonElement | null>>([]);

const msg = computed(() => uiRuntime.messages.canvasSettings);
const purpose = computed<CanvasPurpose>(() => store.canvas.motion?.purpose ?? "monitoring");
const current = computed(() => getCanvasPurposeOption(purpose.value, msg.value));
const options = computed(() => listCanvasPurposeOptions(msg.value));

function setOptionRef(index: number, el: unknown): void {
  optionRefs.value[index] = el instanceof HTMLButtonElement ? el : null;
}

function selectPurpose(next: CanvasPurpose, closePopover = true): void {
  if (!props.editable) return;
  store.setCanvasPurpose(next);
  if (closePopover) open.value = false;
}

function handleOptionKeydown(index: number, event: KeyboardEvent): void {
  const count = options.value.length;
  let nextIndex: number | null = null;
  if (event.key === "ArrowDown" || event.key === "ArrowRight") {
    nextIndex = (index + 1) % count;
  } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
    nextIndex = (index - 1 + count) % count;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = count - 1;
  }
  if (nextIndex === null) return;
  event.preventDefault();
  const nextOption = options.value[nextIndex];
  if (!nextOption) return;
  selectPurpose(nextOption.value, false);
  void nextTick(() => {
    optionRefs.value[nextIndex]?.focus();
  });
}

function handleOpenSettings(): void {
  suppressCloseAutoFocus.value = true;
  open.value = false;
  emit("openSettings");
}

function handleCloseAutoFocus(event: Event): void {
  if (!suppressCloseAutoFocus.value) return;
  suppressCloseAutoFocus.value = false;
  event.preventDefault();
}
</script>

<template>
  <Popover v-if="editable" v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        class="ek-toolbar-purpose-trigger"
        data-testid="toolbar-canvas-purpose-trigger"
        :aria-label="`${msg.purposeToolbarAria}: ${current.label}`"
        :title="`${msg.canvasPurposeLabel}: ${current.label} — ${current.description}`"
      >
        <Badge :variant="current.variant">
          <span>{{ current.label }}</span>
          <ChevronDown class="size-3 opacity-75" aria-hidden="true" />
        </Badge>
      </button>
    </PopoverTrigger>
    <PopoverContent
      align="end"
      class="ek-purpose-popover"
      data-testid="toolbar-canvas-purpose-popover"
      @close-auto-focus="handleCloseAutoFocus"
    >
      <div class="ek-purpose-popover-header">
        <span>{{ msg.motionPolicyTitle }}</span>
      </div>
      <div class="ek-purpose-option-list" role="radiogroup" :aria-label="msg.canvasPurposeLabel">
        <button
          v-for="(option, index) in options"
          :key="option.value"
          :ref="(el) => setOptionRef(index, el)"
          type="button"
          role="radio"
          class="ek-purpose-option"
          :tabindex="option.value === current.value ? 0 : -1"
          :data-purpose="option.value"
          :data-selected="option.value === current.value"
          :aria-checked="option.value === current.value"
          @click="selectPurpose(option.value)"
          @keydown="handleOptionKeydown(index, $event)"
        >
          <span class="ek-purpose-option-head">
            <span class="inline-flex items-center gap-1.5">
              <span>{{ option.label }}</span>
              <Badge :variant="option.variant">{{ option.tag }}</Badge>
            </span>
            <Check v-if="option.value === current.value" class="size-3.5" aria-hidden="true" />
          </span>
          <span class="ek-purpose-option-desc">{{ option.description }}</span>
        </button>
      </div>
      <div v-if="canOpenSettings" class="ek-purpose-popover-footer">
        <button
          type="button"
          class="ek-purpose-settings-link"
          data-testid="toolbar-canvas-purpose-open-settings"
          @click="handleOpenSettings"
        >
          {{ msg.purposeOpenInSettings }}
        </button>
      </div>
    </PopoverContent>
  </Popover>
  <Badge
    v-else
    :variant="current.variant"
    data-testid="toolbar-canvas-purpose-badge"
    :title="`${msg.canvasPurposeLabel}: ${current.label} — ${current.description}`"
  >
    {{ current.label }}
  </Badge>
</template>
