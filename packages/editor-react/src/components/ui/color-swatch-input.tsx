"use client";

import * as React from "react";

import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn } from "./utils";

export interface IndustrialColorPreset {
  readonly value: string;
  readonly label: string;
}

export const INDUSTRIAL_COLOR_PRESETS: readonly IndustrialColorPreset[] = [
  { value: "#10b981", label: "运行绿 #10b981" },
  { value: "#059669", label: "正常翠绿 #059669" },
  { value: "#2563eb", label: "工艺蓝 #2563eb" },
  { value: "#06b6d4", label: "流体青 #06b6d4" },
  { value: "#f59e0b", label: "警示琥珀 #f59e0b" },
  { value: "#f97316", label: "过载橙 #f97316" },
  { value: "#dc2626", label: "故障红 #dc2626" },
  { value: "#7c3aed", label: "示意紫 #7c3aed" },
  { value: "#64748b", label: "待机灰 #64748b" },
  { value: "#0f172a", label: "深墨黑 #0f172a" },
  { value: "#cbd5e1", label: "金属银 #cbd5e1" },
  { value: "#ffffff", label: "纯白 #ffffff" },
];

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim();
  const shortMatch = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1]!.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const fullMatch = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1]!.toLowerCase()}`;
  }
  return null;
}

export interface ColorSwatchInputProps {
  value?: string;
  onChange?: (value: string) => void;
  onCommit?: (value: string) => void;
  presets?: readonly IndustrialColorPreset[];
  size?: "sm" | "default";
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  swatchLabel?: string;
  paletteTitle?: string;
  placeholder?: string;
  className?: string;
  "data-testid"?: string;
}

export const ColorSwatchInput = React.forwardRef<HTMLInputElement, ColorSwatchInputProps>(
  (
    {
      value = "",
      onChange,
      onCommit,
      presets = INDUSTRIAL_COLOR_PRESETS,
      size = "default",
      disabled = false,
      id,
      ariaLabel = "颜色值",
      swatchLabel = "选择颜色",
      paletteTitle = "工业状态色板",
      placeholder = "#000000",
      className,
      "data-testid": dataTestId,
    },
    ref,
  ) => {
    const [open, setOpen] = React.useState(false);
    const [draft, setDraft] = React.useState(value);
    const [invalid, setInvalid] = React.useState(false);
    const prevValueRef = React.useRef(value);
    const lastCommittedRef = React.useRef<string | null>(normalizeHexColor(value));

    React.useEffect(() => {
      if (prevValueRef.current !== value) {
        prevValueRef.current = value;
        const normalizedNext = normalizeHexColor(value);
        setDraft((prev) => {
          if (normalizeHexColor(prev) !== normalizedNext) {
            setInvalid(false);
            lastCommittedRef.current = normalizedNext;
            return value;
          }
          return prev;
        });
      }
    }, [value]);

    const normalizedCurrent = normalizeHexColor(value);

    const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      const nextRaw = event.target.value;
      setDraft(nextRaw);
      const normalized = normalizeHexColor(nextRaw);
      if (normalized) {
        setInvalid(false);
        if (normalized !== normalizedCurrent) {
          onChange?.(normalized);
        }
      } else {
        setInvalid(true);
      }
    };

    const commitDraft = () => {
      const normalized = normalizeHexColor(draft);
      if (!normalized) {
        setInvalid(true);
        return;
      }
      setDraft(normalized);
      setInvalid(false);
      if (normalized !== normalizedCurrent) {
        onChange?.(normalized);
      }
      if (normalized !== lastCommittedRef.current) {
        lastCommittedRef.current = normalized;
        onCommit?.(normalized);
      }
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitDraft();
      } else if (event.key === "Escape") {
        event.preventDefault();
        setDraft(value);
        setInvalid(false);
      }
    };

    const selectPreset = (hex: string) => {
      if (disabled) return;
      const normalized = normalizeHexColor(hex);
      if (!normalized) return;
      setDraft(normalized);
      setInvalid(false);
      if (normalized !== normalizedCurrent) {
        onChange?.(normalized);
      }
      if (normalized !== lastCommittedRef.current) {
        lastCommittedRef.current = normalized;
        onCommit?.(normalized);
      }
      setOpen(false);
    };

    return (
      <div
        data-testid={dataTestId}
        data-disabled={disabled ? "true" : undefined}
        className={cn(
          "ek-ui-color-input-root",
          size === "sm" && "ek-ui-color-input-root--sm",
          invalid && "ek-ui-color-input-root--invalid",
          className,
        )}
      >
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="ek-ui-color-trigger"
              data-ek-ui-control=""
              disabled={disabled}
              aria-label={swatchLabel}
            >
              <span
                className="ek-ui-color-trigger-fill"
                style={{ backgroundColor: normalizedCurrent ?? "transparent" }}
              />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="ek-ui-color-popover">
            <div className="ek-ui-color-popover-title">{paletteTitle}</div>
            <div className="ek-ui-color-grid">
              {presets.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  className="ek-ui-color-swatch"
                  data-ek-ui-control=""
                  data-color={preset.value}
                  aria-label={preset.label}
                  aria-pressed={normalizedCurrent === preset.value ? "true" : "false"}
                  disabled={disabled}
                  style={{ backgroundColor: preset.value }}
                  onClick={() => selectPreset(preset.value)}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <input
          ref={ref}
          id={id}
          type="text"
          spellCheck={false}
          maxLength={7}
          data-ek-ui-control=""
          className="ek-ui-color-hex-input"
          value={draft}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={invalid ? "true" : undefined}
          onChange={handleInputChange}
          onBlur={commitDraft}
          onKeyDown={handleKeyDown}
        />
      </div>
    );
  },
);
ColorSwatchInput.displayName = "ColorSwatchInput";
