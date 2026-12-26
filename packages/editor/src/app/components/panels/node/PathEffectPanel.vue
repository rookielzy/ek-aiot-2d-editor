<script setup lang="ts">
import {
  defaultTrace,
  defaultFlowStyle,
  flowKinds,
  pathFields,
  pathValue,
  type FlowStyle,
  type PathTrace,
} from "@ek-aiot/2d-editor-core";
import { computed } from "vue";
import type { NodeInstance } from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";
import IllustrationBlockedNotice from "./IllustrationBlockedNotice.vue";
const props = defineProps<{ node: NodeInstance; editable: boolean; trace?: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);
const flow = computed(
  () => props.node.geometryData?.flowStyle ?? defaultFlowStyle(props.node.visual.strokeWidth),
);
const rule = computed(() =>
  props.trace ? (props.node.motion?.trace ?? defaultTrace) : flow.value,
);
const enabled = computed(() => props.editable && (!props.trace || !!props.node.motion?.trace));
function update(patch: Partial<PathTrace & FlowStyle>) {
  if (!enabled.value) return { status: "no-op" as const };

  return "kind" in rule.value
    ? store.patchPipeGeometryStyle({
        id: props.node.id,
        patch: { flowStyle: { ...flow.value, ...patch } },
      })
    : store.setTrace(props.node.id, { ...rule.value, ...patch });
}
function selectKind(raw: string) {
  const kind = flowKinds.find((k) => k === raw);
  if (kind) update({ kind });
}
const fields = computed(() => pathFields(rule.value));
const drafts = fields.value.map(({ key }, i) => {
  const field = computed(() => fields.value[i]!);
  const draft = useControlDraftSession({
    targetKey: computed(() => "node:" + props.node.id),
    fieldKey: (props.trace ? "trace." : "flow.") + key,
    enabled,
    canonicalValue: computed(() => String(field.value.value)),
    commit(raw) {
      const n = pathValue(field.value, raw);
      return n === null ? { status: "no-op" as const } : update({ [key]: n });
    },
  });
  return { key, draft };
});
</script>
<template>
  <section :class="[ui.card, 'ek-property-stack']">
    <label v-if="trace" :class="ui.rowCard"
      >{{ labels.trace }}
      <input
        name="pathTrace"
        type="checkbox"
        :checked="!!node.motion?.trace"
        :disabled="!editable"
        @change="editable && store.setTrace(node.id, node.motion?.trace ? null : defaultTrace)"
      />
    </label>
    <label v-else :class="ui.fieldLabel"
      >{{ labels.flowStyle }}
      <select
        name="flowStyle"
        :class="ui.select"
        :value="flow.kind"
        :disabled="!editable"
        @change="selectKind(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="kind in flowKinds" :key="kind" :value="kind">
          {{ labels[kind === "pulse" ? "flowPulse" : kind] }}
        </option>
      </select>
    </label>
    <template v-if="!trace || node.motion?.trace">
      <IllustrationBlockedNotice v-if="trace" scope="trace" />
      <p v-if="trace" :class="ui.helperText">{{ labels.traceHint }}</p>
      <label :class="ui.fieldLabel">
        {{ labels.color }}
        <input
          type="color"
          :disabled="!enabled"
          :value="rule.color"
          @change="update({ color: ($event.target as HTMLInputElement).value })"
        />
      </label>
      <label
        v-if="
          trace ||
          (!node.geometryData?.flowBinding && node.geometryData?.flowSpeedMode !== 'signed')
        "
        :class="ui.rowCard"
        >{{ labels.flowReverse
        }}<input
          type="checkbox"
          :disabled="!enabled"
          :checked="rule.reverse"
          @change="update({ reverse: ($event.target as HTMLInputElement).checked })"
      /></label>
      <label v-for="({ key, draft }, i) in drafts" :key="key" :class="ui.fieldLabel"
        >{{ labels[key] }}
        <input
          type="number"
          step="any"
          :min="fields[i]!.min"
          :max="fields[i]!.max"
          :class="ui.input"
          :disabled="!enabled"
          :value="draft.value.value"
          :aria-invalid="pathValue(fields[i]!, draft.value.value) === null"
          @input="draft.onInput(($event.target as HTMLInputElement).value)"
          @blur="draft.onBlur"
          @keydown="draft.onKeydown"
        />
      </label>
    </template>
  </section>
</template>
