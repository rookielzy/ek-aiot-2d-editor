<script setup lang="ts">
import type { DialogContentEmits, DialogContentProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { X } from "@lucide/vue";
import { DialogClose, DialogContent, useForwardPropsEmits } from "reka-ui";

import { cn } from "../utils";
import DialogOverlay from "./DialogOverlay.vue";
import DialogPortal from "./DialogPortal.vue";

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<
    DialogContentProps & {
      class?: HTMLAttributes["class"];
      overlayClass?: HTMLAttributes["class"];
      to?: string | HTMLElement;
      showClose?: boolean;
      closeLabel?: string;
    }
  >(),
  {
    class: undefined,
    overlayClass: undefined,
    to: undefined,
    showClose: true,
    closeLabel: "Close",
  },
);

const emits = defineEmits<DialogContentEmits>();

const delegatedProps = reactiveOmit(
  props,
  "class",
  "overlayClass",
  "to",
  "showClose",
  "closeLabel",
);
const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <DialogPortal :to="props.to">
    <DialogOverlay :class="props.overlayClass" />
    <DialogContent
      v-bind="{ ...forwarded, ...$attrs }"
      aria-modal="true"
      data-ek-ui-overlay="dialog"
      :class="cn('ek-ui-dialog-content', props.class)"
    >
      <slot />
      <DialogClose
        v-if="props.showClose"
        class="ek-ui-dialog-close"
        data-ek-ui-control=""
        :aria-label="props.closeLabel"
      >
        <X class="size-3.5" aria-hidden="true" />
      </DialogClose>
    </DialogContent>
  </DialogPortal>
</template>
