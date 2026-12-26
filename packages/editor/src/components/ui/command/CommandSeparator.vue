<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { cn } from "../utils";

const props = withDefaults(defineProps<{ class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});
</script>

<template>
  <div role="separator" :class="cn('ek-ui-command-separator', props.class)" />
</template>
