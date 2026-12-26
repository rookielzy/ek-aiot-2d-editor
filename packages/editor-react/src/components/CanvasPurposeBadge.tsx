import { useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { CanvasPurpose } from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { getCanvasPurposeOption, listCanvasPurposeOptions } from "../utils/canvasPurpose";
import { Badge } from "./ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

export type CanvasPurposeBadgeProps = {
  editable: boolean;
  canOpenSettings?: boolean;
  messages: ReactEditorMessages["canvasSettings"];
  onOpenSettings?: () => void;
};

export function CanvasPurposeBadge({
  editable,
  canOpenSettings = true,
  messages,
  onOpenSettings,
}: CanvasPurposeBadgeProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const [open, setOpen] = useState(false);
  const suppressCloseAutoFocusRef = useRef(false);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const purpose: CanvasPurpose = snapshot.document.canvas.motion?.purpose ?? "monitoring";
  const current = getCanvasPurposeOption(purpose, messages);
  const options = listCanvasPurposeOptions(messages);

  function selectPurpose(next: CanvasPurpose, closePopover = true): void {
    if (!editable) return;
    controller.actions.setCanvasPurpose(next);
    if (closePopover) setOpen(false);
  }

  function handleOptionKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>): void {
    const count = options.length;
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % count;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = count - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextOption = options[nextIndex];
    if (!nextOption) return;
    selectPurpose(nextOption.value, false);
    optionRefs.current[nextIndex]?.focus();
  }

  function handleOpenSettings(): void {
    suppressCloseAutoFocusRef.current = true;
    setOpen(false);
    onOpenSettings?.();
  }

  if (!editable) {
    return (
      <Badge
        variant={current.variant}
        data-testid="toolbar-canvas-purpose-badge"
        title={`${messages.canvasPurposeLabel}: ${current.label} — ${current.description}`}
      >
        {current.label}
      </Badge>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="ek-toolbar-purpose-trigger"
          data-testid="toolbar-canvas-purpose-trigger"
          aria-label={`${messages.purposeToolbarAria}: ${current.label}`}
          title={`${messages.canvasPurposeLabel}: ${current.label} — ${current.description}`}
        >
          <Badge variant={current.variant}>
            <span>{current.label}</span>
            <ChevronDown className="size-3 opacity-75" aria-hidden="true" />
          </Badge>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="ek-purpose-popover"
        data-testid="toolbar-canvas-purpose-popover"
        onCloseAutoFocus={(event) => {
          if (!suppressCloseAutoFocusRef.current) return;
          suppressCloseAutoFocusRef.current = false;
          event.preventDefault();
        }}
      >
        <div className="ek-purpose-popover-header">
          <span>{messages.motionPolicyTitle}</span>
        </div>
        <div
          className="ek-purpose-option-list"
          role="radiogroup"
          aria-label={messages.canvasPurposeLabel}
        >
          {options.map((option, index) => {
            const selected = option.value === current.value;
            return (
              <button
                key={option.value}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="radio"
                tabIndex={selected ? 0 : -1}
                className="ek-purpose-option"
                data-purpose={option.value}
                data-selected={selected}
                aria-checked={selected}
                onClick={() => selectPurpose(option.value)}
                onKeyDown={(event) => handleOptionKeyDown(index, event)}
              >
                <span className="ek-purpose-option-head">
                  <span className="inline-flex items-center gap-1.5">
                    <span>{option.label}</span>
                    <Badge variant={option.variant}>{option.tag}</Badge>
                  </span>
                  {selected ? <Check className="size-3.5" aria-hidden="true" /> : null}
                </span>
                <span className="ek-purpose-option-desc">{option.description}</span>
              </button>
            );
          })}
        </div>
        {canOpenSettings && onOpenSettings ? (
          <div className="ek-purpose-popover-footer">
            <button
              type="button"
              className="ek-purpose-settings-link"
              data-testid="toolbar-canvas-purpose-open-settings"
              onClick={handleOpenSettings}
            >
              {messages.purposeOpenInSettings}
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
