<script setup lang="ts">
import { computed } from "vue";
import PathEffectPanel from "./PathEffectPanel.vue";
import FlowValues from "./FlowValues.vue";
import {
  signedFlowFields,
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
const geometry = computed(() => props.node.geometryData);
const flowConfigEnabled = computed(() => props.editable && !!geometry.value?.flowEnabled);
const signed = computed(() => geometry.value?.flowSpeedMode === "signed");
const follow = computed(() => signed.value || geometry.value?.flowSpeedMode === "value");
const targetKey = computed(() => "node:" + props.node.id);
function patch(patch: PipeStylePatch) {
  if (props.editable && geometry.value) store.patchPipeGeometryStyle({ id: props.node.id, patch });
}
const flowSpeed = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowSpeed",
  enabled: flowConfigEnabled,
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
const fields = computed(() => signedFlowFields(geometry.value?.signedFlow));
const signedFields = signedFlowFields().map(({ key }, index) => {
  const field = computed(() => fields.value[index]!);
  const draft = useControlDraftSession({
    targetKey,
    fieldKey: "pipe.signedFlow." + key,
    enabled: computed(() => flowConfigEnabled.value && signed.value),
    canonicalValue: computed(() => field.value.value),
    commit: (raw) => {
      const signedFlow = field.value.parse(raw);
      return signedFlow
        ? store.patchPipeGeometryStyle({ id: props.node.id, patch: { signedFlow } })
        : { status: "no-op" as const };
    },
  });
  return {
    key,
    draft,
    invalid: computed(() => draft.active.value && !field.value.parse(draft.value.value)),
  };
});
</script>
<template>
  <template v-if="geometry">
    <label :class="ui.rowCard"
      >{{ msg.flowEnabled }}
      <input
        type="checkbox"
        name="flowEnabled"
        :disabled="!editable"
        :checked="!!geometry.flowEnabled"
        @change="patch({ flowEnabled: ($event.target as HTMLInputElement).checked })"
      />
    </label>
    <p v-if="!geometry.flowEnabled" :class="ui.helperText">{{ msg.enableFlowHint }}</p>
    <section
      v-if="!signed"
      :class="[ui.card, 'ek-property-stack']"
      :aria-label="msg.directionControl"
    >
      <div :class="ui.fieldLabel">{{ msg.directionControl }}</div>
      <DataFieldPicker
        v-slot="{ field, offline }"
        :key="JSON.stringify(geometry.flowBinding)"
        :binding="geometry.flowBinding"
        :editable="flowConfigEnabled"
        @change="patch({ flowBinding: $event, flowActiveValues: [], flowReverseValues: [] })"
        ><p :class="ui.helperText">{{ msg.priority }}</p>
        <FlowValues
          v-for="row in projectPipeFlowConditions(geometry, field, msg, offline)"
          :key="row.key"
          :row="row"
          :node-id="node.id"
          :enabled="flowConfigEnabled"
      /></DataFieldPicker>
      <p v-if="!geometry.flowBinding" :class="ui.helperText">{{ msg.directionHint }}</p>
    </section>
    <section :class="[ui.card, 'ek-property-stack']" :aria-label="msg.speedMapping">
      <div :class="ui.fieldLabel">{{ msg.speedMapping }}</div>
      <label :class="ui.fieldLabel"
        >{{ msg.speedMode }}
        <select
          :class="ui.select"
          :disabled="!flowConfigEnabled"
          :aria-label="msg.speedMode"
          :value="geometry.flowSpeedMode ?? 'fixed'"
          @change="
            patch(
              ($event.target as HTMLSelectElement).value === 'signed'
                ? { flowSpeedMode: 'signed' }
                : ($event.target as HTMLSelectElement).value === 'value'
                  ? { flowSpeedMode: 'value' }
                  : { flowSpeedMode: 'fixed' },
            )
          "
        >
          <option value="fixed">{{ msg.speedModeFixed }}</option>
          <option value="value">{{ msg.speedModeValue }}</option>
          <option value="signed">{{ msg.signedFlow.mode }}</option>
        </select></label
      >
      <template v-if="signed">
        <p :class="ui.helperText">{{ msg.signedFlow.hint }}</p>
        <label v-for="{ key, draft, invalid } in signedFields" :key="key" :class="ui.fieldLabel"
          >{{ msg.signedFlow[key] }}
          <input
            :class="ui.input"
            :type="key === 'segments' ? 'text' : 'number'"
            min="0"
            step="any"
            :disabled="!flowConfigEnabled"
            :aria-label="msg.signedFlow[key]"
            :aria-invalid="invalid.value"
            :value="draft.value.value"
            @input="draft.onInput(($event.target as HTMLInputElement).value)"
            @blur="draft.onBlur"
            @keydown="draft.onKeydown"
          />
          <span v-if="invalid.value" :class="ui.helperText">{{ msg.signedFlow.invalid }}</span>
        </label></template
      >
      <DataFieldPicker
        v-if="follow"
        :key="JSON.stringify(geometry.flowSpeedBinding)"
        speed
        :binding="geometry.flowSpeedBinding"
        :editable="flowConfigEnabled"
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
          :disabled="!flowConfigEnabled"
          :aria-label="follow ? msg.maxSpeedLabel : msg.speedLabel"
          :value="flowSpeed.value.value"
          @input="flowSpeed.onInput(($event.target as HTMLInputElement).value)"
          @blur="flowSpeed.onBlur"
          @keydown="flowSpeed.onKeydown"
        />
      </label>
      <p :class="ui.helperText">{{ msg.speedValueHint }}</p>
    </section>
    <PathEffectPanel v-if="geometry.flowEnabled" :node="node" :editable="editable" />
  </template>
</template>
