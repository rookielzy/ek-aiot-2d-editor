<script setup lang="ts">
import { computed } from "vue";
import FlowValues from "./FlowValues.vue";
import {
  projectPipeFlowConditions,
  type NodeInstance,
  type PipeStylePatch,
} from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { parseFiniteNumber } from "../../../../utils/numberInput";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";
import DataFieldPicker from "./DataFieldPicker.vue";
const props = defineProps<{ node: NodeInstance; editable: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.pipeStyle);
const geometry = computed(() =>
  props.node.geometryData?.kind === "pipe_path" ? props.node.geometryData : null,
);
const directionConfigEnabled = computed(() => props.editable && !!geometry.value?.flowEnabled);
const follow = computed(() => geometry.value?.flowSpeedMode === "value");
const targetKey = computed(() => "node:" + props.node.id);
function patch(patch: PipeStylePatch) {
  if (props.editable && geometry.value) store.patchPipeGeometryStyle({ id: props.node.id, patch });
}
const flowSpeed = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowSpeed",
  enabled: directionConfigEnabled,
  canonicalValue: computed(() => String(geometry.value?.flowSpeed ?? "")),
  commit: (raw) => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowSpeed: undefined } });
    }
    const value = parseFiniteNumber(trimmed);
    return value === null
      ? { status: "no-op" as const }
      : store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowSpeed: value } });
  },
});
</script>
<template>
  <template v-if="geometry">
    <label :class="ui.rowCard"
      >{{ msg.flowEnabled }}
      <input
        type="checkbox"
        :disabled="!editable"
        :checked="!!geometry.flowEnabled"
        @change="patch({ flowEnabled: ($event.target as HTMLInputElement).checked })"
      />
    </label>
    <p v-if="!geometry.flowEnabled" :class="ui.helperText">{{ msg.enableFlowHint }}</p>
    <section :class="[ui.card, 'ek-property-stack']" :aria-label="msg.directionControl">
      <div :class="ui.fieldLabel">{{ msg.directionControl }}</div>
      <DataFieldPicker
        v-slot="{ field }"
        :key="JSON.stringify(geometry.flowBinding)"
        :binding="geometry.flowBinding"
        :editable="directionConfigEnabled"
        @change="patch({ flowBinding: $event, flowActiveValues: [], flowReverseValues: [] })"
        ><p :class="ui.helperText">{{ msg.priority }}</p>
        <FlowValues
          v-for="row in projectPipeFlowConditions(geometry, field, msg)"
          :key="row.key"
          :row="row"
          :node-id="node.id"
          :enabled="directionConfigEnabled"
      /></DataFieldPicker>
      <p v-if="!geometry.flowBinding" :class="ui.helperText">{{ msg.directionHint }}</p>
    </section>
    <section :class="[ui.card, 'ek-property-stack']" :aria-label="msg.speedMapping">
      <div :class="ui.fieldLabel">{{ msg.speedMapping }}</div>
      <label :class="ui.fieldLabel"
        >{{ msg.speedMode }}
        <select
          :class="ui.select"
          :disabled="!directionConfigEnabled"
          :aria-label="msg.speedMode"
          :value="follow ? 'value' : 'fixed'"
          @change="
            patch(
              ($event.target as HTMLSelectElement).value === 'value'
                ? { flowSpeedMode: 'value' }
                : { flowSpeedMode: 'fixed', flowSpeedBinding: null },
            )
          "
        >
          <option value="fixed">{{ msg.speedModeFixed }}</option>
          <option value="value">{{ msg.speedModeValue }}</option>
        </select></label
      >
      <DataFieldPicker
        v-if="follow"
        :key="JSON.stringify(geometry.flowSpeedBinding)"
        speed
        :binding="geometry.flowSpeedBinding"
        :editable="directionConfigEnabled"
        @change="patch({ flowSpeedBinding: $event })"
      />
      <label :class="ui.fieldLabel"
        >{{ follow ? msg.maxSpeedLabel : msg.speedLabel }}
        <input
          :class="ui.input"
          type="number"
          min="0"
          max="2000"
          step="1"
          :disabled="!directionConfigEnabled"
          :aria-label="follow ? msg.maxSpeedLabel : msg.speedLabel"
          :value="flowSpeed.value.value"
          @input="flowSpeed.onInput(($event.target as HTMLInputElement).value)"
          @blur="flowSpeed.onBlur"
          @keydown="flowSpeed.onKeydown"
        />
      </label>
      <p :class="ui.helperText">{{ msg.speedValueHint }}</p>
    </section>
  </template>
</template>
