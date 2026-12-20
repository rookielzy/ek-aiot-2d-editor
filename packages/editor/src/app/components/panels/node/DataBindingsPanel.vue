<script setup lang="ts">
import { motionNavigationKey } from "../../../rotationEditor";
import { supportsStyleRules } from "@ek-aiot/2d-editor-core";
import { inject, computed, ref, watch, shallowRef } from "vue";
import { useDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import {
  projectMeasurementPoints,
  type MeasurementField,
  type SelectedBindingTarget,
  getNodeDeviceBinding,
} from "@ek-aiot/2d-editor-core";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";

import MeasurementPointInspector from "./MeasurementPointInspector.vue";
import { Button } from "../../../../components/ui/button";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
  selectedBinding: SelectedBindingTarget;
}>();

const nav = inject(motionNavigationKey, null);
const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();

const nodeDataSourceBinding = computed(() => {
  void store.documentRevision;
  return getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id);
});
const deviceBound = computed(() => Boolean(nodeDataSourceBinding.value));
const deviceId = computed(() => nodeDataSourceBinding.value?.deviceId ?? "");
const enabled = computed(() => props.editable && deviceBound.value);
const dataBindingsMessages = computed(() => uiRuntime.messages.dataBindings);

const search = ref("");
const refresh = ref(0);
const realtime = useDeviceEndpoint(
  {
    service: computed(() => uiRuntime.dataSources?.service),
    revision: computed(() => uiRuntime.dataSources?.revision ?? "0:0"),
  },
  () => {
    const id = nodeDataSourceBinding.value?.connectionId;
    if (!id || !enabled.value) return undefined;
    return store.dataSources.connections[id];
  },
  "deviceRealtime",
  () => refresh.value,
);
const model = computed(() => {
  const binding = nodeDataSourceBinding.value;
  const cached =
    binding && uiRuntime.dataSources?.service.getEditRealtimeSample(binding.connectionId);
  const device = cached?.records.find((item) => item.deviceId === deviceId.value);
  return projectMeasurementPoints(
    device,
    props.node.businessData.dataBindings,
    uiRuntime.messages.dataSources.runningStatusLabel,
    search.value,
    props.selectedBinding?.nodeId === props.node.id ? props.selectedBinding.bindingId : undefined,
  );
});
const fields = computed(() => model.value.fields);
watch(
  model,
  ({ byKey }) => {
    uiRuntime.dataSources?.service.measurementDefaults.remember(
      props.node.id,
      props.node.businessData.dataBindings,
      byKey,
    );
  },
  { immediate: true },
);
const focusFieldTarget = shallowRef<SelectedBindingTarget>(null);
function toggle(field: MeasurementField, bindingId?: string) {
  if (!enabled.value) return;
  const nodeId = props.node.id;
  if (bindingId) store.removeNodeDataBinding({ nodeId, bindingId });
  else
    store.addNodeDataBinding({
      nodeId,
      propertyId: field.key,
      propertyName: field.label,
      unit: field.unit,
      showLabel: true,
    });
}

const selected = computed(() => model.value.selected);
const owner = computed(() => {
  const binding = nodeDataSourceBinding.value;
  if (!binding) return props.node.name;
  const name = uiRuntime.dataSources?.service.getDeviceName(binding.connectionId, binding.deviceId);
  return props.node.name + " · " + (name || binding.deviceId);
});
function select(bindingId?: string, focus = false) {
  const target = bindingId ? { nodeId: props.node.id, bindingId } : null;
  if (focus) focusFieldTarget.value = target;
  uiRuntime.dataSources?.selectMeasurement(target);
}
function changeField(key: string) {
  if (!enabled.value) return;
  const binding = uiRuntime.dataSources?.service.measurementDefaults.replacement(
    props.node.id,
    model.value,
    key,
  );
  if (binding) store.patchNodeDataBinding({ nodeId: props.node.id, binding });
}
function removeSelected() {
  if (enabled.value && selected.value)
    store.removeNodeDataBinding({ nodeId: props.node.id, bindingId: selected.value.id });
}
</script>
<template>
  <Button
    v-if="selected && enabled && nav && supportsStyleRules(node.type)"
    type="button"
    size="sm"
    variant="ghost"
    :name="'pointMotion-' + selected.propertyId"
    @click="nav.open(node.id, selected.propertyId)"
    >{{ uiRuntime.messages.sidebar.motionTab }}</Button
  >
  <MeasurementPointInspector
    v-if="selected"
    :key="selected.id"
    :focus-field="focusFieldTarget === selectedBinding"
    :node-id="node.id"
    :binding="selected"
    :enabled="enabled"
    :fields="fields"
    :owner="owner"
    :occupied="model.occupied"
    :on-back="() => select()"
    :on-change-field="changeField"
    :on-remove="removeSelected"
  />
  <section
    v-else
    class="ek-property-group ek-binding-card"
    :aria-label="dataBindingsMessages.title"
  >
    <div class="ek-binding-heading">
      <div :class="ui.fieldLabel">{{ dataBindingsMessages.title }}</div>
      <Button
        v-if="enabled"
        type="button"
        size="sm"
        variant="ghost"
        :disabled="!realtime"
        @click="refresh++"
        >{{
          realtime && !realtime.ok ? dataBindingsMessages.retry : dataBindingsMessages.refresh
        }}</Button
      >
    </div>
    <div v-if="!deviceBound" :class="ui.helperText">{{ dataBindingsMessages.bindDeviceFirst }}</div>
    <template v-else>
      <div v-if="!editable" :class="ui.helperText">{{ dataBindingsMessages.readonly }}</div>
      <div v-else-if="!realtime" role="status" :class="ui.helperText">
        {{ dataBindingsMessages.loadingProperties }}
      </div>
      <div v-else-if="!realtime.ok" role="status" :class="ui.helperText">
        {{ dataBindingsMessages.loadFailed }}
      </div>
      <div v-else-if="!fields.length" :class="ui.helperText">{{ dataBindingsMessages.empty }}</div>

      <div v-if="model.missing.length" role="status" class="ek-missing-points">
        <strong>{{ dataBindingsMessages.missing }}</strong>
        <div v-for="point in model.missing" :key="point.id">
          <div class="ek-point-name" :title="point.propertyId">
            {{ point.propertyName || point.propertyId }}
          </div>
          <div class="ek-binding-heading">
            <Button
              type="button"
              size="sm"
              variant="outline"
              :disabled="!enabled"
              @click="select(point.id, true)"
              >{{ dataBindingsMessages.replace }}</Button
            >
            <Button
              type="button"
              size="sm"
              variant="ghost"
              :disabled="!enabled"
              @click="
                enabled && store.removeNodeDataBinding({ nodeId: node.id, bindingId: point.id })
              "
              >{{ uiRuntime.messages.dataBindingCard.remove }}</Button
            >
          </div>
        </div>
      </div>
      <template v-if="fields.length">
        <input
          v-model="search"
          type="search"
          :class="ui.input"
          :aria-label="dataBindingsMessages.searchProperties"
          :placeholder="dataBindingsMessages.searchProperties"
        />
        <div v-if="!model.rows.length" :class="ui.helperText">
          {{ dataBindingsMessages.noMatches }}
        </div>
        <div
          v-for="{ field, point, label } in model.rows"
          :key="point?.id ?? field.key"
          class="ek-binding-heading"
        >
          <label class="ek-point-choice" :title="field.key">
            <input
              type="checkbox"
              :aria-label="label"
              :disabled="!enabled"
              :checked="!!point"
              @change="toggle(field, point?.id)"
            />
            <span class="ek-point-name">{{ label }}</span>
            <span class="ek-point-sample">{{ field.sample }}</span>
          </label>
          <Button
            v-if="enabled && nav && supportsStyleRules(node.type)"
            type="button"
            size="sm"
            variant="ghost"
            :name="'pointMotion-' + field.key"
            :aria-label="uiRuntime.messages.sidebar.motionTab + ' · ' + field.key"
            @click="nav.open(node.id, field.key)"
            >{{ uiRuntime.messages.sidebar.motionTab }}</Button
          >
          <Button
            v-if="point"
            type="button"
            size="icon"
            variant="ghost"
            :disabled="!enabled"
            :aria-label="uiRuntime.messages.dataBindingCard.settings + ' · ' + label"
            @click="select(point.id)"
            ><span aria-hidden="true">⚙</span></Button
          >
        </div>
      </template>
    </template>
  </section>
</template>
