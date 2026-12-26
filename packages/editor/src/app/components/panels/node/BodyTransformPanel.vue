<script setup lang="ts">
import { allowsIllustration, type CanvasPurpose } from "@ek-aiot/2d-editor-core";

import { shallowRef, computed, inject, onBeforeUnmount, ref } from "vue";
import {
  MOTION_PREVIEW_SCOPES,
  MOTION_PREVIEW_RATES,
  type MotionPreview,
  transformEffects,
  updateTransform,
  transformChanged,
  transformFields,
  transformForm,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { motionNavigationKey, rotationEditorKey } from "../../../rotationEditor";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { getCanvasPurposeOption } from "../../../utils/canvasPurpose";
const props = defineProps<{ node: NodeInstance; editable: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.sidebar);
const editor = inject(rotationEditorKey)!;
const nav = inject(motionNavigationKey, null);
const purpose = computed<CanvasPurpose>(() => store.canvas.motion?.purpose ?? "monitoring");
const illustrationBlocked = computed(() => !allowsIllustration(purpose.value));
const illustrationNoticeText = computed(() => {
  const label = getCanvasPurposeOption(purpose.value, runtime.messages.canvasSettings).label;
  return msg.value.illustrationBlockedNotice.replace("{purpose}", label);
});
const effects = computed(() => transformEffects(props.node.motion?.transform));
const index = ref(0);
function selectEffect(event: Event) {
  stop();
  index.value = Number((event.target as HTMLSelectElement).value);
  const effect = effects.value[index.value];
  values.value = transformFields(effect);
  enabled.value = effect?.enabled ?? true;
}
const values = ref(transformFields(props.node.motion?.transform));
const enabled = ref(props.node.motion?.transform?.enabled ?? true);
const form = computed(() => transformForm(values.value, msg.value.rotationFeedback, enabled.value));
function stop() {
  editor.previewTransform(props.node.id, null);
}
const preview = shallowRef(editor.getTransformPreview());
const unsubscribe = editor.subscribe(() => {
  preview.value = editor.getTransformPreview();
});
const pending = shallowRef<ReturnType<typeof transformFields>>();
function startEffect(next: ReturnType<typeof transformFields>) {
  stop();
  index.value = effects.value.length;
  values.value = next;
  enabled.value = true;
  pending.value = undefined;
}
onBeforeUnmount(
  editor.picker.subscribe((start) => {
    if (!("transform" in start) || !props.editable) return;
    if (transformChanged(effects.value[index.value], values.value, enabled.value))
      pending.value = start.transform;
    else startEffect(start.transform);
  }),
);
onBeforeUnmount(() => {
  unsubscribe();
  stop();
});
function save(remove = false) {
  if (!props.editable || (!remove && !form.value.rule)) return;
  stop();
  store.setBodyTransform(
    props.node.id,
    updateTransform(props.node.motion?.transform, index.value, remove ? null : form.value.rule),
  );
}
</script>
<template>
  <section :class="[ui.card, 'ek-property-stack']" @keydown.esc.stop="stop">
    <div v-if="pending" role="alert" class="flex flex-wrap gap-1">
      <span class="w-full">{{ msg.rotationFeedback.leaveTransform }}</span>
      <Button size="sm" name="saveTransform" :disabled="!form.rule" @click="save()">{{
        msg.saveRotation
      }}</Button>
      <Button size="sm" name="discardTransform" @click="startEffect(pending)">{{
        msg.discardRotation
      }}</Button>
      <Button size="sm" name="continueTransform" @click="pending = undefined">{{
        msg.continueRotation
      }}</Button>
    </div>
    <label v-if="effects.length" :class="ui.fieldLabel"
      >{{ msg.rotationFeedback.effectList }}
      <select
        name="transformIndex"
        :class="ui.select"
        :value="index"
        :disabled="!editable"
        @change="selectEffect"
      >
        <option v-for="(effect, i) in effects" :key="i" :value="i">
          {{ i + 1 }} · {{ msg.rotationFeedback[effect.kind] }} ·
          {{ msg.rotationFeedback[effect.target] }}
        </option>
        <option :value="effects.length">+ {{ msg.rotationFeedback.newEffect }}</option>
      </select></label
    >
    <label v-for="field in form.controls" :key="field.key" :class="ui.fieldLabel"
      >{{ field.label }}
      <select
        v-if="field.choices"
        :value="field.key === 'composition' ? form.composition : values[field.key]"
        :class="ui.select"
        :name="field.name"
        :disabled="!editable"
        @change="
          stop();
          values = { ...values, [field.key]: ($event.target as HTMLSelectElement).value };
        "
      >
        <option v-for="option in field.choices" :key="option.key" :value="option.key">
          {{ option.label }}
        </option>
      </select>
      <input
        v-else
        type="number"
        step="any"
        :class="ui.input"
        :name="field.name"
        :disabled="!editable"
        :value="values[field.key]"
        @input="
          stop();
          values = { ...values, [field.key]: ($event.target as HTMLInputElement).value };
        "
      />
    </label>
    <label class="flex items-center gap-2"
      ><input v-model="enabled" type="checkbox" :disabled="!editable" @change="stop" />{{
        msg.rotationFeedback.enableTransform
      }}</label
    >
    <p v-if="!form.rule" role="alert" :class="ui.helperText">
      {{ msg.rotationFeedback.invalidTransform }}
    </p>
    <div v-if="preview && editable" class="ek-property-stack">
      <span :class="ui.helperText"
        >{{ msg.autonomous }} · {{ msg.rotationFeedback[values.kind] }}</span
      >
      <label :class="ui.fieldLabel"
        >{{ msg.previewScope }}
        <select
          name="transformScope"
          :class="ui.select"
          :value="preview.scope"
          @change="
            editor.controlTransform({
              scope: ($event.target as HTMLSelectElement).value as MotionPreview['scope'],
            })
          "
        >
          <option v-for="scope in MOTION_PREVIEW_SCOPES" :key="scope" :value="scope">
            {{ msg[scope] }}
          </option>
        </select></label
      >
      <label :class="ui.fieldLabel"
        >{{ msg.previewRate }}
        <select
          name="transformRate"
          :class="ui.select"
          :value="preview.rate"
          @change="
            editor.controlTransform({
              rate: Number(($event.target as HTMLSelectElement).value) as MotionPreview['rate'],
            })
          "
        >
          <option v-for="rate in MOTION_PREVIEW_RATES" :key="rate" :value="rate">
            {{ rate }}×
          </option>
        </select></label
      >
      <div class="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          :name="preview.paused ? 'resumeTransform' : 'pauseTransform'"
          @click="editor.controlTransform({ paused: !preview.paused })"
          >{{ preview.paused ? msg.resumeRotation : msg.pauseRotation }}</Button
        >
        <Button
          type="button"
          size="sm"
          variant="outline"
          name="resetTransform"
          @click="editor.controlTransform('reset')"
          >{{ msg.resetRotation }}</Button
        >
      </div>
    </div>
    <div
      v-if="illustrationBlocked"
      class="ek-motion-notice-bar"
      role="status"
      data-testid="illustration-blocked-notice"
      data-notice-scope="transform"
    >
      <span>{{ illustrationNoticeText }}</span>
      <button
        type="button"
        class="ek-motion-notice-action"
        data-testid="goto-canvas-purpose"
        @click="nav?.openCanvasSettings?.()"
      >
        {{ msg.goToCanvasSettings }}
      </button>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        name="previewTransform"
        :disabled="
          !editable || !form.rule?.enabled || !allowsIllustration(store.canvas.motion?.purpose)
        "
        @click="
          editor.previewTransform(
            node.id,
            updateTransform(node.motion?.transform, index, form.rule),
            index,
          )
        "
        >{{ msg.previewRotation }}</Button
      >
      <Button
        type="button"
        size="sm"
        variant="outline"
        name="stopTransform"
        :disabled="!editable"
        @click="stop"
        >{{ msg.rotationFeedback.stopRotation }}</Button
      >
      <Button
        type="button"
        size="sm"
        name="applyTransform"
        :disabled="!editable || !form.rule"
        @click="save()"
        >{{ msg.applyRotation }}</Button
      >
      <Button
        v-if="effects[index]"
        type="button"
        size="sm"
        variant="ghost"
        name="deleteTransform"
        :disabled="!editable"
        @click="save(true)"
        >{{ msg.rotationFeedback.deleteTransform }}</Button
      >
    </div>
  </section>
</template>
