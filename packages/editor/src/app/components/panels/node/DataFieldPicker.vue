<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  rotationInputField,
  resolvePipeFieldSelection,
  projectPipeFields,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import DeviceSelect from "../../dataSources/DeviceSelect.vue";
import { Button } from "../../../../components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
} from "../motion/motionUiHelpers";

const EMPTY_VALUE = EMPTY_SELECT_VALUE;

const props = defineProps<{
  binding?: PipeDataFieldBinding;
  editable: boolean;
  motionSlot?: "feedback" | "parameter" | "style";
  speed?: boolean;
}>();
const emit = defineEmits<{ sample: []; change: [binding: PipeDataFieldBinding | null] }>();
const runtime = useEditorUiRuntime();
const store = useEditorScopedStore();
const ds = computed(() => runtime.messages.dataSources);
const msg = computed(() => runtime.messages.pipeStyle);
const connections = computed(() => {
  void store.documentRevision;
  return Object.values(store.dataSources.connections);
});
const draft = ref<Pick<PipeDataFieldBinding, "connectionId" | "deviceId"> | null>(null);
const refresh = ref(0);
const selection = computed(() =>
  resolvePipeFieldSelection(connections.value, props.binding, draft.value),
);
const changing = computed(() => !!props.binding && draft.value !== null);
const active = computed(() => selection.value.active);
const device = computed(() => selection.value.device);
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
watch(realtime, (result) => {
  if (result?.ok) emit("sample");
});
const items = computed(() => (list.value?.ok ? list.value.records : []));
const selected = computed(() => items.value.find((item) => item.deviceId === device.value));
const model = computed(() => {
  void realtime.value;
  void runtime.dataSources?.state;
  return projectPipeFields(
    endpoint.service.value,
    props.binding,
    active.value?.id,
    device.value,
    ds.value.runningStatusLabel,
  );
});
const fields = computed(() => {
  const slot = props.motionSlot;
  return slot
    ? model.value.fields.filter((field) => rotationInputField(slot, field))
    : model.value.fields;
});
const field = computed(() => model.value.field);
const offline = computed(
  () =>
    selection.value.missingSource ||
    Boolean(
      realtime.value && !realtime.value.ok && active.value?.id === props.binding?.connectionId,
    ),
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
  draft.value = changing.value ? null : (props.binding ?? null);
}
function handleSourceSelect(value: unknown): void {
  draft.value = { connectionId: decodeSelectValue(value), deviceId: "" };
}
function choose(value: unknown): void {
  const propertyId = decodeSelectValue(value);
  if (!props.editable || !active.value || !device.value || !propertyId) return;
  const connectionId = active.value.id;
  const deviceId = device.value;
  draft.value = null;
  if (
    connectionId === props.binding?.connectionId &&
    deviceId === props.binding.deviceId &&
    propertyId === props.binding.propertyId
  )
    return;
  emit("change", { connectionId, deviceId, propertyId });
}
</script>
<template>
  <div class="ek-property-stack" data-testid="data-field-picker">
    <template v-if="binding">
      <strong class="break-words text-xs">{{
        [
          selection.saved?.name ?? binding.connectionId,
          endpoint.service.value?.getDeviceName(binding.connectionId, binding.deviceId) ||
            binding.deviceId,
          field?.label ?? binding.propertyId,
        ].join(" / ")
      }}</strong>
      <p v-if="selection.missingSource" :class="ui.warningText">{{ msg.missingSource }}</p>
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
          data-ek-ui-control=""
          :disabled="!editable || !selection.ready.length"
          :aria-expanded="changing"
          @click="toggleChange"
          >{{ changing ? runtime.messages.deviceBinding.cancelChange : msg.changeField }}</Button
        >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-ek-ui-control=""
          :disabled="!editable"
          @click="emit('change', null)"
          >{{ msg.clearField }}</Button
        >
      </div>
    </template>
    <Button
      v-if="!selection.ready.length || selection.missingSource"
      type="button"
      size="sm"
      data-ek-ui-control=""
      class="w-full"
      :disabled="!editable"
      @click="runtime.dataSources?.openDataSourcesPanel()"
      >{{ ds.bindingOpenDataSources }}</Button
    >
    <Select
      v-if="selection.picking && selection.ready.length > 1"
      :model-value="encodeSelectValue(active?.id ?? '')"
      :disabled="!editable"
      @update:model-value="handleSourceSelect"
    >
      <SelectTrigger
        size="sm"
        :aria-label="ds.bindingSourceLabel"
        data-testid="data-field-source-select"
      >
        <SelectValue :placeholder="ds.bindingSourcePlaceholder" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem :value="EMPTY_VALUE">{{ ds.bindingSourcePlaceholder }}</SelectItem>
        <SelectItem v-for="c in selection.ready" :key="c.id" :value="c.id">
          {{ c.name }}
        </SelectItem>
      </SelectContent>
    </Select>
    <template v-if="selection.picking && active">
      <p v-if="selection.ready.length === 1" :class="ui.helperText">{{ active.name }}</p>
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
          @select="draft = { connectionId: active.id, deviceId: $event.deviceId }"
        />
      </template>
      <template v-if="device && editable">
        <p v-if="!realtime" :class="ui.helperText">{{ msg.loading }}</p>
        <template v-else-if="realtime.ok">
          <p v-if="!fields.length" :class="ui.helperText">
            {{ runtime.messages.dataBindings.empty }}
          </p>
          <Select
            v-else
            :model-value="EMPTY_VALUE"
            :disabled="!editable"
            @update:model-value="choose"
          >
            <SelectTrigger size="sm" :aria-label="msg.field" data-testid="data-field-item-select">
              <SelectValue :placeholder="msg.selectField" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="EMPTY_VALUE">{{ msg.selectField }}</SelectItem>
              <SelectItem v-for="f in fields" :key="f.key" :value="f.key">
                {{ speed && f.valueType === "number" ? "★ " : ""
                }}{{ [f.label, f.sample, types[f.valueType]].join(" · ") }}
              </SelectItem>
            </SelectContent>
          </Select>
        </template>
      </template>
    </template>
    <p v-if="error" role="status" :class="ui.warningText">{{ error }}</p>
    <Button
      v-if="active && editable && (error || selection.picking)"
      type="button"
      variant="ghost"
      size="sm"
      data-ek-ui-control=""
      :disabled="!list || (!!device && !realtime)"
      @click="refresh++"
      >{{
        error ? runtime.messages.dataBindings.retry : runtime.messages.dataBindings.refresh
      }}</Button
    >
    <slot v-if="binding" :field="field" :offline="offline" />
  </div>
</template>
