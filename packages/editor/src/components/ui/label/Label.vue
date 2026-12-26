<script setup lang="ts">
import type { LabelProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { Label } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(defineProps<LabelProps & { class?: HTMLAttributes["class"] }>(), {
  class: undefined,
});

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <Label v-bind="delegatedProps" :class="cn('ek-ui-label', props.class)">
    <slot />
  </Label>
</template>
