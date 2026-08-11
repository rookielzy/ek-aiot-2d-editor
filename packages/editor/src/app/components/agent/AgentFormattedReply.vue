<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";

import { renderAgentFormattedReply } from "./agentFormattedReply";

const props = defineProps<{
  content: string;
}>();

const html = ref(renderAgentFormattedReply(props.content));
let renderFrame: number | undefined;

watch(
  () => props.content,
  () => {
    if (renderFrame !== undefined) return;
    renderFrame = requestAnimationFrame(() => {
      renderFrame = undefined;
      html.value = renderAgentFormattedReply(props.content);
    });
  },
);

onBeforeUnmount(() => {
  if (renderFrame !== undefined) cancelAnimationFrame(renderFrame);
});
</script>

<template>
  <!-- Content is sanitized with a strict DOMPurify allowlist before reaching this sink. -->
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div class="agent-formatted-reply [overflow-wrap:anywhere]" v-html="html" />
</template>
