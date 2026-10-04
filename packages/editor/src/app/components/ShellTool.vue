<script setup lang="ts">
import { Button } from "../../components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../components/ui/tooltip";
defineOptions({ inheritAttrs: false });
defineProps<{ label: string }>();
</script>
<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <Button type="button" variant="ghost" size="icon" :aria-label="label" v-bind="$attrs">
        <slot />
        <span class="ek-shell-sr-only">{{ label }}</span>
      </Button>
    </TooltipTrigger>
    <TooltipContent side="right">{{ label }}</TooltipContent>
  </Tooltip>
</template>
