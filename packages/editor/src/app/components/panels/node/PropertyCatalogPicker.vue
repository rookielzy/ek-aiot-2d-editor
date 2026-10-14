<script setup lang="ts">
import { computed, ref } from "vue";
import type { CatalogProperty, CatalogPickerItem } from "@ek-aiot/2d-editor-core";
import CatalogPicker from "./CatalogPicker.vue";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
const props = defineProps<{
  deviceId: string;
  propertyId: string;
  name: string;
  editable: boolean;
  adding?: boolean;
  label?: string;
}>();
const emit = defineEmits<{ select: [item: CatalogProperty]; cancel: [] }>();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.dataBindings);
const manual = ref("");
const validManual = computed(() => Boolean(manual.value.trim()) && !manual.value.includes(":"));
function select(item: CatalogPickerItem) {
  emit("select", { propertyId: item.id, name: item.name, unit: item.unit });
}
function confirm() {
  if (props.editable && validManual.value) emit("select", { propertyId: manual.value.trim() });
}
</script>
<template>
  <CatalogPicker
    :property-device-id="deviceId"
    :selected-id="propertyId"
    :name="name"
    :editable="editable"
    :auto-open="adding"
    :label="label ?? msg.selectProperty"
    @select="select"
  />
  <template v-if="adding">
    <details>
      <summary :class="ui.helperText">{{ runtime.messages.deviceBinding.manualBinding }}</summary>
      <label :class="ui.fieldLabel"
        >{{ runtime.messages.dataBindingCard.propertyId }}
        <input
          v-model="manual"
          :class="ui.input"
          :disabled="!editable"
          @keydown.enter.prevent.stop="confirm"
        />
      </label>
      <div v-if="manual.includes(':')" role="alert" :class="ui.helperText">
        {{ msg.invalidPropertyId }}
      </div>
      <button
        type="button"
        :class="ui.buttonSecondaryCompact"
        :disabled="!editable || !validManual"
        @click="confirm"
      >
        {{ msg.confirmManual }}
      </button>
    </details>
    <button type="button" :class="ui.buttonSecondaryCompact" @click="emit('cancel')">
      {{ msg.cancelSelection }}
    </button>
  </template>
</template>
