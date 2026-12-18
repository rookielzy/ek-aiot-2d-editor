<script setup lang="ts">
import { computed, ref } from "vue";
import {
  hasStandardDeviceEndpoints,
  projectDeviceFields,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import DeviceSelect from "../../dataSources/DeviceSelect.vue";
import { Button } from "../../../../components/ui/button";

const props = defineProps<{ binding?: PipeDataFieldBinding; editable: boolean; speed?: boolean }>();
const emit = defineEmits<{ change: [binding: PipeDataFieldBinding | null] }>();
const runtime = useEditorUiRuntime();
const store = useEditorScopedStore();
const ds = computed(() => runtime.messages.dataSources);
const msg = computed(() => runtime.messages.pipeStyle);
const connections = computed(() => {
  void store.documentRevision;
  return Object.values(store.dataSources.connections);
});
const ready = computed(() =>
  connections.value.filter(hasStandardDeviceEndpoints).sort((a, b) => a.name.localeCompare(b.name)),
);
const saved = computed(() => connections.value.find((c) => c.id === props.binding?.connectionId));
const changing = ref(false);
const source = ref(props.binding?.connectionId ?? "");
const device = ref(props.binding?.deviceId ?? "");
const refresh = ref(0);
const picking = computed(() => !props.binding || changing.value);
const active = computed(() =>
  picking.value && ready.value.length === 1
    ? ready.value[0]
    : ready.value.find((c) => c.id === source.value),
);
const endpoint = {
  service: computed(() => runtime.dataSources?.service),
  revision: computed(() => runtime.dataSources?.revision ?? "0:0"),
};
const list = useDeviceEndpoint(
  endpoint,
  () => (props.editable ? active.value : undefined),
  "deviceList",
  () => refresh.value,
);
const realtime = useDeviceEndpoint(
  endpoint,
  () => (props.editable && device.value ? active.value : undefined),
  "deviceRealtime",
  () => refresh.value,
);
const items = computed(() => (list.value?.ok ? list.value.records : []));
const selected = computed(() => items.value.find((item) => item.deviceId === device.value));
function fieldsFor(connectionId: string | undefined, deviceId: string) {
  void realtime.value;
  const record = connectionId
    ? endpoint.service.value
        ?.getEditRealtimeSample(connectionId)
        ?.records.find((item) => item.deviceId === deviceId)
    : undefined;
  return projectDeviceFields(record, ds.value.runningStatusLabel);
}
const fields = computed(() => fieldsFor(active.value?.id, device.value));
const field = computed(() =>
  props.binding
    ? fieldsFor(props.binding.connectionId, props.binding.deviceId).find(
        (f) => f.key === props.binding?.propertyId,
      )
    : undefined,
);
const missingSource = computed(
  () => props.binding && !ready.value.some((c) => c.id === props.binding?.connectionId),
);
const error = computed(() =>
  list.value && !list.value.ok
    ? list.value.message
    : realtime.value && !realtime.value.ok
      ? realtime.value.message
      : null,
);
const types = computed(() => ({
  string: ds.value.requestTypeString,
  boolean: ds.value.requestTypeBoolean,
  number: ds.value.requestTypeNumber,
}));
function toggleChange() {
  source.value = props.binding?.connectionId ?? "";
  device.value = props.binding?.deviceId ?? "";
  changing.value = !changing.value;
}
function choose(propertyId: string) {
  if (!props.editable || !active.value || !device.value || !propertyId) return;
  changing.value = false;
  if (
    active.value.id === props.binding?.connectionId &&
    device.value === props.binding.deviceId &&
    propertyId === props.binding.propertyId
  )
    return;
  emit("change", { connectionId: active.value.id, deviceId: device.value, propertyId });
}
</script>
<template>
  <div class="ek-property-stack">
    <template v-if="binding">
      <strong class="break-words">{{
        [
          saved?.name ?? binding.connectionId,
          endpoint.service.value?.getDeviceName(binding.connectionId, binding.deviceId) ||
            binding.deviceId,
          field?.label ?? binding.propertyId,
        ].join(" / ")
      }}</strong>
      <p v-if="missingSource" :class="ui.warningText">{{ msg.missingSource }}</p>
      <p v-else-if="!changing && realtime?.ok && !field" :class="ui.warningText">
        {{ msg.missingField }}
      </p>
      <p v-if="speed && field && field.valueType !== 'number'" :class="ui.warningText">
        {{ msg.speedHint }}
      </p>
      <div class="ek-device-actions">
        <Button
          type="button"
          size="sm"
          variant="outline"
          :disabled="!editable || !ready.length"
          :aria-expanded="changing"
          @click="toggleChange"
          >{{ changing ? runtime.messages.deviceBinding.cancelChange : msg.changeField }}</Button
        >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          :disabled="!editable"
          @click="emit('change', null)"
          >{{ msg.clearField }}</Button
        >
      </div>
    </template>
    <Button
      v-if="!ready.length || missingSource"
      type="button"
      size="sm"
      :disabled="!editable"
      @click="runtime.dataSources?.openDataSourcesPanel()"
      >{{ ds.bindingOpenDataSources }}</Button
    >
    <select
      v-if="picking && ready.length > 1"
      :class="ui.select"
      :aria-label="ds.bindingSourceLabel"
      :disabled="!editable"
      :value="active?.id ?? ''"
      @change="
        source = ($event.target as HTMLSelectElement).value;
        device = '';
      "
    >
      <option value="">{{ ds.bindingSourcePlaceholder }}</option>
      <option v-for="c in ready" :key="c.id" :value="c.id">{{ c.name }}</option>
    </select>
    <template v-if="picking && active">
      <p v-if="ready.length === 1" :class="ui.helperText">{{ active.name }}</p>
      <p v-if="!list && editable" :class="ui.helperText">{{ ds.bindingDeviceLoading }}</p>
      <template v-else-if="list?.ok">
        <p v-if="!items.length" :class="ui.helperText">{{ ds.bindingDeviceListEmpty }}</p>
        <DeviceSelect
          v-else
          :key="active.id"
          :items="items"
          :value="selected ?? null"
          :label="ds.bindingDeviceSearch"
          :empty="ds.bindingDeviceEmpty"
          :disabled="!editable"
          @select="device = $event.deviceId"
        />
      </template>
      <template v-if="device && editable">
        <p v-if="!realtime" :class="ui.helperText">{{ msg.loading }}</p>
        <template v-else-if="realtime.ok">
          <p v-if="!fields.length" :class="ui.helperText">
            {{ runtime.messages.dataBindings.empty }}
          </p>
          <select
            v-else
            :aria-label="msg.field"
            :class="ui.select"
            value=""
            @change="choose(($event.target as HTMLSelectElement).value)"
          >
            <option value="">{{ msg.selectField }}</option>
            <option v-for="f in fields" :key="f.key" :value="f.key">
              {{ speed && f.valueType === "number" ? "★ " : ""
              }}{{ [f.label, f.sample, types[f.valueType]].join(" · ") }}
            </option>
          </select>
        </template>
      </template>
    </template>
    <p v-if="error" role="status" :class="ui.warningText">{{ error }}</p>
    <Button
      v-if="active && editable && (error || picking)"
      type="button"
      variant="ghost"
      size="sm"
      :disabled="!list || (!!device && !realtime)"
      @click="refresh++"
      >{{
        error ? runtime.messages.dataBindings.retry : runtime.messages.dataBindings.refresh
      }}</Button
    >
    <slot v-if="binding" :field="field" />
  </div>
</template>
