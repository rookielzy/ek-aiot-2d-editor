<script setup lang="ts">
import type { DialogOverlayProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { DialogOverlay, useForwardProps } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<DialogOverlayProps & { class?: HTMLAttributes["class"] }>(),
  {
    class: undefined,
  },
);

const delegatedProps = reactiveOmit(props, "class");
const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <DialogOverlay v-bind="forwardedProps" :class="cn('ek-ui-dialog-overlay', props.class)">
    <slot />
  </DialogOverlay>
</template>
