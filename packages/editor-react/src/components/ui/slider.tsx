"use client";

import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";

import { cn } from "./utils";

export interface SliderProps extends React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> {
  ariaLabel?: string;
}

const Slider = React.forwardRef<React.ComponentRef<typeof SliderPrimitive.Root>, SliderProps>(
  ({ className, value, defaultValue, ariaLabel, ...props }, ref) => {
    const thumbSource = value ?? defaultValue;
    const thumbCount =
      Array.isArray(thumbSource) && thumbSource.length > 0 ? thumbSource.length : 1;

    return (
      <SliderPrimitive.Root
        ref={ref}
        value={value}
        defaultValue={defaultValue}
        data-ek-ui-control=""
        className={cn("ek-ui-slider", className)}
        {...props}
      >
        <SliderPrimitive.Track className="ek-ui-slider-track">
          <SliderPrimitive.Range className="ek-ui-slider-range" />
        </SliderPrimitive.Track>
        {Array.from({ length: thumbCount }).map((_, index) => (
          <SliderPrimitive.Thumb
            key={index}
            className="ek-ui-slider-thumb"
            aria-label={ariaLabel}
          />
        ))}
      </SliderPrimitive.Root>
    );
  },
);
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
