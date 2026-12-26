import { cva, type VariantProps } from "class-variance-authority";

export { default as Badge } from "./Badge.vue";

export const badgeVariants = cva("ek-ui-badge", {
  variants: {
    variant: {
      default: "ek-ui-badge--default",
      secondary: "ek-ui-badge--secondary",
      outline: "ek-ui-badge--outline",
      live: "ek-ui-badge--live",
      simulated: "ek-ui-badge--simulated",
      pending: "ek-ui-badge--pending",
      error: "ek-ui-badge--error",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export type BadgeVariants = VariantProps<typeof badgeVariants>;
