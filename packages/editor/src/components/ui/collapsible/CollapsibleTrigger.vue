<script setup lang="ts">
import type { CollapsibleTriggerProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { CollapsibleTrigger, useForwardProps } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<CollapsibleTriggerProps & { class?: HTMLAttributes["class"] }>(),
  {
    class: undefined,
  },
);

const delegatedProps = reactiveOmit(props, "class");
const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <CollapsibleTrigger
    v-bind="forwardedProps"
    data-ek-ui-control=""
    :class="cn('ek-ui-collapsible-trigger', props.class)"
  >
    <slot />
  </CollapsibleTrigger>
</template>
