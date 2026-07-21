<script setup lang="ts">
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

function patchVisual(patch: Partial<NodeInstance["visual"]>) {
  if (!props.editable) return { status: "no-op" as const };
  return store.patchNodesVisual([{ id: props.node.id, patch }]);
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
    <button type="button" :class="ui.buttonSecondary" :disabled="!editable" @click="sendToBack">
      {{ nodeGeometryMessages.sendToBack }}
    </button>
    <button type="button" :class="ui.buttonSecondary" :disabled="!editable" @click="sendBackward">
      {{ nodeGeometryMessages.sendBackward }}
    </button>
    <button type="button" :class="ui.buttonSecondary" :disabled="!editable" @click="bringForward">
      {{ nodeGeometryMessages.bringForward }}
    </button>
    <button type="button" :class="ui.buttonSecondary" :disabled="!editable" @click="bringToFront">
      {{ nodeGeometryMessages.bringToFront }}
    </button>
  </div>

  <div class="pt-2" :class="ui.helperText">{{ nodeGeometryMessages.helperLayerOrder }}</div>
  <div class="pt-2" :class="ui.helperText">{{ nodeGeometryMessages.helperLayerStep }}</div>
</template>
