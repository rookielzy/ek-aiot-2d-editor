<script lang="ts">
import {
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  ref,
  useId,
  type HTMLAttributes,
  type PropType,
} from "vue";

import { cn } from "../utils";
import { commandContextKey, commandGroupContextKey, extractVNodeText } from "./context";

export default defineComponent({
  name: "CommandItem",
  props: {
    value: {
      type: String,
      required: true,
    },
    label: {
      type: String,
      default: undefined,
    },
    keywords: {
      type: Array as PropType<readonly string[]>,
      default: () => [],
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    class: {
      type: [String, Array, Object] as PropType<HTMLAttributes["class"]>,
      default: undefined,
    },
  },
  emits: {
    select: (value: string) => typeof value === "string",
  },
  setup(props, { slots, emit }) {
    const itemId = `ek-command-item-${useId()}`;
    const itemEl = ref<HTMLButtonElement | null>(null);
    const context = inject(commandContextKey);
    const groupId = inject(commandGroupContextKey, null);

    let lastRegistered = false;
    let lastValue = props.value;
    let lastDisabled = props.disabled;
    let lastVisible = true;

    function emitSelect(): void {
      if (props.disabled) return;
      emit("select", props.value);
    }

    function getElement(): HTMLElement | null {
      return itemEl.value;
    }

    onBeforeUnmount(() => {
      if (lastRegistered) {
        context?.unregisterItem(itemId);
      }
    });

    return () => {
      const children = slots.default?.();
      const text = props.label ?? extractVNodeText(children);
      const visible = context
        ? context.matches({
            value: props.value,
            text,
            keywords: props.keywords,
          })
        : true;

      if (!lastRegistered) {
        lastRegistered = true;
        lastValue = props.value;
        lastDisabled = props.disabled;
        lastVisible = visible;
        context?.registerItem({
          id: itemId,
          value: props.value,
          groupId,
          disabled: props.disabled,
          visible,
          onSelect: emitSelect,
          getElement,
        });
      } else if (
        lastValue !== props.value ||
        lastDisabled !== props.disabled ||
        lastVisible !== visible
      ) {
        lastValue = props.value;
        lastDisabled = props.disabled;
        lastVisible = visible;
        context?.updateItem(itemId, {
          value: props.value,
          disabled: props.disabled,
          visible,
        });
      }

      if (!visible) return null;

      const isActive = context?.activeId.value === itemId;
      return h(
        "button",
        {
          id: itemId,
          ref: itemEl,
          type: "button",
          role: "option",
          tabindex: -1,
          "data-ek-ui-control": "",
          "data-value": props.value,
          "data-highlighted": isActive ? "true" : undefined,
          "data-disabled": props.disabled ? "true" : undefined,
          "aria-selected": isActive ? "true" : "false",
          "aria-disabled": props.disabled ? "true" : undefined,
          disabled: props.disabled,
          class: cn("ek-ui-command-item", props.class),
          onMouseenter: () => {
            if (!props.disabled) context?.setActiveId(itemId);
          },
          onClick: () => {
            if (!props.disabled) context?.selectItem(itemId);
          },
        },
        children,
      );
    };
  },
});
</script>
