<script setup lang="ts">
import type { SelectGroupProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { SelectGroup } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(defineProps<SelectGroupProps & { class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <SelectGroup v-bind="delegatedProps" :class="cn('ek-ui-select-group', props.class)">
    <slot />
  </SelectGroup>
</template>
