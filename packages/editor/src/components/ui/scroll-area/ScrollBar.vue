<script setup lang="ts">
import type { ScrollAreaScrollbarProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { ScrollAreaScrollbar, ScrollAreaThumb } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<ScrollAreaScrollbarProps & { class?: HTMLAttributes["class"] }>(),
  {
    orientation: "vertical",
    class: undefined,
  },
);

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <ScrollAreaScrollbar v-bind="delegatedProps" :class="cn('ek-ui-scroll-bar', props.class)">
    <ScrollAreaThumb class="ek-ui-scroll-thumb" />
  </ScrollAreaScrollbar>
</template>
