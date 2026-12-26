<script setup lang="ts">
import { inject, type HTMLAttributes } from "vue";
import { Search } from "@lucide/vue";

import { cn } from "../utils";
import { commandContextKey } from "./context";

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<{
    class?: HTMLAttributes["class"];
    wrapperClass?: HTMLAttributes["class"];
  }>(),
  {
    class: undefined,
    wrapperClass: undefined,
  },
);

const context = inject(commandContextKey);

function handleInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  context?.setSearch(target.value);
}
</script>

<template>
  <div :class="cn('ek-ui-command-input-wrap', props.wrapperClass)">
    <Search class="ek-ui-command-input-icon" aria-hidden="true" />
    <input
      v-bind="$attrs"
      type="text"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded="true"
      :aria-controls="context?.listId"
      :aria-activedescendant="context?.activeId.value ?? undefined"
      :value="context?.search.value ?? ''"
      data-ek-ui-control=""
      :class="cn('ek-ui-command-input', props.class)"
      @input="handleInput"
    />
  </div>
</template>
