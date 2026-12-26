<script setup lang="ts">
import type { SliderRootEmits, SliderRootProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { computed } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { SliderRange, SliderRoot, SliderThumb, SliderTrack, useForwardPropsEmits } from "reka-ui";

import { cn } from "../utils";

const props = withDefaults(
  defineProps<
    SliderRootProps & {
      class?: HTMLAttributes["class"];
      ariaLabel?: string;
    }
  >(),
  {
    class: undefined,
    ariaLabel: undefined,
  },
);

const emits = defineEmits<SliderRootEmits>();

const delegatedProps = reactiveOmit(props, "class", "ariaLabel");
const forwarded = useForwardPropsEmits(delegatedProps, emits);

const thumbCount = computed(() => {
  const source = props.modelValue ?? props.defaultValue;
  return Array.isArray(source) && source.length > 0 ? source.length : 1;
});
</script>

<template>
  <SliderRoot v-bind="forwarded" data-ek-ui-control="" :class="cn('ek-ui-slider', props.class)">
    <SliderTrack class="ek-ui-slider-track">
      <SliderRange class="ek-ui-slider-range" />
    </SliderTrack>
    <SliderThumb
      v-for="index in thumbCount"
      :key="index"
      class="ek-ui-slider-thumb"
      :aria-label="props.ariaLabel"
    />
  </SliderRoot>
</template>
