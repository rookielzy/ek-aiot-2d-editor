<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { ROTATION_LIMITS, type MotionPreview } from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import { Button } from "../../components/ui/button";
import { editorUiClassNames as ui } from "../editorUiClassNames";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";
import { rotationEditorKey } from "../rotationEditor";

const props = defineProps<{ editable: boolean; panelOpen: boolean }>();
const editor = inject(rotationEditorKey)!;
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.sidebar);
const draft = shallowRef(editor.getSnapshot());
const form = ref<HTMLFormElement>();
const target = computed(() => store.nodes.find((n) => n.id === draft.value?.nodeId));
const valid = computed(() => draft.value && !!editor.rule());
const unsubscribe = editor.subscribe(() => {
  draft.value = editor.getSnapshot();
});
onBeforeUnmount(() => {
  unsubscribe();
  editor.close();
});

let trigger: HTMLElement | null = null;
watch(
  () => draft.value?.leaving,
  async (leaving, previous) => {
    if (leaving === undefined) {
      await nextTick();
      trigger?.focus();
      trigger = null;
      return;
    }
    if (previous === undefined && document.activeElement instanceof HTMLElement)
      trigger = document.activeElement;
    await nextTick();
    form.value
      ?.querySelector<HTMLElement>(leaving ? "[name=continueRotation]" : "[name=direction]")
      ?.focus();
  },
);
watch([() => props.editable, () => props.panelOpen, () => store.selectedNodeIds], () => {
  if (!props.editable) editor.close();
  else if (
    !props.panelOpen ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== draft.value?.nodeId
  )
    editor.requestClose();
});
function submit() {
  const rule = editor.rule();
  if (!props.editable || !draft.value || !target.value || !rule) return;
  const result = store.setRotationRule(draft.value.nodeId, rule);
  if (result.status !== "failed") editor.close();
}
function resume() {
  if (!draft.value) return;
  store.setSelectedNodeIds([draft.value.nodeId]);
  editor.resumeEditing();
}
</script>
<template>
  <form
    v-if="draft && editable"
    ref="form"
    class="ek-rotation-drawer"
    role="dialog"
    :aria-label="msg.rotationIllustration"
    @submit.prevent="submit"
    @keydown.esc.stop.prevent="draft.leaving ? resume() : editor.requestClose()"
  >
    <header class="ek-shell-panel-heading">
      {{ msg.rotationIllustration }} · {{ target?.name }}
    </header>
    <div v-if="draft.leaving" class="p-3">
      <p>{{ msg.leaveRotation }}</p>
      <div class="flex flex-wrap gap-2">
        <Button name="saveRotation" size="sm" type="submit" :disabled="!valid">{{
          msg.saveRotation
        }}</Button>
        <Button
          name="discardRotation"
          size="sm"
          type="button"
          variant="outline"
          @click="editor.close"
          >{{ msg.discardRotation }}</Button
        >
        <Button name="continueRotation" size="sm" type="button" variant="outline" @click="resume">{{
          msg.continueRotation
        }}</Button>
      </div>
    </div>
    <template v-else>
      <div class="ek-shell-panel-body p-3 gap-3">
        <label :class="ui.fieldLabel"
          >{{ msg.rotationDirection }}
          <select
            :value="draft.values.direction"
            name="direction"
            :class="ui.select"
            @change="
              editor.change({
                direction:
                  ($event.target as HTMLSelectElement).value === 'clockwise'
                    ? 'clockwise'
                    : 'counterclockwise',
              })
            "
          >
            <option value="clockwise">{{ msg.clockwise }}</option>
            <option value="counterclockwise">{{ msg.counterclockwise }}</option>
          </select>
        </label>
        <label v-for="key in ['rpm', 'pivotX', 'pivotY'] as const" :key="key" :class="ui.fieldLabel"
          >{{ msg[key] }}
          <input
            :value="draft.values[key]"
            :name="key"
            type="number"
            required
            min="0"
            :max="ROTATION_LIMITS[key]"
            step="any"
            :class="ui.input"
            @input="editor.change({ [key]: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <p v-if="store.canvas.motion?.purpose !== 'process'" :class="ui.helperText">
          {{ msg.rotationHint }}
        </p>
      </div>
      <div v-if="draft.preview" class="ek-rotation-actions">
        <span :class="ui.helperText">{{ msg.previewSource }}</span>
        <select
          name="previewScope"
          :aria-label="msg.previewScope"
          :value="draft.preview.scope"
          :class="ui.select"
          @change="
            editor.play({
              scope: ($event.target as HTMLSelectElement).value as MotionPreview['scope'],
            })
          "
        >
          <option
            v-for="scope in ['rule', 'object', 'canvas'] as const"
            :key="scope"
            :value="scope"
          >
            {{ msg[scope] }}
          </option>
        </select>
        <select
          :aria-label="msg.previewRate"
          :value="draft.preview.rate"
          :class="ui.select"
          @change="
            editor.play({
              rate: Number(($event.target as HTMLSelectElement).value) as MotionPreview['rate'],
            })
          "
        >
          <option v-for="rate in [0.5, 1, 2]" :key="rate" :value="rate">{{ rate }}×</option>
        </select>
        <Button
          size="sm"
          type="button"
          :name="draft.preview.paused ? 'resumeRotation' : 'pauseRotation'"
          @click="editor.play({ paused: !draft.preview.paused })"
          >{{ draft.preview.paused ? msg.resumeRotation : msg.pauseRotation }}</Button
        >
        <Button
          size="sm"
          type="button"
          variant="outline"
          name="resetRotation"
          @click="editor.reset"
          >{{ msg.resetRotation }}</Button
        >
        <Button
          size="sm"
          type="button"
          variant="outline"
          name="exitRotation"
          @click="editor.exit"
          >{{ msg.exitRotation }}</Button
        >
      </div>
      <footer class="ek-rotation-actions">
        <Button
          v-if="!draft.preview"
          size="sm"
          type="button"
          name="previewRotation"
          variant="outline"
          :disabled="
            !valid || store.canvas.motion?.purpose !== 'process' || draft.saved?.enabled === false
          "
          @click="editor.play()"
          >{{ msg.previewRotation }}</Button
        >
        <Button
          size="sm"
          type="button"
          name="cancelRotation"
          variant="outline"
          @click="editor.requestClose"
          >{{ msg.cancelRotation }}</Button
        >
        <Button size="sm" type="submit" name="applyRotation" :disabled="!valid">{{
          msg.applyRotation
        }}</Button>
      </footer>
    </template>
  </form>
</template>
