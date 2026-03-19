<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import type { AlignKind, DistributeKind, MatchSizeKind } from "../../../stores/editor/geometryOps";

const props = defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const multiSelectionMessages = computed(() => uiRuntime.messages.multiSelection);

const canAlign = computed(() => props.editable && store.selectedNodeIds.length >= 2);
const canDistribute = computed(() => props.editable && store.selectedNodeIds.length >= 3);
const canMatchSize = computed(() => props.editable && store.selectedNodeIds.length >= 2);
const selectedNodes = computed(() => {
  const selectedIds = new Set(store.selectedNodeIds);
  return store.nodes.filter((node) => selectedIds.has(node.id));
});
const canBatchVisibility = computed(() => props.editable && selectedNodes.value.length >= 2);
const allSelectedVisible = computed(
  () => canBatchVisibility.value && selectedNodes.value.every((node) => node.visual.visible),
);
const allSelectedHidden = computed(
  () => canBatchVisibility.value && selectedNodes.value.every((node) => !node.visual.visible),
);
const selectedCountText = computed(() =>
  multiSelectionMessages.value.selectedCount.replace(
    "{count}",
    String(store.selectedNodeIds.length),
  ),
);

function align(kind: AlignKind): void {
  if (!canAlign.value) return;
  store.alignSelectedNodes({ kind });
}

function distribute(kind: DistributeKind): void {
  if (!canDistribute.value) return;
  store.distributeSelectedNodes({ kind });
}

function matchSize(kind: MatchSizeKind): void {
  if (!canMatchSize.value) return;
  store.matchSelectedSizes({ kind });
}

function sendToBack(): void {
  if (!props.editable) return;
  store.sendSelectedToBack();
}

function sendBackward(): void {
  if (!props.editable) return;
  store.sendSelectedBackward();
}

function bringForward(): void {
  if (!props.editable) return;
  store.bringSelectedForward();
}

function bringToFront(): void {
  if (!props.editable) return;
  store.bringSelectedToFront();
}

function showSelected(): void {
  if (!canBatchVisibility.value) return;
  store.setSelectedNodesVisible(true);
}

function hideSelected(): void {
  if (!canBatchVisibility.value) return;
  store.setSelectedNodesVisible(false);
}
</script>

<template>
  <div :class="ui.sectionTitle">{{ multiSelectionMessages.title }}</div>
  <div class="text-xs" :class="ui.statusMuted">{{ selectedCountText }}</div>

  <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.align }}</div>

  <div class="grid grid-cols-3 gap-2">
    <button type="button" :class="ui.buttonSecondary" :disabled="!canAlign" @click="align('left')">
      {{ multiSelectionMessages.alignLeft }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canAlign"
      @click="align('hcenter')"
    >
      {{ multiSelectionMessages.alignHCenter }}
    </button>
    <button type="button" :class="ui.buttonSecondary" :disabled="!canAlign" @click="align('right')">
      {{ multiSelectionMessages.alignRight }}
    </button>
    <button type="button" :class="ui.buttonSecondary" :disabled="!canAlign" @click="align('top')">
      {{ multiSelectionMessages.alignTop }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canAlign"
      @click="align('vcenter')"
    >
      {{ multiSelectionMessages.alignVCenter }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canAlign"
      @click="align('bottom')"
    >
      {{ multiSelectionMessages.alignBottom }}
    </button>
  </div>

  <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.distribute }}</div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canDistribute"
      @click="distribute('hspace')"
    >
      {{ multiSelectionMessages.distributeHSpace }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canDistribute"
      @click="distribute('vspace')"
    >
      {{ multiSelectionMessages.distributeVSpace }}
    </button>
  </div>

  <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.size }}</div>

  <div class="grid grid-cols-3 gap-2">
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canMatchSize"
      @click="matchSize('width')"
    >
      {{ multiSelectionMessages.matchWidth }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canMatchSize"
      @click="matchSize('height')"
    >
      {{ multiSelectionMessages.matchHeight }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canMatchSize"
      @click="matchSize('both')"
    >
      {{ multiSelectionMessages.matchBoth }}
    </button>
  </div>

  <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.layer }}</div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!props.editable"
      @click="sendToBack"
    >
      {{ multiSelectionMessages.sendToBack }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!props.editable"
      @click="sendBackward"
    >
      {{ multiSelectionMessages.sendBackward }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!props.editable"
      @click="bringForward"
    >
      {{ multiSelectionMessages.bringForward }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!props.editable"
      @click="bringToFront"
    >
      {{ multiSelectionMessages.bringToFront }}
    </button>
  </div>

  <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.visibility }}</div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canBatchVisibility || allSelectedVisible"
      @click="showSelected"
    >
      {{ multiSelectionMessages.show }}
    </button>
    <button
      type="button"
      :class="ui.buttonSecondary"
      :disabled="!canBatchVisibility || allSelectedHidden"
      @click="hideSelected"
    >
      {{ multiSelectionMessages.hide }}
    </button>
  </div>

  <div class="pt-2" :class="ui.helperText">{{ multiSelectionMessages.helperDistribute }}</div>
  <div class="pt-2" :class="ui.helperText">{{ multiSelectionMessages.helperMatchSize }}</div>
  <div class="pt-2" :class="ui.helperText">
    {{ multiSelectionMessages.helperAspectRatio }}
  </div>
  <div class="pt-2" :class="ui.helperText">{{ multiSelectionMessages.helperRotated }}</div>
  <div class="pt-2" :class="ui.helperText">
    {{ multiSelectionMessages.helperLayerOrder }}
  </div>
  <div class="pt-2" :class="ui.helperText">
    {{ multiSelectionMessages.helperLayerStep }}
  </div>
  <div class="pt-2" :class="ui.helperText">
    {{ multiSelectionMessages.helperVisibility }}
  </div>
</template>
