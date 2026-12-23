<script setup lang="ts">
import PolicyFields from "./PolicyFields.vue";
import { updatePolicy, numericPolicy } from "@ek-aiot/2d-editor-core";
import MotionFieldPicker from "./MotionFieldPicker.vue";
import { computed, inject, reactive, onBeforeUnmount, watch } from "vue";
import {
  liquidEditor,
  fillDraft,
  meterPointInputs,
  fillKinds,
  fillInputs,
  decodeFill,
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
const draft = reactive(fillDraft(props.node.type, props.node.motion?.rangeFill));
const masks = computed(() => liquidEditor(draft.parts, runtime.locale === "en-US"));
const rule = computed(() => decodeFill(props.node.type, draft));
const missing = computed(
  () =>
    !!draft.pointId && !props.node.businessData.dataBindings.some((b) => b.id === draft.pointId),
);
const ready = computed(
  () =>
    (!!draft.device || !!getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)) &&
    !!draft.propertyId.trim() &&
    !missing.value,
);
const stop = () => editor.previewFill(props.node.id, null);
watch(draft, stop);
watch(missing, stop);
onBeforeUnmount(stop);
function save(remove = false) {
  if (!props.editable || (!remove && (!rule.value || !ready.value))) return;
  stop();
  store.setRangeFill(props.node.id, remove ? null : rule.value);
}
</script>
<template>
  <fieldset :disabled="!editable" :class="[ui.card, 'ek-property-stack min-w-0']">
    <label :class="ui.fieldLabel"
      >{{
        node.type === "air_receiver_tank"
          ? labels.pressure
          : draft.kind === "meter"
            ? labels.meter
            : labels.rangeFill
      }}
      <select v-model="draft.kind" :class="ui.select" name="fillKind">
        <option v-for="k in fillKinds(node.type)" :key="k" :value="k">{{ labels[k] }}</option>
      </select></label
    >
    <label v-if="draft.kind === 'level' || draft.kind === 'volume'" :class="ui.rowCard"
      >{{ labels.flowReverse }}<input v-model="draft.reverse" type="checkbox"
    /></label>
    <details v-if="draft.kind === 'level' || draft.kind === 'volume'" class="min-w-0">
      <summary class="cursor-pointer">{{ masks.title }}</summary>
      <div v-for="row in masks.rows" :key="row.id" class="grid min-w-0 gap-1 py-1">
        <label :class="ui.fieldLabel"
          >{{ masks.names[row.id] }}
          <select
            :class="ui.select"
            :name="'clip-' + row.id"
            :value="row.kind"
            @change="draft.parts = row.select(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="(name, key) in masks.kinds" :key="key" :value="key">{{ name }}</option>
          </select></label
        >
        <label v-if="row.hint" :class="ui.fieldLabel"
          >{{ row.hint }}
          <select
            v-if="row.kind === 'part'"
            :class="ui.select"
            :name="'clipData-' + row.id"
            :value="row.data"
            @change="draft.parts = row.change(($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="(name, key) in masks.names"
              :key="key"
              :value="key"
              :disabled="key === row.id"
            >
              {{ name }}
            </option>
          </select>
          <input
            v-else
            :class="ui.input"
            :name="'clipData-' + row.id"
            :value="row.data"
            @input="draft.parts = row.change(($event.target as HTMLInputElement).value)"
        /></label>
        <label
          ><input
            type="checkbox"
            :name="'hide-' + row.id"
            :checked="!!row.hidden"
            @change="draft.parts = row.toggle()"
          />
          {{ masks.hide }} · {{ masks.names[row.id] }}</label
        >
      </div>
      <p v-if="masks.error" role="alert">{{ masks.error }}</p>
    </details>
    <PolicyFields
      prefix="fill"
      :rows="numericPolicy(draft.policies, labels).rows"
      :labels="labels"
      :change="
        (entry, choice, text) =>
          (draft.policies = updatePolicy(draft.policies, entry, choice, text))
      "
    />
    <MotionFieldPicker
      :title="labels.independentParameter"
      motion-slot="parameter"
      :editable="editable"
      :binding="draft.device ? { ...draft.device, propertyId: draft.propertyId } : undefined"
      @change="
        (binding) => {
          draft.device = binding
            ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
            : undefined;
          draft.propertyId = binding?.propertyId ?? '';
        }
      "
    />
    <div class="grid grid-cols-2 gap-2">
      <label
        v-for="f in fillInputs(draft.kind).filter((f) => !draft.device || f.key !== 'propertyId')"
        :key="f.key"
        :class="[ui.fieldLabel, 'min-w-0']"
        >{{ labels[f.label] }}
        <input
          :class="ui.input"
          :name="'fill-' + f.key"
          :type="f.type"
          :step="f.type === 'number' ? 'any' : undefined"
          :value="draft[f.key]"
          @input="draft[f.key] = ($event.target as HTMLInputElement).value"
      /></label>
    </div>
    <template v-if="draft.kind === 'meter'">
      <label :class="ui.fieldLabel"
        >{{ labels.meterPoint }}
        <select v-model="draft.pointId" name="meterPoint" :class="ui.select">
          <option value="">{{ labels.meterNone }}</option>
          <option v-if="missing" :value="draft.pointId">{{ draft.pointId }}</option>
          <option v-for="b in node.businessData.dataBindings" :key="b.id" :value="b.id">
            {{ b.propertyName }} ({{ b.propertyId }})
          </option>
        </select></label
      >
      <p v-if="missing" role="alert">{{ labels.meterMissing }} · {{ draft.pointId }}</p>
      <p :class="ui.helperText">{{ labels.meterHint }}</p>
      <template v-if="draft.pointId && !missing">
        <label v-for="f in meterPointInputs" :key="f.key" :class="ui.fieldLabel"
          >{{ labels[f.label] }}
          <input
            :class="ui.input"
            :type="f.type"
            :name="f.key"
            :value="draft[f.key]"
            @input="draft[f.key] = ($event.target as HTMLInputElement).value"
        /></label>
        <label :class="ui.rowCard"
          >{{ labels.meterBold }}<input v-model="draft.bold" type="checkbox" name="meterBold"
        /></label>
        <label :class="ui.fieldLabel"
          >{{ labels.meterRoll
          }}<input
            :class="ui.input"
            name="meterRoll"
            type="number"
            min="0"
            max="10000"
            :value="draft.rollMs"
            @input="draft.rollMs = ($event.target as HTMLInputElement).value"
        /></label> </template
    ></template>
    <p v-if="!missing && (!rule || !ready)" :class="ui.helperText">
      {{ !rule ? labels.invalidNumber : labels.fillPending }}
    </p>
    <div class="ek-property-stack">
      <Button
        type="button"
        variant="outline"
        name="fillPreview"
        :disabled="!rule || missing"
        @click="
          editable &&
          rule &&
          editor.previewFill(node.id, rule, draft.sample ? Number(draft.sample) : null)
        "
        >{{ labels.fillPreview }}</Button
      >
      <Button variant="outline" type="button" @click="stop">{{ labels.fillStop }}</Button>
      <Button type="button" name="fillApply" :disabled="!rule || !ready" @click="save()">{{
        labels.fillApply
      }}</Button>
      <Button
        v-if="node.motion?.rangeFill"
        type="button"
        variant="destructive"
        name="fillRemove"
        @click="save(true)"
        >{{ labels.remove }}</Button
      >
    </div>
  </fieldset>
</template>
