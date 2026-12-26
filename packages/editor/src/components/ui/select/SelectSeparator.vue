<script setup lang="ts">
import type { SelectSeparatorProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { SelectSeparator } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<SelectSeparatorProps & { class?: HTMLAttributes["class"] }>(),
  {
    class: undefined,
  },
);

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <SelectSeparator v-bind="delegatedProps" :class="cn('ek-ui-select-separator', props.class)" />
</template>
