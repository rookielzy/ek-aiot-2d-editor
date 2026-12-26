<script setup lang="ts">
import type { CheckboxRootEmits, CheckboxRootProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { Check, Minus } from "@lucide/vue";
import { CheckboxIndicator, CheckboxRoot, useForwardPropsEmits } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(defineProps<CheckboxRootProps & { class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});

const emits = defineEmits<CheckboxRootEmits>();

const delegatedProps = reactiveOmit(props, "class");
const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <CheckboxRoot
    v-slot="{ modelValue }"
    v-bind="forwarded"
    data-ek-ui-control=""
    :class="cn('ek-ui-checkbox', props.class)"
  >
    <CheckboxIndicator class="ek-ui-checkbox-indicator">
      <Minus v-if="modelValue === 'indeterminate'" class="size-3" aria-hidden="true" />
      <Check v-else class="size-3" aria-hidden="true" />
    </CheckboxIndicator>
  </CheckboxRoot>
</template>
