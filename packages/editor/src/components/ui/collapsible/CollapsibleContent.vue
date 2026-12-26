<script setup lang="ts">
import type { CollapsibleContentProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { CollapsibleContent, useForwardProps } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<CollapsibleContentProps & { class?: HTMLAttributes["class"] }>(),
  {
    class: undefined,
  },
);

const delegatedProps = reactiveOmit(props, "class");
const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <CollapsibleContent v-bind="forwardedProps" :class="cn('ek-ui-collapsible-content', props.class)">
    <slot />
  </CollapsibleContent>
</template>
