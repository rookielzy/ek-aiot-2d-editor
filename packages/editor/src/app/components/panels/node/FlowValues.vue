<script setup lang="ts">
import { computed } from "vue";
import type { projectPipeFlowConditions, PipeStylePatch } from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";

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
    <div v-if="row.manual" class="ek-motion-field">
      <label class="ek-motion-field-label" :for="'ek-flow-val-' + row.key">{{ row.label }}</label>
      <Input
        :id="'ek-flow-val-' + row.key"
        size="sm"
        type="text"
        :placeholder="runtime.messages.pipeStyle.addValue"
        :disabled="!enabled"
        :model-value="draft.active.value ? draft.value.value : ''"
        @update:model-value="draft.onInput($event)"
        @blur="draft.onBlur"
        @keydown="keydown"
      />
    </div>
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
