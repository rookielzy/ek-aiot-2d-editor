<script setup lang="ts">
import { getLayerMoveAvailability } from "@ek-aiot/2d-editor-core";
import { Button } from "../../../components/ui/button";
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

const canAlign = computed(() => props.editable && selectedNodes.value.length >= 2);
const canDistribute = computed(() => props.editable && selectedNodes.value.length >= 3);
const canMatchSize = computed(() => props.editable && selectedNodes.value.length >= 2);
const selectedNodes = computed(() => {
  const selectedIds = new Set(store.selectedNodeIds);
  return store.nodes.filter((node) => selectedIds.has(node.id));
});
const layerMoves = computed(() => getLayerMoveAvailability(store.nodes, store.selectedNodeIds));
const canForward = computed(() => props.editable && layerMoves.value.forward);
const canBackward = computed(() => props.editable && layerMoves.value.backward);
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
  if (!canBackward.value) return;
  store.sendSelectedToBack();
}

function sendBackward(): void {
  if (!canBackward.value) return;
  store.sendSelectedBackward();
}

function bringForward(): void {
  if (!canForward.value) return;
  store.bringSelectedForward();
}

function bringToFront(): void {
  if (!canForward.value) return;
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
  <section class="ek-property-group">
    <div :class="ui.sectionTitle">{{ multiSelectionMessages.title }}</div>
    <div class="text-xs" :class="ui.statusMuted">{{ selectedCountText }}</div>

    <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.align }}</div>

    <div class="grid grid-cols-3 gap-2">
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canAlign"
        @click="align('left')"
      >
        {{ multiSelectionMessages.alignLeft }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canAlign"
        @click="align('hcenter')"
      >
        {{ multiSelectionMessages.alignHCenter }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canAlign"
        @click="align('right')"
      >
        {{ multiSelectionMessages.alignRight }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canAlign"
        @click="align('top')"
      >
        {{ multiSelectionMessages.alignTop }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canAlign"
        @click="align('vcenter')"
      >
        {{ multiSelectionMessages.alignVCenter }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canAlign"
        @click="align('bottom')"
      >
        {{ multiSelectionMessages.alignBottom }}
      </Button>
    </div>

    <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.distribute }}</div>

    <div class="grid grid-cols-2 gap-2">
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canDistribute"
        @click="distribute('hspace')"
      >
        {{ multiSelectionMessages.distributeHSpace }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canDistribute"
        @click="distribute('vspace')"
      >
        {{ multiSelectionMessages.distributeVSpace }}
      </Button>
    </div>

    <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.size }}</div>

    <div class="grid grid-cols-3 gap-2">
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canMatchSize"
        @click="matchSize('width')"
      >
        {{ multiSelectionMessages.matchWidth }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canMatchSize"
        @click="matchSize('height')"
      >
        {{ multiSelectionMessages.matchHeight }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canMatchSize"
        @click="matchSize('both')"
      >
        {{ multiSelectionMessages.matchBoth }}
      </Button>
    </div>

    <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.layer }}</div>

    <div class="grid grid-cols-2 gap-2">
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canBackward"
        @click="sendToBack"
      >
        {{ multiSelectionMessages.sendToBack }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canBackward"
        @click="sendBackward"
      >
        {{ multiSelectionMessages.sendBackward }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canForward"
        @click="bringForward"
      >
        {{ multiSelectionMessages.bringForward }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canForward"
        @click="bringToFront"
      >
        {{ multiSelectionMessages.bringToFront }}
      </Button>
    </div>

    <div class="pt-2" :class="ui.sectionTitle">{{ multiSelectionMessages.visibility }}</div>

    <div class="grid grid-cols-2 gap-2">
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canBatchVisibility || allSelectedVisible"
        @click="showSelected"
      >
        {{ multiSelectionMessages.show }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canBatchVisibility || allSelectedHidden"
        @click="hideSelected"
      >
        {{ multiSelectionMessages.hide }}
      </Button>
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
  </section>
</template>
