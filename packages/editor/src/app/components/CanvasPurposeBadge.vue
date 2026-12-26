<script setup lang="ts">
import { computed, ref } from "vue";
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

const msg = computed(() => uiRuntime.messages.canvasSettings);
const purpose = computed<CanvasPurpose>(() => store.canvas.motion?.purpose ?? "monitoring");
const current = computed(() => getCanvasPurposeOption(purpose.value, msg.value));
const options = computed(() => listCanvasPurposeOptions(msg.value));

function selectPurpose(next: CanvasPurpose): void {
  if (!props.editable) return;
  store.setCanvasPurpose(next);
  open.value = false;
}

function handleOpenSettings(): void {
  open.value = false;
  emit("openSettings");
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
    >
      <div class="ek-purpose-popover-header">
        <span>{{ msg.motionPolicyTitle }}</span>
      </div>
      <div class="ek-purpose-option-list" role="radiogroup" :aria-label="msg.canvasPurposeLabel">
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          role="radio"
          class="ek-purpose-option"
          :data-purpose="option.value"
          :data-selected="option.value === current.value"
          :aria-checked="option.value === current.value"
          @click="selectPurpose(option.value)"
        >
          <span class="ek-purpose-option-head">
            <span class="inline-flex items-center gap-1.5">
              <span>{{ option.label }}</span>
              <Badge :variant="option.variant">{{ option.value }}</Badge>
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
