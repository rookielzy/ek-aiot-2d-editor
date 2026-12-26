<script setup lang="ts">
import type { SelectContentEmits, SelectContentProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { computed } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { SelectContent, SelectPortal, SelectViewport, useForwardPropsEmits } from "reka-ui";

import { useShellPortalContainer } from "../portal";
import { cn } from "../utils";

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<
    SelectContentProps & {
      class?: HTMLAttributes["class"];
      to?: string | HTMLElement;
    }
  >(),
  {
    position: "popper",
    sideOffset: 4,
    class: undefined,
    to: undefined,
  },
);

const emits = defineEmits<SelectContentEmits>();

const shellContainer = useShellPortalContainer();
const resolvedTarget = computed<string | HTMLElement | null>(
  () => props.to ?? shellContainer?.value ?? null,
);

const delegatedProps = reactiveOmit(props, "class", "to");
const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <SelectPortal :to="resolvedTarget ?? 'body'" :disabled="!resolvedTarget">
    <SelectContent
      v-bind="{ ...forwarded, ...$attrs }"
      data-ek-ui-overlay="select"
      :class="cn('ek-ui-select-content', props.class)"
    >
      <SelectViewport class="ek-ui-select-viewport">
        <slot />
      </SelectViewport>
    </SelectContent>
  </SelectPortal>
</template>
