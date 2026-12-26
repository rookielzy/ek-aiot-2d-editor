<script setup lang="ts">
import type { CollapsibleRootEmits, CollapsibleRootProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { CollapsibleRoot, useForwardPropsEmits } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<CollapsibleRootProps & { class?: HTMLAttributes["class"] }>(),
  {
    class: undefined,
  },
);
const emits = defineEmits<CollapsibleRootEmits>();

const delegatedProps = reactiveOmit(props, "class");
const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <CollapsibleRoot v-bind="forwarded" :class="cn('ek-ui-collapsible', props.class)">
    <slot />
  </CollapsibleRoot>
</template>
