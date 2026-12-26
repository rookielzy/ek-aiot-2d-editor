"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "./utils";

const badgeVariants = cva("ek-ui-badge", {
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

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, ...props }, ref) => (
    <span ref={ref} className={cn(badgeVariants({ variant }), className)} {...props} />
  ),
);
Badge.displayName = "Badge";

export { Badge, badgeVariants };
