<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref } from "vue";
import { transformFields, transformForm, type NodeInstance } from "@ek-aiot/2d-editor-core";
import { rotationEditorKey } from "../../../rotationEditor";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
const props = defineProps<{ node: NodeInstance; editable: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.sidebar);
const editor = inject(rotationEditorKey)!;
const values = ref(transformFields(props.node.motion?.transform));
const enabled = ref(props.node.motion?.transform?.enabled ?? true);
const form = computed(() => transformForm(values.value, msg.value.rotationFeedback, enabled.value));
function stop() {
  editor.previewTransform(props.node.id, null);
}
onBeforeUnmount(stop);
function save(remove = false) {
  if (!props.editable || (!remove && !form.value.rule)) return;
  stop();
  store.setBodyTransform(props.node.id, remove ? null : form.value.rule);
}
</script>
<template>
  <section :class="[ui.card, 'ek-property-stack']" @keydown.esc.stop="stop">
    <label v-for="field in form.controls" :key="field.key" :class="ui.fieldLabel"
      >{{ field.label }}
      <select
        v-if="field.choices"
        v-model="values[field.key]"
        :class="ui.select"
        :name="field.name"
        :disabled="!editable"
        @change="stop"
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
    <div class="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        name="previewTransform"
        :disabled="!editable || !form.rule?.enabled || store.canvas.motion?.purpose !== 'process'"
        @click="editor.previewTransform(node.id, form.rule)"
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
        v-if="node.motion?.transform"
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
