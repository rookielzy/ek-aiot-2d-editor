<script setup lang="ts">
import type { DialogPortalProps } from "reka-ui";
import { computed } from "vue";
import { DialogPortal } from "reka-ui";

import { useShellPortalContainer } from "../portal";

const props = withDefaults(defineProps<DialogPortalProps>(), {
  to: undefined,
  disabled: undefined,
  defer: undefined,
  forceMount: undefined,
});

const shellContainer = useShellPortalContainer();
const resolvedTarget = computed<string | HTMLElement | null>(
  () => props.to ?? shellContainer?.value ?? null,
);
const isDisabled = computed(() => props.disabled ?? resolvedTarget.value === null);
</script>

<template>
  <DialogPortal
    :to="resolvedTarget ?? 'body'"
    :disabled="isDisabled"
    :defer="props.defer"
    :force-mount="props.forceMount"
  >
    <slot />
  </DialogPortal>
</template>
