<script setup lang="ts">
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../components/ui/tooltip";
defineProps<{ disabled: boolean; reason: string }>();
</script>

<template>
  <TooltipProvider v-if="disabled">
    <Tooltip>
      <TooltipTrigger as-child>
        <span tabindex="0" role="note" :aria-label="reason" class="inline-flex" @keydown.stop>
          <slot />
        </span>
      </TooltipTrigger>
      <TooltipContent>{{ reason }}</TooltipContent>
    </Tooltip>
  </TooltipProvider>
  <slot v-else />
</template>
