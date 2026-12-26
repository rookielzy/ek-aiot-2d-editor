<script setup lang="ts">
import { inject, type HTMLAttributes } from "vue";

import { cn } from "../utils";
import { commandContextKey } from "./context";

const props = withDefaults(defineProps<{ class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});

const context = inject(commandContextKey);
</script>

<template>
  <div :id="context?.listId" role="listbox" :class="cn('ek-ui-command-list', props.class)">
    <slot />
  </div>
</template>
