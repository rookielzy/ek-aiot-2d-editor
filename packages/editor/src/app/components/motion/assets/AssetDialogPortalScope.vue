<script setup lang="ts">
import { ref } from "vue";

import { provideShellPortalContainer } from "../../../../components/ui/portal";

const portalTarget = ref<HTMLElement | null>(null);
provideShellPortalContainer(portalTarget);
</script>

<template>
  <slot />
  <div ref="portalTarget" />
</template>
