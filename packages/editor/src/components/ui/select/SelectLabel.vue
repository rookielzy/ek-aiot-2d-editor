<script setup lang="ts">
import type { SelectLabelProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { SelectLabel } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(defineProps<SelectLabelProps & { class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <SelectLabel v-bind="delegatedProps" :class="cn('ek-ui-select-label', props.class)">
    <slot />
  </SelectLabel>
</template>
