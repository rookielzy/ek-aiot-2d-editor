<script setup lang="ts">
import PolicyFields from "./PolicyFields.vue";
import { updatePolicy, stylePolicy } from "@ek-aiot/2d-editor-core";
import MotionFieldPicker from "./MotionFieldPicker.vue";
import { shallowRef, computed, inject, onBeforeUnmount } from "vue";
import {
  getNodeDeviceBinding,
  styleRows,
  styleForm,
  moveStyle,
  editStyle,
  type StyleFields,
  MOTION_PREVIEW_RATES,
  type MotionPreview,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { rotationEditorKey } from "../../../rotationEditor";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
const props = defineProps<{ node: NodeInstance; editable: boolean; focusedRuleId?: string }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.sidebar);
const l = computed(() => msg.value.rotationFeedback);
const bound = computed(
  () => !!getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id),
);
const editor = inject(rotationEditorKey)!;
const rows = shallowRef(styleRows(props.node.motion?.styles));
const preview = shallowRef(editor.getStylePreview());
const form = computed(() =>
  styleForm(
    rows.value,
    l.value,
    bound.value,
    preview.value?.scope === "rule" ? preview.value.styles[0] : undefined,
    props.node.type,
  ),
);
const unsubscribe = editor.subscribe(() => {
  preview.value = editor.getStylePreview();
});
let drag = -1;
function stop() {
  editor.previewStyles(null);
}
function handleEscape(event: KeyboardEvent) {
  if (!preview.value) return;
  event.stopPropagation();
  stop();
}
onBeforeUnmount(() => {
  unsubscribe();
  stop();
});
onBeforeUnmount(
  editor.picker.subscribe((start) => {
    if ("deviceStates" in start && !rows.value.length) update(form.value.restoreStates());
    if ("blank" in start) update(form.value.add(start.propertyId, start.blank));
  }),
);
function update(next: StyleFields[]) {
  if (props.editable) {
    stop();
    rows.value = next;
  }
}
function play(index?: number) {
  if (props.editable && form.value.valid)
    editor.previewStyles(form.value.preview(props.node.id, index));
}
function save() {
  if (!props.editable || !form.value.valid) return;
  stop();
  store.setStyleRules(props.node.id, form.value.saved);
}
</script>
<template>
  <fieldset
    :disabled="!editable"
    :class="[ui.card, 'min-w-0 space-y-2']"
    @keydown.esc="handleEscape"
  >
    <legend v-if="!focusedRuleId">{{ form.stateTitle ?? l.styles }}</legend>
    <Button
      v-if="form.stateTitle && !focusedRuleId"
      name="restoreStates"
      size="sm"
      variant="outline"
      @click="update(form.restoreStates())"
      >{{ l.restoreStates }}</Button
    >
    <p v-if="rows.length && !focusedRuleId" class="text-xs">
      {{ l.styleHelp }} {{ !bound && rows.some((r) => !r.device) ? l.unboundStyle : "" }}
    </p>
    <template v-for="(row, i) in rows" :key="row.id">
      <section
        v-if="!focusedRuleId || row.id === focusedRuleId"
        class="min-w-0 space-y-2 rounded border p-2"
        @dragover.prevent
        @drop.prevent="
          update(moveStyle(rows, drag, i));
          drag = -1;
        "
      >
        <div
          v-if="!focusedRuleId"
          :draggable="editable"
          class="cursor-grab break-all font-medium"
          @dragstart="
            drag = i;
            $event.dataTransfer?.setData('text/plain', row.id);
          "
          @dragend="drag = -1"
        >
          ⠿ {{ i + 1 }} · {{ row.name }} ({{ row.priority }})
        </div>
        <div v-if="!focusedRuleId" class="flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="outline"
            :name="'style-up-' + i"
            :disabled="!i"
            @click="update(moveStyle(rows, i, i - 1))"
            >{{ l.up }}</Button
          >
          <Button
            size="sm"
            variant="outline"
            :disabled="i === rows.length - 1"
            @click="update(moveStyle(rows, i, i + 1))"
            >{{ l.down }}</Button
          >
          <Button size="sm" variant="outline" @click="update(rows.filter((r) => r !== row))">{{
            l.remove
          }}</Button>
        </div>
        <details open>
          <summary class="cursor-pointer text-xs">{{ l.condition }} · {{ row.propertyId }}</summary>
          <PolicyFields
            :prefix="'style-' + i"
            :rows="stylePolicy(row, l).rows"
            :labels="l"
            :change="
              (entry, choice, text) =>
                update(
                  rows.map((item, index) =>
                    index === i
                      ? { ...item, policies: updatePolicy(item.policies, entry, choice, text) }
                      : item,
                  ),
                )
            "
          />
          <MotionFieldPicker
            :title="l.independentCondition"
            motion-slot="style"
            :editable="editable"
            :binding="row.device ? { ...row.device, propertyId: row.propertyId } : undefined"
            @change="update(form.source(i, $event))"
          />
          <div class="grid grid-cols-2 gap-2">
            <div
              v-for="{ key, choices, color } in form.fields[i]"
              :key="key"
              class="min-w-0 text-xs"
            >
              <input
                v-if="color && key !== 'second'"
                type="checkbox"
                :aria-label="l.styleEnabled + ' ' + l[key]"
                :checked="!!row[key]"
                @change="
                  update(
                    editStyle(
                      rows,
                      i,
                      key,
                      ($event.target as HTMLInputElement).checked ? '#16a34a' : '',
                    ),
                  )
                "
              />
              <label
                >{{ l[key] }}
                <select
                  v-if="choices"
                  :class="ui.select"
                  :name="'style-' + key + '-' + i"
                  :value="row[key]"
                  @change="
                    update(editStyle(rows, i, key, ($event.target as HTMLSelectElement).value))
                  "
                >
                  <option v-for="option in choices" :key="option" :value="option">
                    {{ l[option] }}
                  </option>
                </select>
                <input
                  v-else-if="!color || row[key]"
                  :class="ui.input"
                  :type="color ? 'color' : 'text'"
                  :name="'style-' + key + '-' + i"
                  :value="row[key]"
                  @input="
                    update(editStyle(rows, i, key, ($event.target as HTMLInputElement).value))
                  "
                />
              </label>
            </div>
          </div>
        </details>
        <p data-style-decisions="" class="break-words text-xs">
          {{ l.simulated }} · {{ form.reasons[i] }}
        </p>
        <Button
          v-if="!focusedRuleId"
          size="sm"
          variant="outline"
          :disabled="!form.valid"
          :name="'soloStyle-' + i"
          @click="play(i)"
          >{{ l.solo }}</Button
        >
      </section>
    </template>
    <p v-if="!form.valid" role="alert">{{ l.invalidStyles }}</p>
    <div class="flex flex-wrap gap-1">
      <Button
        v-if="!focusedRuleId"
        name="addStyle"
        size="sm"
        variant="outline"
        @click="update(form.add())"
        >{{ l.addStyle }}</Button
      >
      <Button
        v-if="rows.length && !focusedRuleId"
        name="previewStyles"
        size="sm"
        variant="outline"
        :disabled="!form.valid"
        @click="play()"
        >{{ msg.previewRotation }}</Button
      >
      <Button
        v-if="rows.length || node.motion?.styles"
        name="applyStyles"
        size="sm"
        :disabled="!form.valid"
        @click="save"
        >{{ msg.applyRotation }}</Button
      >
    </div>
    <div v-if="preview" class="flex flex-wrap gap-1">
      <label
        >{{ l.simulated }} · {{ msg.previewRate
        }}<select
          :value="preview.rate"
          @change="
            editor.controlTransform({
              rate: Number(($event.target as HTMLSelectElement).value) as MotionPreview['rate'],
            })
          "
        >
          <option v-for="rate in MOTION_PREVIEW_RATES" :key="rate">{{ rate }}</option>
        </select></label
      >
      <Button size="sm" @click="editor.controlTransform({ paused: !preview.paused })">{{
        preview.paused ? msg.resumeRotation : msg.pauseRotation
      }}</Button>
      <Button size="sm" @click="editor.controlTransform('reset')">{{ msg.resetRotation }}</Button>
      <Button size="sm" name="stopStyles" @click="stop">{{ l.stopRotation }}</Button>
    </div>
  </fieldset>
</template>
