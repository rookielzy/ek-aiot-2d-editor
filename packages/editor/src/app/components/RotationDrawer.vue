<script setup lang="ts">
import { resolvePartMaterial as partMaterial } from "@ek-aiot/2d-editor-core";

import { allowsIllustration } from "@ek-aiot/2d-editor-core";

import ConditionFields from "./ConditionFields.vue";
import { triggerForm, conditionForm } from "@ek-aiot/2d-editor-core";
import PolicyFields from "./panels/node/PolicyFields.vue";
import MotionFieldPicker from "./panels/node/MotionFieldPicker.vue";
import IllustrationBlockedNotice from "./panels/node/IllustrationBlockedNotice.vue";
import { useDeviceEndpoint } from "../composables/useDeviceEndpoint";
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import {
  MOTION_PREVIEW_RATES,
  MOTION_PREVIEW_SCOPES,
  pivotControls,
  canPreviewRotation,
  feedbackPending,
  rotationFeedbackOptions,
  rotationFormFields,
  getNodeDeviceBinding,
  restoreShellFocus,
  type MotionPreview,
} from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import { Button } from "../../components/ui/button";
import { editorUiClassNames as ui } from "../editorUiClassNames";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";
import { rotationEditorKey } from "../rotationEditor";

const props = defineProps<{ editable: boolean; panelOpen: boolean }>();
const editor = inject(rotationEditorKey)!;
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.sidebar);
const draft = shallowRef(editor.getSnapshot());
const trigger = computed(() =>
  triggerForm(
    draft.value?.values.conditions,
    draft.value?.values.trigger,
    msg.value.rotationFeedback.conditionLocale,
    editor.changeTrigger,
  ),
);
const form = ref<HTMLFormElement>();
const target = computed(() => store.nodes.find((n) => n.id === draft.value?.nodeId));
function changeDriver(event: Event) {
  const mode = (event.target as HTMLSelectElement).value;
  if (mode === "feedback" || mode === "auto" || mode === "conditions")
    editor.driver(mode, binding.value);
}
const feedback = computed(() => draft.value?.values.feedback);
const binding = computed(
  () => draft.value && getNodeDeviceBinding({ dataSources: store.dataSources }, draft.value.nodeId),
);
const numeric = computed(() => !!draft.value && draft.value.values.parameterSource !== "constant");
const pending = computed(
  () =>
    feedbackPending(feedback.value, !!binding.value) ||
    (numeric.value && !binding.value && !draft.value?.values.parameterDevice) ||
    (draft.value?.values.target?.kind === "valve" && !draft.value.values.parameterField),
);
const endpoint = {
  service: computed(() => runtime.dataSources?.service),
  revision: computed(() => runtime.dataSources?.revision ?? "0:0"),
};
const independent = computed(() => feedback.value?.device);
const remote = useDeviceEndpoint(
  endpoint,
  () =>
    props.editable && independent.value
      ? store.dataSources.connections[independent.value.connectionId]
      : undefined,
  "deviceRealtime",
);
const realtime = useDeviceEndpoint(
  endpoint,
  () =>
    props.editable &&
    ((feedback.value && !independent.value) ||
      (numeric.value && !draft.value?.values.parameterDevice)) &&
    binding.value
      ? store.dataSources.connections[binding.value.connectionId]
      : undefined,
  "deviceRealtime",
);
const options = computed(() => {
  const source = binding.value;
  const sample = source && runtime.dataSources?.service.getEditRealtimeSample(source.connectionId);
  const records = realtime.value?.ok ? realtime.value.records : sample?.records;
  const local = rotationFeedbackOptions(
    records?.find((item) => item.deviceId === source?.deviceId),
    feedback.value,
    runtime.messages.dataSources.runningStatusLabel,
    draft.value?.values.parameterField,
  );
  const device = independent.value;
  if (!device) return local;
  const other = remote.value?.ok
    ? remote.value.records
    : runtime.dataSources?.service.getEditRealtimeSample(device.connectionId)?.records;
  return {
    ...rotationFeedbackOptions(
      other?.find((item) => item.deviceId === device.deviceId),
      feedback.value,
      runtime.messages.dataSources.runningStatusLabel,
    ),
    numericFields: local.numericFields,
  };
});
const material = computed(() =>
  partMaterial(
    target.value,
    store.materials.find((m) => m.type === target.value?.type),
  ),
);
const pivot = computed(
  () =>
    draft.value &&
    target.value &&
    pivotControls(
      draft.value.values,
      target.value.visual,
      material.value?.[draft.value.values.target?.kind === "valve" ? "valveHandle" : "impeller"],
    ),
);
const fields = computed(
  () =>
    draft.value &&
    rotationFormFields(
      draft.value.values,
      options.value,
      msg.value.rotationFeedback,
      target.value?.type,
      runtime.dataSources?.service,
      material.value?.impeller,
    ),
);
const rule = computed(() => draft.value && editor.rule(!!binding.value));
const valid = computed(() => !!rule.value);
const unsubscribe = editor.subscribe(() => {
  draft.value = editor.getSnapshot();
});
onBeforeUnmount(() => {
  unsubscribe();
  editor.close();
});

let shell: HTMLElement | null = null;
watch(
  () => (props.editable ? draft.value?.leaving : undefined),
  async (leaving) => {
    await nextTick();
    if (leaving === undefined) {
      if (props.editable && shell)
        restoreShellFocus(shell.querySelector("[name=editRotation], [name=addRotation]"), shell);
      shell = null;
      return;
    }
    shell = form.value?.closest<HTMLElement>(".ek-shell") ?? null;
    const field = editor.getSnapshot()?.focusField;
    const control = field && form.value?.elements.namedItem(field);
    if (!leaving && control instanceof HTMLElement) {
      for (let parent = control.parentElement; parent; parent = parent.parentElement)
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      control.focus();
      return;
    }
    form.value
      ?.querySelector<HTMLElement>(
        leaving
          ? "[name=continueRotation]"
          : "[name=parameterField], [name=rotationTarget], [name=parameterSource], [name=feedbackField]",
      )
      ?.focus();
  },
);
watch([() => props.editable, () => props.panelOpen, () => store.selectedNodeIds], () => {
  if (
    !props.editable ||
    !props.panelOpen ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== draft.value?.nodeId
  )
    editor.requestClose();
});
function submit() {
  const rule = editor.rule(!!binding.value);
  if (!props.editable || !draft.value || !target.value || !rule) return;
  const result = store.setRotationRule(draft.value.nodeId, rule);
  if (result.status !== "failed") editor.close();
}
function resume() {
  if (!draft.value) return;
  store.setSelectedNodeIds([draft.value.nodeId]);
  editor.resumeEditing();
}
</script>
<template>
  <form
    v-if="draft && fields && editable"
    ref="form"
    class="ek-rotation-drawer"
    role="dialog"
    :aria-label="fields.title"
    @submit.prevent="submit"
    @keydown.esc.stop.prevent="draft.leaving ? resume() : editor.requestClose()"
  >
    <header class="ek-shell-panel-heading">
      <span>{{ fields.title }} · {{ target?.name }}</span>
      <label v-if="!draft.leaving">
        <input
          type="checkbox"
          name="draftEnabled"
          :disabled="pending"
          :checked="!pending && draft.values.enabled"
          @change="editor.change({ enabled: ($event.target as HTMLInputElement).checked })"
        />
        {{ msg.rotationEnabled }}
      </label>
    </header>
    <div v-if="draft.leaving" class="ek-rotation-actions">
      <p>{{ msg.leaveRotation }}</p>
      <Button name="saveRotation" size="sm" type="submit" :disabled="!valid">{{
        msg.saveRotation
      }}</Button>
      <Button
        name="discardRotation"
        size="sm"
        type="button"
        variant="outline"
        @click="editor.close"
        >{{ msg.discardRotation }}</Button
      >
      <Button name="continueRotation" size="sm" type="button" variant="outline" @click="resume">{{
        msg.continueRotation
      }}</Button>
    </div>
    <template v-else>
      <div class="ek-rotation-fields">
        <component
          :is="i ? 'details' : 'div'"
          v-for="(items, i) in [fields.controls, fields.advanced]"
          v-show="items.length"
          :key="i"
          :class="i ? 'ek-motion-advanced' : 'contents'"
        >
          <summary v-if="i">{{ msg.rotationFeedback.advanced }} · {{ fields.summary }}</summary>
          <label v-for="{ key, label, choices, table } in items" :key="key" :class="ui.fieldLabel">
            {{ label }}
            <select
              v-if="choices"
              :name="key"
              :class="ui.select"
              :value="draft.values[key]"
              @change="editor.change({ [key]: ($event.target as HTMLSelectElement).value })"
            >
              <option v-for="choice in choices" :key="choice.key" :value="choice.key">
                {{ choice.label }}
              </option>
            </select>
            <input
              v-else
              :name="key"
              :type="table ? 'text' : 'number'"
              :maxlength="table ? 2048 : undefined"
              step="any"
              :required="!table"
              :class="ui.input"
              :value="draft.values[key]"
              @keydown.enter.prevent
              @input="editor.change({ [key]: ($event.target as HTMLInputElement).value })"
            />
          </label>
          <svg
            v-if="i && fields.curve"
            viewBox="-2 -2 104 44"
            class="h-20 w-full"
            role="img"
            :aria-label="msg.rotationFeedback.easing"
          >
            <path d="M0 0 V40 H100" stroke="currentColor" opacity=".35" fill="none" />
            <polyline
              :points="fields.curve"
              stroke="currentColor"
              stroke-width="1.5"
              fill="none"
            /></svg
        ></component>
        <PolicyFields
          :rows="fields.policy.rows"
          :labels="msg.rotationFeedback"
          :change="editor.changePolicy"
        />
        <MotionFieldPicker
          v-if="numeric && !fields.limitSamples"
          :title="msg.rotationFeedback.independentParameter"
          motion-slot="parameter"
          :editable="editable"
          :binding="
            draft.values.parameterDevice
              ? { ...draft.values.parameterDevice, propertyId: draft.values.parameterField }
              : undefined
          "
          @change="editor.changeSource('parameter', $event)"
        />
        <p v-if="pending && draft.values.target?.kind === 'valve'" :class="ui.helperText">
          {{ msg.rotationFeedback.pendingValve }}
        </p>
        <MotionFieldPicker
          v-if="
            draft.values.rotationTarget === 'rpm' && draft.values.directionSource !== 'constant'
          "
          :title="msg.rotationDirection"
          motion-slot="parameter"
          :editable="editable"
          :binding="
            draft.values.directionDevice
              ? { ...draft.values.directionDevice, propertyId: draft.values.directionField }
              : undefined
          "
          @change="editor.changeSource('direction', $event)"
        />
        <p v-for="note in fields.notes" :key="note" class="break-words" role="status">{{ note }}</p>
        <p v-if="fields.error" role="alert">{{ fields.error }}</p>
        <label :class="ui.fieldLabel"
          >{{ msg.rotationDriver }}
          <select
            :disabled="draft.values.target?.kind === 'valve'"
            name="rotationDriver"
            :class="ui.select"
            :value="draft.values.conditions ? 'conditions' : feedback ? 'feedback' : 'auto'"
            @change="changeDriver"
          >
            <option value="conditions">{{ msg.rotationFeedback.conditionGroups }}</option>
            <option value="auto" :disabled="!!draft.values.target">
              {{ numeric ? msg.rotationFeedback.ungated : msg.autonomous }}
            </option>
            <option value="feedback">
              {{ independent ? msg.rotationFeedback.independentFeedback : msg.currentDevice }}
            </option>
          </select>
        </label>
        <ConditionFields
          v-if="draft.values.conditions"
          :refresh="editor.refreshConditions"
          :row="
            conditionForm(
              draft.values.conditions,
              msg.rotationFeedback.conditionLocale,
              runtime.dataSources?.service,
              editor.changeConditions,
            )
          "
        />
        <fieldset v-if="trigger" class="grid min-w-0 gap-2">
          <label class="grid gap-1"
            >{{ trigger.title
            }}<select
              class="w-full"
              name="triggerMode"
              :value="trigger.mode"
              @change="trigger.select(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="option in trigger.options" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select></label
          >
          <label v-for="field in trigger.inputs" :key="field.key" class="grid min-w-0 gap-1"
            >{{ field.label
            }}<input
              class="w-full"
              type="number"
              step="any"
              :name="field.key"
              :value="field.value"
              @input="field.input(($event.target as HTMLInputElement).value)"
          /></label>
        </fieldset>
        <template v-if="feedback">
          <MotionFieldPicker
            :title="msg.rotationFeedback.independentFeedback"
            motion-slot="feedback"
            :editable="editable"
            :binding="
              independent && feedback.propertyId
                ? { ...independent, propertyId: feedback.propertyId }
                : undefined
            "
            @change="editor.changeSource('feedback', $event)"
          />
          <label v-if="!independent" :class="ui.fieldLabel"
            >{{ msg.feedbackField }}
            <select
              name="feedbackField"
              :class="ui.select"
              :value="feedback.propertyId ?? ''"
              @change="
                editor.changeFeedback(
                  ($event.target as HTMLSelectElement).value
                    ? { propertyId: ($event.target as HTMLSelectElement).value }
                    : {},
                )
              "
            >
              <option value="">—</option>
              <option v-for="field in options.fields" :key="field.key" :value="field.key">
                {{ field.label }}
              </option>
            </select>
          </label>
          <label v-for="name in ['running', 'offline'] as const" :key="name" :class="ui.fieldLabel"
            >{{ name === "running" ? msg.runningValue : msg.offlineValue }}
            <select
              :name="name + 'Value'"
              :class="ui.select"
              :value="JSON.stringify(feedback[name]) ?? ''"
              :disabled="
                !options.choices.length || (name === 'offline' && feedback.running === undefined)
              "
              @change="
                editor.changeMatch(name, options.value(($event.target as HTMLSelectElement).value))
              "
            >
              <option value="">—</option>
              <option
                v-for="entry in options.choices"
                :key="entry.key"
                :value="entry.key"
                :disabled="name === 'offline' && entry.value === feedback.running"
              >
                {{ entry.label }}
              </option>
            </select>
          </label>
          <p v-if="pending" :class="ui.helperText">{{ msg.pendingFeedback }}</p>
          <p v-if="binding && realtime && !options.fields.length" :class="ui.helperText">
            {{ msg.feedbackMissing }}
          </p>
        </template>
        <label
          v-if="
            draft.values.target?.kind !== 'marker' &&
            draft.values.directionSource === 'constant' &&
            draft.values.rotationTarget === 'rpm'
          "
          :class="ui.fieldLabel"
          >{{ msg.rotationDirection }}
          <select
            :value="draft.values.direction"
            name="direction"
            :class="ui.select"
            @change="
              editor.change({
                direction:
                  ($event.target as HTMLSelectElement).value === 'clockwise'
                    ? 'clockwise'
                    : 'counterclockwise',
              })
            "
          >
            <option value="clockwise">{{ msg.clockwise }}</option>
            <option value="counterclockwise">{{ msg.counterclockwise }}</option>
          </select>
        </label>
        <template v-if="pivot">
          <p :class="ui.helperText">{{ msg.rotationFeedback.dragPivot }}</p>
          <div class="grid grid-cols-3 gap-1">
            <Button
              v-for="p in pivot.grid"
              :key="p.name"
              type="button"
              size="sm"
              :name="p.name"
              :variant="p.active ? undefined : 'outline'"
              :title="p.label"
              :aria-label="p.label"
              :aria-pressed="p.active"
              @click="editor.change(p.values)"
              >{{ p.active ? "●" : "○" }}</Button
            >
          </div>
          <Button
            type="button"
            variant="outline"
            name="resetPivot"
            size="sm"
            @click="editor.change(pivot.reset)"
            >{{ msg.rotationFeedback.resetPivot }}</Button
          >
          <label v-for="f in pivot.local" :key="f.name" :class="ui.fieldLabel"
            >{{ msg.rotationFeedback.localPivot }} {{ f.axis }}
            <input
              :class="ui.input"
              type="number"
              step="any"
              required
              :name="f.name"
              :value="f.value"
              @keydown.enter.prevent
              @input="editor.change(f.change(($event.target as HTMLInputElement).value))"
          /></label>
        </template>
        <label v-for="key in fields.fields" :key="key" :class="ui.fieldLabel"
          >{{ msg[key] }}
          <input
            :value="draft.values[key]"
            :name="key"
            type="number"
            required
            :min="fields.externalPivot ? undefined : 0"
            :max="fields.externalPivot ? undefined : 100"
            step="any"
            :class="ui.input"
            @keydown.enter.prevent
            @input="editor.change({ [key]: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <IllustrationBlockedNotice
          scope="rotation-drawer"
          :visible="
            !numeric &&
            draft.values.directionSource === 'constant' &&
            !feedback &&
            !draft.values.conditions
          "
          @before-navigate="editor.requestClose()"
        />
      </div>
      <div v-if="draft.preview" class="ek-rotation-actions">
        <span :class="ui.helperText">{{ msg.previewSource }}</span>
        <label
          v-if="
            draft.values.directionSource !== 'constant' && draft.values.rotationTarget === 'rpm'
          "
          :class="ui.fieldLabel"
          >{{ msg.rotationFeedback.directionSample
          }}<input
            name="directionSample"
            type="number"
            step="any"
            :class="ui.input"
            :value="draft.preview.directionSample"
            @input="
              editor.play({
                directionSample:
                  ($event.target as HTMLInputElement).value === ''
                    ? undefined
                    : ($event.target as HTMLInputElement).valueAsNumber,
              })
            "
        /></label>
        <label v-if="fields.limitSamples" :class="ui.fieldLabel"
          >{{ msg.feedbackSample }}
          <select
            name="limitSample"
            :class="ui.select"
            :value="draft.preview.limitSample"
            @change="editor.changeLimitSample(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="item in fields.limitSamples" :key="item.key" :value="item.key">
              {{ item.label }}
            </option>
          </select></label
        >
        <label v-else-if="numeric" :class="ui.fieldLabel"
          >{{ msg.rotationFeedback.numericSample }}
          <input
            name="numericSample"
            type="number"
            step="any"
            :class="ui.input"
            :value="draft.preview.numericSample"
            @input="
              editor.play({
                numericSample:
                  ($event.target as HTMLInputElement).value === ''
                    ? undefined
                    : ($event.target as HTMLInputElement).valueAsNumber,
              })
            "
          />
        </label>
        <label v-if="feedback" :class="ui.fieldLabel"
          >{{ msg.feedbackSample }}
          <select
            name="feedbackSample"
            :class="ui.select"
            :value="JSON.stringify(draft.preview.sample)"
            @change="
              editor.play({
                sample: fields.samples.value(($event.target as HTMLSelectElement).value) ?? null,
              })
            "
          >
            <option v-for="entry in fields.samples.choices" :key="entry.key" :value="entry.key">
              {{ entry.label }}
            </option>
            <option value="null">{{ msg.rotationFeedback.empty }}</option>
          </select>
        </label>
        <select
          name="previewScope"
          :aria-label="msg.previewScope"
          :value="draft.preview.scope"
          :class="ui.select"
          @change="
            editor.play({
              scope: ($event.target as HTMLSelectElement).value as MotionPreview['scope'],
            })
          "
        >
          <option v-for="scope in MOTION_PREVIEW_SCOPES" :key="scope" :value="scope">
            {{ msg[scope] }}
          </option>
        </select>
        <select
          :aria-label="msg.previewRate"
          :value="draft.preview.rate"
          :class="ui.select"
          @change="
            editor.play({
              rate: Number(($event.target as HTMLSelectElement).value) as MotionPreview['rate'],
            })
          "
        >
          <option v-for="rate in MOTION_PREVIEW_RATES" :key="rate" :value="rate">
            {{ rate }}×
          </option>
        </select>
        <Button
          size="sm"
          type="button"
          :name="draft.preview.paused ? 'resumeRotation' : 'pauseRotation'"
          @click="editor.play({ paused: !draft.preview.paused })"
          >{{ draft.preview.paused ? msg.resumeRotation : msg.pauseRotation }}</Button
        >
        <template v-if="fields.fixed">
          <Button
            size="sm"
            type="button"
            variant="outline"
            name="stopRotation"
            @click="editor.control('stop')"
            >{{ msg.rotationFeedback.stopRotation }}</Button
          >
          <Button
            size="sm"
            type="button"
            variant="outline"
            name="triggerRotation"
            @click="editor.control('trigger')"
            >{{ msg.rotationFeedback.triggerRotation }}</Button
          >
        </template>
        <Button
          size="sm"
          type="button"
          variant="outline"
          name="resetRotation"
          @click="editor.reset"
          >{{ msg.resetRotation }}</Button
        >
        <Button
          size="sm"
          type="button"
          variant="outline"
          name="exitRotation"
          @click="editor.exit"
          >{{ msg.exitRotation }}</Button
        >
      </div>
      <footer class="ek-rotation-actions">
        <Button
          v-if="!draft.preview"
          size="sm"
          type="button"
          name="previewRotation"
          variant="outline"
          :disabled="!canPreviewRotation(rule, allowsIllustration(store.canvas.motion?.purpose))"
          @click="editor.play()"
          >{{ msg.previewRotation }}</Button
        >
        <Button
          size="sm"
          type="button"
          name="cancelRotation"
          variant="outline"
          @click="editor.requestClose"
          >{{ msg.cancelRotation }}</Button
        >
        <Button size="sm" type="submit" name="applyRotation" :disabled="!valid">{{
          msg.applyRotation
        }}</Button>
      </footer>
    </template>
  </form>
</template>
