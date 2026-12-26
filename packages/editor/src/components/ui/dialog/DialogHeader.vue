<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { cn } from "../utils";

const props = withDefaults(defineProps<{ class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});
</script>

<template>
  <div :class="cn('ek-ui-dialog-header', props.class)">
    <slot />
  </div>
</template>
