<script setup lang="ts">
import { getLayerMoveAvailability } from "@ek-aiot/2d-editor-core";
import { Button } from "../../../../components/ui/button";
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";
import { useGeometryDraft } from "../../../composables/useGeometryDraft";

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodeGeometryMessages = computed(() => uiRuntime.messages.nodeGeometry);

const layerMoves = computed(() => getLayerMoveAvailability(store.nodes, [props.node.id]));
const canForward = computed(() => props.editable && layerMoves.value.forward);
const canBackward = computed(() => props.editable && layerMoves.value.backward);

function patchVisual(patch: Partial<NodeInstance["visual"]>) {
  if (!props.editable) return { status: "no-op" as const };
  return store.patchNodesVisual([{ id: props.node.id, patch }]);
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

const nodeRef = computed(() => props.node);
const renderTypeRef = computed(() => props.renderType);
const editableRef = computed(() => props.editable);

const { draft, keepRatio, onFocus, onInput, onBlur, onKeydown } = useGeometryDraft({
  node: nodeRef,
  renderType: renderTypeRef,
  editable: editableRef,
  patchVisual,
});
</script>

<template>
  <section class="ek-property-group" :aria-label="nodeGeometryMessages.title">
    <div class="pt-2" :class="ui.sectionTitle">{{ nodeGeometryMessages.title }}</div>

    <div v-if="keepRatio" class="text-xs" :class="ui.statusMuted">
      {{ nodeGeometryMessages.keepRatioLocked }}
    </div>

    <div class="grid grid-cols-2 gap-2">
      <label class="block">
        <div :class="ui.fieldLabel">X</div>
        <input
          :class="ui.input"
          type="number"
          :disabled="!editable"
          :value="draft.x"
          @focus="onFocus('x')"
          @input="onInput('x', ($event.target as HTMLInputElement).value)"
          @blur="onBlur('x')"
          @keydown="onKeydown('x', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">Y</div>
        <input
          :class="ui.input"
          type="number"
          :disabled="!editable"
          :value="draft.y"
          @focus="onFocus('y')"
          @input="onInput('y', ($event.target as HTMLInputElement).value)"
          @blur="onBlur('y')"
          @keydown="onKeydown('y', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">W</div>
        <input
          :class="ui.input"
          type="number"
          min="8"
          :disabled="!editable"
          :value="draft.width"
          @focus="onFocus('width')"
          @input="onInput('width', ($event.target as HTMLInputElement).value)"
          @blur="onBlur('width')"
          @keydown="onKeydown('width', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">H</div>
        <input
          :class="ui.input"
          type="number"
          min="8"
          :disabled="!editable"
          :value="draft.height"
          @focus="onFocus('height')"
          @input="onInput('height', ($event.target as HTMLInputElement).value)"
          @blur="onBlur('height')"
          @keydown="onKeydown('height', $event)"
        />
      </label>
    </div>

    <label class="block">
      <div :class="ui.fieldLabel">{{ nodeGeometryMessages.angle }}</div>
      <input
        :class="ui.input"
        type="number"
        :disabled="!editable"
        :value="draft.rotation"
        @focus="onFocus('rotation')"
        @input="onInput('rotation', ($event.target as HTMLInputElement).value)"
        @blur="onBlur('rotation')"
        @keydown="onKeydown('rotation', $event)"
      />
    </label>

    <div class="pt-2" :class="ui.sectionTitle">{{ nodeGeometryMessages.layer }}</div>

    <div class="grid grid-cols-2 gap-2">
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canBackward"
        @click="sendToBack"
      >
        {{ nodeGeometryMessages.sendToBack }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canBackward"
        @click="sendBackward"
      >
        {{ nodeGeometryMessages.sendBackward }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canForward"
        @click="bringForward"
      >
        {{ nodeGeometryMessages.bringForward }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :class="ui.buttonSecondary"
        :disabled="!canForward"
        @click="bringToFront"
      >
        {{ nodeGeometryMessages.bringToFront }}
      </Button>
    </div>

    <div class="pt-2" :class="ui.helperText">{{ nodeGeometryMessages.helperLayerOrder }}</div>
    <div class="pt-2" :class="ui.helperText">{{ nodeGeometryMessages.helperLayerStep }}</div>
  </section>
</template>
