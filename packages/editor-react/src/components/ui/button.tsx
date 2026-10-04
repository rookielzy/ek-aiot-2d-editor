import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "./utils";

const buttonVariants = cva("ek-ui-button", {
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
      sm: "ek-ui-button--small",
      lg: "ek-ui-button--large",
      icon: "ek-ui-button--icon",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
