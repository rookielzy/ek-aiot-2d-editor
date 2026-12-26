"use client";

import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check, Minus } from "lucide-react";

import { cn } from "./utils";

export type CheckedState = CheckboxPrimitive.CheckedState;

const Checkbox = React.forwardRef<
  React.ComponentRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    data-ek-ui-control=""
    className={cn("ek-ui-checkbox", className)}
    {...props}
  >
    <CheckboxPrimitive.Indicator className="ek-ui-checkbox-indicator">
      <Check className="ek-ui-checkbox-icon--checked size-3" aria-hidden="true" />
      <Minus className="ek-ui-checkbox-icon--indeterminate size-3" aria-hidden="true" />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
