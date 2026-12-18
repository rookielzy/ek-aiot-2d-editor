<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ROTATION_LIMITS,
  DEFAULT_ROTATION,
  type NodeInstance,
  type RotationRule,
} from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{ node: NodeInstance; editable: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.sidebar);
const saved = computed(() => props.node.motion?.rotation);
const draft = ref<RotationRule | null>(null);
watch(
  () => [props.editable, JSON.stringify(saved.value)].join(),
  () => {
    draft.value = null;
  },
);

function save(rule: RotationRule | null) {
  if (!props.editable) return;
  const result = store.setRotationRule(props.node.id, rule && { ...rule });
  if (result.status !== "failed") draft.value = null;
}
</script>
<template>
  <label :class="ui.fieldLabel"
    >{{ msg.canvasPurpose }}
    <select
      name="purpose"
      :class="ui.select"
      :disabled="!editable"
      :value="store.canvas.motion?.purpose ?? 'monitoring'"
      @change="
        editable &&
        store.setCanvasPurpose(
          ($event.target as HTMLSelectElement).value === 'process' ? 'process' : 'monitoring',
        )
      "
    >
      <option value="monitoring">{{ msg.monitoring }}</option>
      <option value="process">{{ msg.processDisplay }}</option>
    </select>
  </label>
  <p :class="ui.helperText">{{ msg.rotationHint }}</p>
  <form
    v-if="draft"
    :class="[ui.card, 'ek-property-stack']"
    @submit.prevent="save(draft)"
    @keydown.esc.stop.prevent="draft = null"
  >
    <strong>{{ msg.rotationIllustration }}</strong>
    <label :class="ui.fieldLabel"
      >{{ msg.rotationDirection }}
      <select v-model="draft.direction" name="direction" :disabled="!editable" :class="ui.select">
        <option value="clockwise">{{ msg.clockwise }}</option>
        <option value="counterclockwise">{{ msg.counterclockwise }}</option>
      </select>
    </label>
    <label v-for="key in ['rpm', 'pivotX', 'pivotY'] as const" :key="key" :class="ui.fieldLabel"
      >{{ msg[key] }}
      <input
        v-model.number="draft[key]"
        :name="key"
        type="number"
        required
        min="0"
        :max="ROTATION_LIMITS[key]"
        step="any"
        :class="ui.input"
        :disabled="!editable"
      />
    </label>
    <div class="flex flex-wrap gap-2">
      <Button name="applyRotation" size="sm" type="submit" :disabled="!editable">{{
        msg.applyRotation
      }}</Button>
      <Button size="sm" type="button" variant="outline" @click="draft = null">{{
        msg.cancelRotation
      }}</Button>
    </div>
  </form>
  <section v-else-if="saved" :class="[ui.card, 'ek-property-stack']">
    <strong>{{ msg.rotationIllustration }}</strong>
    <span
      >{{ msg[saved.direction] }} · {{ saved.rpm }} rpm · ({{ saved.pivotX }}%,
      {{ saved.pivotY }}%)</span
    >
    <label class="flex items-center gap-2">
      <input
        name="rotationEnabled"
        type="checkbox"
        :checked="saved.enabled"
        :disabled="!editable"
        @change="save({ ...saved, enabled: !saved.enabled })"
      />
      {{ msg.rotationEnabled }}
    </label>
    <div class="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        :disabled="!editable"
        name="editRotation"
        @click="draft = { ...saved }"
        >{{ msg.editRotation }}</Button
      >
      <Button
        name="deleteRotation"
        type="button"
        size="sm"
        variant="ghost"
        :disabled="!editable"
        @click="save(null)"
        >{{ msg.deleteRotation }}</Button
      >
    </div>
  </section>
  <Button
    v-else
    name="addRotation"
    type="button"
    size="sm"
    :disabled="!editable"
    @click="draft = { ...DEFAULT_ROTATION }"
    >{{ msg.addRotation }}</Button
  >
</template>
