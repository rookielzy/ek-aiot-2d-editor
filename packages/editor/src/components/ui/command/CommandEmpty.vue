<script setup lang="ts">
import { computed, inject, type HTMLAttributes } from "vue";

import { cn } from "../utils";
import { commandContextKey } from "./context";

const props = withDefaults(defineProps<{ class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});

const context = inject(commandContextKey);
const isEmpty = computed(() => (context ? !context.hasVisibleItems() : false));
</script>

<template>
  <div v-if="isEmpty" role="status" :class="cn('ek-ui-command-empty', props.class)">
    <slot />
  </div>
</template>
