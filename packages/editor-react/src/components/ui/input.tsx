"use client";

import * as React from "react";

import { cn } from "./utils";

export interface InputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "size" | "prefix"
> {
  size?: "sm" | "default";
  tabularNums?: boolean;
  invalid?: boolean;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  wrapperClassName?: string;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      wrapperClassName,
      size = "default",
      tabularNums = false,
      invalid = false,
      prefix,
      suffix,
      disabled,
      ...props
    },
    ref,
  ) => {
    const hasAffix = prefix !== undefined || suffix !== undefined;
    if (hasAffix) {
      return (
        <div
          data-disabled={disabled ? "true" : undefined}
          className={cn(
            "ek-ui-input-group",
            size === "sm" && "ek-ui-input-group--sm",
            invalid && "ek-ui-input-group--invalid",
            wrapperClassName,
          )}
        >
          {prefix !== undefined ? (
            <span className="ek-ui-input-affix ek-ui-input-affix--prefix">{prefix}</span>
          ) : null}
          <input
            ref={ref}
            data-ek-ui-control=""
            disabled={disabled}
            aria-invalid={invalid ? "true" : undefined}
            className={cn(
              "ek-ui-input-group-control",
              tabularNums && "ek-ui-input--tabular",
              className,
            )}
            {...props}
          />
          {suffix !== undefined ? (
            <span className="ek-ui-input-affix ek-ui-input-affix--suffix">{suffix}</span>
          ) : null}
        </div>
      );
    }

    return (
      <input
        ref={ref}
        data-ek-ui-control=""
        disabled={disabled}
        aria-invalid={invalid ? "true" : undefined}
        className={cn(
          "ek-ui-input",
          size === "sm" && "ek-ui-input--sm",
          tabularNums && "ek-ui-input--tabular",
          invalid && "ek-ui-input--invalid",
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
