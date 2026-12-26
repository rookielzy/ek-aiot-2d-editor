<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import type { BadgeVariants } from ".";
import { cn } from "../utils";
import { badgeVariants } from ".";

const props = withDefaults(
  defineProps<{
    variant?: BadgeVariants["variant"];
    class?: HTMLAttributes["class"];
  }>(),
  {
    variant: "default",
    class: undefined,
  },
);
</script>

<template>
  <span :class="cn(badgeVariants({ variant: props.variant }), props.class)">
    <slot />
  </span>
</template>
