<script setup lang="ts">
import { computed, inject, provide, useId, type HTMLAttributes } from "vue";

import { cn } from "../utils";
import { commandContextKey, commandGroupContextKey } from "./context";

const props = withDefaults(
  defineProps<{
    heading?: string;
    class?: HTMLAttributes["class"];
  }>(),
  {
    heading: undefined,
    class: undefined,
  },
);

const groupId = `ek-command-group-${useId()}`;
const headingId = `${groupId}-heading`;
const context = inject(commandContextKey);
provide(commandGroupContextKey, groupId);

const hasVisibleItems = computed(() => (context ? context.hasVisibleItemsInGroup(groupId) : true));
</script>

<template>
  <div
    role="group"
    :aria-labelledby="props.heading && hasVisibleItems ? headingId : undefined"
    :hidden="!hasVisibleItems"
    :class="cn('ek-ui-command-group', props.class)"
  >
    <div
      v-if="props.heading && hasVisibleItems"
      :id="headingId"
      class="ek-ui-command-group-heading"
    >
      {{ props.heading }}
    </div>
    <slot />
  </div>
</template>
