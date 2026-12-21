<script setup lang="ts">
import { ref } from "vue";
import type { PipeDataFieldBinding } from "@ek-aiot/2d-editor-core";
import DataFieldPicker from "./DataFieldPicker.vue";
const props = defineProps<{
  title: string;
  editable: boolean;
  motionSlot: "feedback" | "parameter" | "style";
  binding?: PipeDataFieldBinding;
}>();
const emit = defineEmits<{ change: [binding: PipeDataFieldBinding | null] }>();
const open = ref(!!props.binding);
</script>
<template>
  <details :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>{{ title }}</summary>
    <DataFieldPicker
      v-if="open"
      :editable="editable"
      :binding="binding"
      :motion-slot="motionSlot"
      @change="emit('change', $event)"
    />
  </details>
</template>
