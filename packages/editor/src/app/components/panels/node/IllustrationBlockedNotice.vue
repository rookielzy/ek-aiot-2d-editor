<script setup lang="ts">
import { computed, inject } from "vue";
import { allowsIllustration, type CanvasPurpose } from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { canvasSettingsNavigationKey } from "../../../canvasSettingsNavigation";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { getCanvasPurposeOption } from "../../../utils/canvasPurpose";

const props = withDefaults(
  defineProps<{
    scope: "rotation" | "transform" | "emphasis" | "trace" | "rotation-drawer";
    visible?: boolean;
  }>(),
  {
    visible: true,
  },
);

const emit = defineEmits<{
  beforeNavigate: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const canvasNav = inject(canvasSettingsNavigationKey, null);

const purpose = computed<CanvasPurpose>(() => store.canvas.motion?.purpose ?? "monitoring");
const blocked = computed(() => props.visible && !allowsIllustration(purpose.value));
const noticeText = computed(() => {
  const label = getCanvasPurposeOption(purpose.value, runtime.messages.canvasSettings).label;
  return runtime.messages.sidebar.illustrationBlockedNotice.replace("{purpose}", label);
});

function onJumpClick(): void {
  emit("beforeNavigate");
  canvasNav?.openCanvasSettings();
}
</script>

<template>
  <div
    v-if="blocked"
    class="ek-motion-notice-bar"
    role="status"
    data-testid="illustration-blocked-notice"
    :data-notice-scope="scope"
  >
    <span>{{ noticeText }}</span>
    <button
      type="button"
      class="ek-motion-notice-action"
      data-testid="goto-canvas-purpose"
      @click="onJumpClick"
    >
      {{ runtime.messages.sidebar.goToCanvasSettings }}
    </button>
  </div>
</template>
