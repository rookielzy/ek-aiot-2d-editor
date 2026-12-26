<script setup lang="ts">
import type { SeparatorProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { Separator } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(defineProps<SeparatorProps & { class?: HTMLAttributes["class"] }>(), {
  orientation: "horizontal",
  decorative: true,
  class: undefined,
});

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <Separator
    v-bind="delegatedProps"
    :class="
      cn(
        'ek-ui-separator',
        props.orientation === 'vertical'
          ? 'ek-ui-separator--vertical'
          : 'ek-ui-separator--horizontal',
        props.class,
      )
    "
  />
</template>
