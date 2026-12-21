<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.connectionRoute);
const errorMessage = ref("");
watch(
  () => props.node,
  () => {
    errorMessage.value = "";
  },
);
const geometry = computed(() =>
  props.node.geometryData?.kind === "connection_route" ? props.node.geometryData : null,
);

function setMode(mode: "orthogonal" | "free"): void {
  const route = geometry.value;
  if (!props.editable || !route || route.mode === mode) return;
  const result = store.rerouteConnection({ connectionId: route.connectionId, routeMode: mode });
  errorMessage.value =
    result.status === "failed" ? (result.domainError?.message ?? result.message) : "";
}

function reroute(): void {
  const route = geometry.value;
  if (!props.editable || !route) return;
  const result = store.rerouteConnection({ connectionId: route.connectionId });
  errorMessage.value =
    result.status === "failed" ? (result.domainError?.message ?? result.message) : "";
}
</script>

<template>
  <section v-if="geometry" class="space-y-2">
    <div :class="ui.sectionTitle">{{ messages.title }}</div>
    <div :class="ui.fieldLabel">{{ messages.mode }}</div>
    <div class="grid w-full grid-cols-2 gap-1" role="group" :aria-label="messages.mode">
      <button
        v-for="mode in ['orthogonal', 'free'] as const"
        :key="mode"
        type="button"
        class="min-h-11 min-w-0 rounded border px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          geometry.mode === mode
            ? 'border-[var(--ek-accent)] bg-[var(--ek-accent-soft)] text-[var(--ek-text-primary)]'
            : 'border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] text-[var(--ek-text-primary)] hover:border-[var(--ek-accent)]'
        "
        :disabled="!editable"
        :aria-pressed="geometry.mode === mode"
        @click="setMode(mode)"
      >
        {{ mode === "orthogonal" ? messages.orthogonal : messages.free }}
      </button>
    </div>
    <div class="flex min-w-0 items-center justify-between gap-2">
      <span :class="ui.fieldLabel">{{ messages.waypoints }}</span>
      <span class="tabular-nums text-[var(--ek-text-primary)]">{{
        geometry.waypoints.length
      }}</span>
    </div>
    <div v-if="errorMessage" role="alert" :class="ui.warningText">{{ errorMessage }}</div>
    <button
      type="button"
      class="flex min-h-11 w-full min-w-0 items-center justify-center gap-2"
      :class="ui.buttonSecondary"
      :disabled="!editable"
      @click="reroute"
    >
      <RefreshCw :size="14" aria-hidden="true" />
      <span>{{ messages.reroute }}</span>
    </button>
    <label v-for="field in ['arrowStart', 'arrowEnd'] as const" :key="field" :class="ui.rowCard">
      <span>{{ uiRuntime.messages.pipeStyle[field] }}</span>
      <input
        type="checkbox"
        :disabled="!editable"
        :checked="!!geometry[field]"
        @change="
          editable &&
          store.patchPipeGeometryStyle({
            id: node.id,
            patch: { [field]: ($event.target as HTMLInputElement).checked },
          })
        "
      />
    </label>
  </section>
</template>
