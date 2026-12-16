<script setup lang="ts">
import { computed } from "vue";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { DataBindingItem } from "../../../../types/schema";
import {
  useDataBindingDraft,
  type DataBindingDraftField,
} from "../../../composables/useDataBindingDrafts";

import PropertyCatalogPicker from "./PropertyCatalogPicker.vue";
import { getNodeDeviceBinding, type CatalogProperty } from "@ek-aiot/2d-editor-core";
const props = defineProps<{
  nodeId: string;
  deviceId: string;
  connectionId?: string | null;
  binding: DataBindingItem;
  enabled: boolean;
  onRemove: (bindingId: string) => void;
}>();
const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const msg = computed(() => uiRuntime.messages.dataBindingCard);
const title = computed(
  () => props.binding.propertyName || props.binding.propertyId || msg.value.fallbackTitle,
);
const { sessions, commitDiscrete } = useDataBindingDraft({
  nodeId: computed(() => props.nodeId),
  binding: computed(() => props.binding),
  enabled: computed(() => props.enabled),
  patchBinding: (binding) => store.patchNodeDataBinding({ nodeId: props.nodeId, binding }),
  resolveFreshBinding: () =>
    store.nodes
      .find((n) => n.id === props.nodeId)
      ?.businessData.dataBindings.find((b) => b.id === props.binding.id) ?? null,
});
function select(item: CatalogProperty) {
  if (
    !props.enabled ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== props.nodeId
  )
    return;
  const node = store.nodes.find((n) => n.id === props.nodeId);
  const currentDeviceId =
    getNodeDeviceBinding({ dataSources: store.dataSources }, props.nodeId)?.deviceId ??
    node?.businessData.deviceInfo.deviceId;
  if (!node || currentDeviceId !== props.deviceId) return;
  const current = node.businessData.dataBindings.find((b) => b.id === props.binding.id);
  if (!current) return;
  for (const session of Object.values(sessions)) session.cancel();
  store.patchNodeDataBinding({
    nodeId: props.nodeId,
    binding: {
      ...current,
      propertyId: item.propertyId,
      propertyName: item.name?.trim() || current.propertyName,
      relativeVisual: { ...current.relativeVisual },
      format: { ...current.format, unit: item.unit ?? current.format.unit },
    },
  });
}
type FieldSpec = {
  field: DataBindingDraftField;
  label: string;
  type?: string;
  min?: number;
  step?: number;
  wide?: boolean;
};
const fields = computed<FieldSpec[]>(() => [
  { field: "propertyName", label: msg.value.propertyName },
  { field: "x", label: "X", type: "number" },
  { field: "y", label: "Y", type: "number" },
  { field: "fontSize", label: msg.value.fontSize, type: "number", min: 8, step: 1 },
  { field: "fill", label: msg.value.color, type: "color" },
  { field: "fontFamily", label: msg.value.fontFamily, wide: true },
  { field: "unit", label: msg.value.unit },
  { field: "precision", label: msg.value.precision, type: "number", min: 0, step: 1 },
  { field: "prefix", label: msg.value.prefix },
  { field: "suffix", label: msg.value.suffix },
]);
</script>

<template>
  <section class="ek-binding-card" :class="ui.card" :aria-label="title">
    <div class="ek-binding-heading">
      <div class="min-w-0 flex-1 truncate font-medium" :title="title">{{ title }}</div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        :disabled="!enabled"
        @click="onRemove(binding.id)"
        >{{ msg.remove }}</Button
      >
    </div>
    <PropertyCatalogPicker
      :device-id="deviceId"
      :connection-id="connectionId ?? null"
      :property-id="binding.propertyId"
      :name="binding.propertyName"
      :editable="enabled"
      @select="select"
    />
    <details>
      <summary :class="ui.helperText">{{ uiRuntime.messages.deviceBinding.manualBinding }}</summary>
      <label
        ><div :class="ui.fieldLabel">{{ msg.propertyId }}</div>
        <input
          :class="ui.input"
          :disabled="!enabled"
          :value="sessions.propertyId.value.value"
          @input="sessions.propertyId.onInput(($event.target as HTMLInputElement).value)"
          @blur="sessions.propertyId.onBlur()"
          @keydown="sessions.propertyId.onKeydown($event)"
      /></label>
    </details>
    <div class="ek-binding-fields">
      <label
        v-for="spec in fields"
        :key="spec.field"
        class="block"
        :class="spec.wide ? 'ek-binding-field-wide' : ''"
      >
        <div :class="ui.fieldLabel">{{ spec.label }}</div>
        <input
          :ref="spec.type === 'color' ? sessions[spec.field].colorInputRef : undefined"
          :class="spec.type === 'color' ? ui.inputCompact : ui.input"
          :type="spec.type ?? 'text'"
          :min="spec.min"
          :step="spec.step"
          :disabled="!enabled"
          :value="sessions[spec.field].value.value"
          @input="
            spec.type !== 'color' &&
            sessions[spec.field].onInput(($event.target as HTMLInputElement).value)
          "
          @blur="spec.type !== 'color' && sessions[spec.field].onBlur()"
          @keydown="spec.type !== 'color' && sessions[spec.field].onKeydown($event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ msg.align }}</div>
        <select
          :aria-label="msg.align"
          :class="ui.select"
          :disabled="!enabled"
          :value="binding.relativeVisual.align"
          @change="
            commitDiscrete(
              'align',
              ($event.target as HTMLSelectElement)
                .value as DataBindingItem['relativeVisual']['align'],
            )
          "
        >
          <option value="left">{{ msg.alignLeft }}</option>
          <option value="center">{{ msg.alignCenter }}</option>
          <option value="right">{{ msg.alignRight }}</option>
        </select>
      </label>
      <label :class="ui.rowCard">
        <div :class="ui.fieldLabel">{{ msg.visible }}</div>
        <input
          type="checkbox"
          :disabled="!enabled"
          :checked="binding.relativeVisual.visible"
          @change="commitDiscrete('visible', ($event.target as HTMLInputElement).checked)"
        />
      </label>
    </div>
  </section>
</template>
