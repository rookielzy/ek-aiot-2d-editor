<script setup lang="ts">
import { computed, ref, watch, shallowRef } from "vue";
import { useDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import {
  projectMeasurementPoints,
  replaceMeasurementField,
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
  defaults: Map<string, MeasurementField>;
}>();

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
  );
});
const fields = computed(() => model.value.fields);
watch(
  fields,
  (items) => {
    for (const field of items) props.defaults.set(field.key, field);
  },
  { immediate: true },
);
const repair = shallowRef<SelectedBindingTarget>(null);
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

const selected = computed(() =>
  props.node.businessData.dataBindings.find((p) => p.id === props.selectedBinding?.bindingId),
);
const occupied = computed(
  () =>
    new Set(
      props.node.businessData.dataBindings
        .filter((p) => p.id !== selected.value?.id)
        .map((p) => p.propertyId),
    ),
);
const owner = computed(() => {
  const b = nodeDataSourceBinding.value;
  const deviceName = b && uiRuntime.dataSources?.service.getDeviceName(b.connectionId, b.deviceId);
  return props.node.name + " · " + (deviceName || deviceId.value);
});
function select(bindingId?: string, focus = false) {
  const target = bindingId ? { nodeId: props.node.id, bindingId } : null;
  if (focus) repair.value = target;
  uiRuntime.dataSources?.selectMeasurement(target);
}
function changeField(key: string) {
  const binding = selected.value;
  const field = fields.value.find((f) => f.key === key);
  if (!enabled.value || !binding || !field || occupied.value.has(key)) return;
  store.patchNodeDataBinding({
    nodeId: props.node.id,
    binding: replaceMeasurementField(binding, field, props.defaults.get(binding.propertyId)),
  });
}
function removeSelected() {
  if (enabled.value && selected.value)
    store.removeNodeDataBinding({ nodeId: props.node.id, bindingId: selected.value.id });
}
</script>
<template>
  <MeasurementPointInspector
    v-if="selected"
    :key="selected.id"
    :focus-field="repair === selectedBinding"
    :node-id="node.id"
    :binding="selected"
    :enabled="enabled"
    :fields="fields"
    :owner="owner"
    :occupied="occupied"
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
