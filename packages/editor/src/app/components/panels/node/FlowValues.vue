<script setup lang="ts">
import { computed } from "vue";
import type { projectPipeFlowConditions, PipeStylePatch } from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";
import { Button } from "../../../../components/ui/button";
const props = defineProps<{
  nodeId: string;
  enabled: boolean;
  row: ReturnType<typeof projectPipeFlowConditions>[number];
}>();
const runtime = useEditorUiRuntime();
const store = useEditorScopedStore();
const commit = (patch: PipeStylePatch) => store.patchPipeGeometryStyle({ id: props.nodeId, patch });
const draft = useControlDraftSession({
  targetKey: computed(() => "node:" + props.nodeId),
  fieldKey: computed(() => "pipe." + props.row.key),
  enabled: computed(() => props.enabled && props.row.manual),
  canonicalValue: "" as string,
  commit: (raw) => commit(props.row.append(raw)),
});
function keydown(e: KeyboardEvent) {
  if (e.isComposing) return;
  if (e.key === "," || e.key === "，") {
    e.preventDefault();
    draft.commit();
  } else draft.onKeydown(e);
}
</script>
<template>
  <div role="group" :aria-label="row.label" class="ek-property-stack">
    <label v-if="row.manual" :class="ui.fieldLabel"
      >{{ row.label }}
      <input
        type="text"
        :class="ui.input"
        :placeholder="runtime.messages.pipeStyle.addValue"
        :disabled="!enabled"
        :value="draft.active.value ? draft.value.value : ''"
        @input="draft.onInput(($event.target as HTMLInputElement).value)"
        @blur="draft.onBlur"
        @keydown="keydown"
    /></label>
    <div v-else :class="ui.fieldLabel">{{ row.label }}</div>
    <div class="ek-device-actions">
      <Button
        v-for="option in row.options"
        :key="JSON.stringify(option.value)"
        type="button"
        size="sm"
        :variant="option.selected ? 'default' : 'outline'"
        :aria-pressed="option.selected"
        :disabled="!enabled"
        @click="commit(row.toggle(option.value))"
        >{{ option.label }}</Button
      >
    </div>
  </div>
</template>
