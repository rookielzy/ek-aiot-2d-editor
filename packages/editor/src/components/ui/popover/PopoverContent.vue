<script setup lang="ts">
import type { PopoverContentEmits, PopoverContentProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { computed } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { PopoverContent, PopoverPortal, useForwardPropsEmits } from "reka-ui";

import { useShellPortalContainer } from "../portal";
import { cn } from "../utils";

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<
    PopoverContentProps & {
      class?: HTMLAttributes["class"];
      to?: string | HTMLElement;
    }
  >(),
  {
    align: "center",
    sideOffset: 4,
    class: undefined,
    to: undefined,
  },
);

const emits = defineEmits<PopoverContentEmits>();

const shellContainer = useShellPortalContainer();
const resolvedTarget = computed<string | HTMLElement | null>(
  () => props.to ?? shellContainer?.value ?? null,
);

const delegatedProps = reactiveOmit(props, "class", "to");
const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <PopoverPortal :to="resolvedTarget ?? 'body'" :disabled="!resolvedTarget">
    <PopoverContent
      v-bind="{ ...forwarded, ...$attrs }"
      data-ek-ui-overlay="popover"
      :class="cn('ek-ui-popover-content', props.class)"
    >
      <slot />
    </PopoverContent>
  </PopoverPortal>
</template>
