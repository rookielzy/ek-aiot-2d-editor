import type { VariantProps } from "class-variance-authority";
import { cva } from "class-variance-authority";

export { default as Button } from "./Button.vue";

export const buttonVariants = cva("ek-ui-button", {
  variants: {
    variant: {
      default: "ek-ui-button--primary",
      destructive: "ek-ui-button--destructive",
      outline: "ek-ui-button--outline",
      secondary: "ek-ui-button--secondary",
      ghost: "ek-ui-button--ghost",
      link: "ek-ui-button--link",
    },
    size: {
      default: "ek-ui-button--default",
      xs: "ek-ui-button--small",
      sm: "ek-ui-button--small",
      lg: "ek-ui-button--large",
      icon: "ek-ui-button--icon",
      "icon-sm": "ek-ui-button--icon",
      "icon-lg": "ek-ui-button--icon",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

export type ButtonVariants = VariantProps<typeof buttonVariants>;
