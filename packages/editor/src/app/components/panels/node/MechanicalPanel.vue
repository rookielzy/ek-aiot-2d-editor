<script setup lang="ts">
import { computed, inject, reactive, onBeforeUnmount, watch } from "vue";
import {
  mechanicalDraft,
  mechanicalReady,
  mechanicalKinds,
  mechanicalFields,
  decodeMechanical,
  getNodeDeviceBinding,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { rotationEditorKey } from "../../../rotationEditor";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
const props = defineProps<{ node: NodeInstance; editable: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);
const editor = inject(rotationEditorKey)!;
const draft = reactive(mechanicalDraft(props.node.type, props.node.motion?.mechanical));
const rule = computed(() => decodeMechanical(props.node.type, draft));
onBeforeUnmount(
  editor.picker.subscribe((start) => {
    if (props.editable && "mechanical" in start) {
      draft.kind = start.mechanical;
      if (start.field) draft.propertyId = start.field;
    }
  }),
);
const ready = computed(
  () =>
    (!!draft.device || !!getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)) &&
    mechanicalReady(draft),
);
const stop = () => editor.previewMechanical(props.node.id, null);
watch(draft, stop);

onBeforeUnmount(stop);
function save(remove = false) {
  if (!props.editable || (!remove && (!rule.value || !ready.value))) return;
  stop();
  store.setMechanical(props.node.id, remove ? null : rule.value);
}
</script>
<template>
  <fieldset :disabled="!editable" :class="[ui.card, 'ek-property-stack min-w-0']">
    <label :class="ui.fieldLabel"
      >{{ labels.mechanical }}
      <select v-model="draft.kind" :class="ui.select" name="mechanicalKind">
        <option v-for="k in mechanicalKinds(node.type)" :key="k" :value="k">{{ labels[k] }}</option>
      </select></label
    >

    <div class="grid grid-cols-2 gap-2">
      <label v-for="k in mechanicalFields(draft)" :key="k" :class="[ui.fieldLabel, 'min-w-0']"
        >{{ labels[k === "propertyId" ? "runProperty" : k] }}
        <input
          :class="ui.input"
          :name="'mechanical-' + k"
          :type="k.endsWith('Id') ? 'text' : 'number'"
          :value="draft[k]"
          @input="draft[k] = ($event.target as HTMLInputElement).value"
      /></label>
    </div>
    <label v-if="draft.kind === 'swing' || draft.kind === 'belt'" :class="ui.rowCard"
      >{{ labels.flowReverse }}<input v-model="draft.reverse" type="checkbox"
    /></label>
    <template v-if="draft.kind === 'belt'">
      <label :class="ui.rowCard"
        >{{ labels.verticalAxis
        }}<input v-model="draft.axis" type="checkbox" true-value="y" false-value="x"
      /></label>
      <label :class="ui.rowCard"
        >{{ labels.dotTexture
        }}<input v-model="draft.texture" type="checkbox" true-value="dots" false-value="bars"
      /></label>
    </template>
    <p v-if="!rule || !ready" :class="ui.helperText">
      {{ !rule ? labels.invalidNumber : labels.mechanicalPending }}
    </p>
    <div class="ek-property-stack">
      <Button
        type="button"
        variant="outline"
        name="mechanicalPreview"
        :disabled="!rule"
        @click="editable && rule && editor.previewMechanical(node.id, rule)"
        >{{ labels.fillPreview }}</Button
      >
      <Button variant="outline" type="button" @click="stop">{{ labels.fillStop }}</Button>
      <Button type="button" name="mechanicalApply" :disabled="!rule || !ready" @click="save()">{{
        labels.mechanicalApply
      }}</Button>
      <Button
        v-if="node.motion?.mechanical"
        type="button"
        variant="destructive"
        name="mechanicalRemove"
        @click="save(true)"
        >{{ labels.remove }}</Button
      >
    </div>
  </fieldset>
</template>
