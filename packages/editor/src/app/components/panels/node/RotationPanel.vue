<script setup lang="ts">
import {
  allowsIllustration,
  resolvePartMaterial as partMaterial,
  type CanvasPurpose,
} from "@ek-aiot/2d-editor-core";
import StylePanel from "./StylePanel.vue";
import { rotorLabels, restoredPumpRule, supportsStyleRules } from "@ek-aiot/2d-editor-core";
import BodyTransformPanel from "./BodyTransformPanel.vue";
import { computed, inject, onBeforeUnmount, watch } from "vue";
import { motionNavigationKey, rotationEditorKey } from "../../../rotationEditor";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";
import {
  ROTATION_LIMITS,
  feedbackPending,
  rotationProperty,
  getNodeDeviceBinding,
  rotationWithSpeed,
  type NodeInstance,
  type RotationRule,
} from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { getCanvasPurposeOption, isIllustrativeRotation } from "../../../utils/canvasPurpose";

const props = defineProps<{ node: NodeInstance; editable: boolean }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.sidebar);
const part = computed(
  () =>
    partMaterial(
      props.node,
      store.materials.find((m) => m.type === props.node.type),
    )?.impeller,
);
const saved = computed(() => props.node.motion?.rotation);
const bound = computed(
  () => !!getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id),
);
const pending = computed(
  () =>
    (saved.value?.target?.kind === "valve" && !rotationProperty(saved.value)) ||
    (!!rotationProperty(saved.value) &&
      !bound.value &&
      !(saved.value?.parameter?.source !== "constant" && saved.value?.parameter?.device)) ||
    feedbackPending(saved.value?.feedback, bound.value),
);
const defaults = computed(() => restoredPumpRule(part.value, saved.value, bound.value));
const editor = inject(rotationEditorKey)!;
const nav = inject(motionNavigationKey, null);
const purpose = computed<CanvasPurpose>(() => store.canvas.motion?.purpose ?? "monitoring");
const showIllustrationNotice = computed(
  () =>
    !allowsIllustration(purpose.value) &&
    (saved.value ? isIllustrativeRotation(saved.value) : props.node.type === "rect"),
);
const illustrationNoticeText = computed(() => {
  const label = getCanvasPurposeOption(purpose.value, runtime.messages.canvasSettings).label;
  return msg.value.illustrationBlockedNotice.replace("{purpose}", label);
});
const speed = useControlDraftSession({
  targetKey: computed(() => `node:${props.node.id}`),
  fieldKey: "motion.rotation.rpm",
  enabled: computed(() => props.editable && !!saved.value && !saved.value.parameter),
  canonicalValue: computed(() => String(saved.value?.rpm ?? 0)),
  commit(raw) {
    const rule = rotationWithSpeed(saved.value, raw);
    if (!props.editable || !rule) return { status: "no-op" as const };
    return store.setRotationRule(props.node.id, rule);
  },
});
const rpm = speed.value;
watch([speed.active, rpm], ([active, value]) => {
  editor.previewSpeed(props.node.id, active ? rotationWithSpeed(saved.value, value) : null);
});
onBeforeUnmount(() => editor.previewSpeed(props.node.id, null));
function save(rule: RotationRule | null) {
  if (!props.editable) return;
  store.setRotationRule(props.node.id, rule && { ...rule });
}
</script>
<template>
  <template v-if="node.type === 'rect' || saved">
    <div
      v-if="showIllustrationNotice"
      class="ek-motion-notice-bar"
      role="status"
      data-testid="illustration-blocked-notice"
      data-notice-scope="rotation"
    >
      <span>{{ illustrationNoticeText }}</span>
      <button
        type="button"
        class="ek-motion-notice-action"
        data-testid="goto-canvas-purpose"
        @click="nav?.openCanvasSettings?.()"
      >
        {{ msg.goToCanvasSettings }}
      </button>
    </div>
    <section v-if="saved" :class="[ui.card, 'ek-property-stack']">
      <strong>{{
        saved.target
          ? msg.rotationFeedback[
              saved.target.kind === "marker"
                ? "marker"
                : rotorLabels(node.type, saved.target, part).preset
            ]
          : saved.conditions
            ? msg.rotationFeedback.conditionGroups
            : saved.parameter
              ? msg.rotationFeedback.rotation
              : msg.rotationIllustration
      }}</strong>
      <span v-if="pending" :class="ui.helperText">{{
        saved.target?.kind === "valve" ? msg.rotationFeedback.pendingValve : msg.pendingFeedback
      }}</span>
      <span v-else-if="saved.feedback" class="break-all"
        >{{ msg.currentDevice }} · {{ saved.feedback.propertyId }} =
        {{ JSON.stringify(saved.feedback.running) }}</span
      >
      <span v-if="saved.parameter" class="break-all"
        >{{ msg.rotationFeedback[saved.parameter.target] }} ·
        {{ msg.rotationFeedback[saved.parameter.source] }} ·
        {{
          saved.parameter.source === "constant"
            ? saved.parameter.value + "°"
            : saved.parameter.propertyId
        }}
        · ({{ saved.pivotX }}%, {{ saved.pivotY }}%)</span
      >
      <span v-else-if="saved.target?.kind !== 'marker'"
        >{{ msg[saved.direction] }} · {{ saved.rpm }} rpm · ({{ saved.pivotX }}%,
        {{ saved.pivotY }}%)</span
      >
      <label class="flex items-center gap-2">
        <input
          name="rotationEnabled"
          type="checkbox"
          :checked="saved.enabled"
          :disabled="!editable || pending"
          @change="save({ ...saved, enabled: !saved.enabled })"
        />
        {{ msg.rotationEnabled }}
      </label>
      <template v-if="!saved.parameter && saved.target?.kind !== 'marker'"
        ><label :class="ui.fieldLabel"
          >{{ msg.rpm }}
          <input
            name="quickRpm"
            type="number"
            min="0"
            :max="ROTATION_LIMITS.rpm"
            step="any"
            :class="ui.input"
            :disabled="!editable"
            :value="rpm"
            @input="speed.onInput(($event.target as HTMLInputElement).value)"
            @blur="speed.onBlur"
            @keydown="speed.onKeydown"
          />
        </label>
        <input
          :ref="speed.rangeInputRef"
          name="rotationRange"
          type="range"
          min="0"
          :max="Math.max(120, saved.rpm)"
          :aria-label="msg.rotationRange"
          :disabled="!editable"
          :value="rpm"
        />
      </template>
      <div class="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          :disabled="!editable"
          name="editRotation"
          @click="editor.open(node.id, saved)"
          >{{ msg.editRotation }}</Button
        >
        <Button
          v-if="defaults"
          name="restorePump"
          type="button"
          size="sm"
          variant="outline"
          :disabled="!editable"
          @click="defaults && save(defaults)"
          >{{ msg.rotationFeedback[rotorLabels(node.type, saved.target, part).restore] }}</Button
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
      @click="editor.open(node.id)"
      >{{ msg.addRotation }}</Button
    >
  </template>
  <StylePanel
    v-if="supportsStyleRules(node.type)"
    :key="
      JSON.stringify([node.id, editable, node.motion?.styles, store.dataSources.bindings[node.id]])
    "
    :node="node"
    :editable="editable"
  />
  <BodyTransformPanel
    :key="JSON.stringify([node.id, editable, node.motion?.transform, store.canvas.motion?.purpose])"
    :node="node"
    :editable="editable"
  />
</template>
