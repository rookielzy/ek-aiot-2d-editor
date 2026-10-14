<script setup lang="ts">
import CatalogPicker from "./CatalogPicker.vue";
import type { CatalogDevice, CatalogPickerItem } from "@ek-aiot/2d-editor-core";
defineProps<{ deviceId: string; name: string; editable: boolean }>();
const emit = defineEmits<{ select: [item: CatalogDevice] }>();
function select(item: CatalogPickerItem) {
  emit("select", { deviceId: item.id, name: item.name });
}
</script>
<template>
  <CatalogPicker :selected-id="deviceId" :name="name" :editable="editable" @select="select" />
</template>
