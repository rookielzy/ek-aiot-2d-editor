<script setup lang="ts">
import type { SelectTriggerProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { ChevronDown } from "@lucide/vue";
import { SelectIcon, SelectTrigger, useForwardProps } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<
    SelectTriggerProps & {
      class?: HTMLAttributes["class"];
      size?: "sm" | "default";
    }
  >(),
  {
    class: undefined,
    size: "default",
  },
);

const delegatedProps = reactiveOmit(props, "class", "size");
const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <SelectTrigger
    v-bind="forwardedProps"
    data-ek-ui-control=""
    :class="
      cn('ek-ui-select-trigger', props.size === 'sm' && 'ek-ui-select-trigger--sm', props.class)
    "
  >
    <span class="truncate">
      <slot />
    </span>
    <SelectIcon as-child>
      <ChevronDown class="ek-ui-select-trigger-icon" aria-hidden="true" />
    </SelectIcon>
  </SelectTrigger>
</template>
