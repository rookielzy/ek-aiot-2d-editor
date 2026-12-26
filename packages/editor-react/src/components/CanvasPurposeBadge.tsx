import { useState } from "react";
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

  const purpose: CanvasPurpose = snapshot.document.canvas.motion?.purpose ?? "monitoring";
  const current = getCanvasPurposeOption(purpose, messages);
  const options = listCanvasPurposeOptions(messages);

  function selectPurpose(next: CanvasPurpose): void {
    if (!editable) return;
    controller.actions.setCanvasPurpose(next);
    setOpen(false);
  }

  function handleOpenSettings(): void {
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
      >
        <div className="ek-purpose-popover-header">
          <span>{messages.motionPolicyTitle}</span>
        </div>
        <div
          className="ek-purpose-option-list"
          role="radiogroup"
          aria-label={messages.canvasPurposeLabel}
        >
          {options.map((option) => {
            const selected = option.value === current.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                className="ek-purpose-option"
                data-purpose={option.value}
                data-selected={selected}
                aria-checked={selected}
                onClick={() => selectPurpose(option.value)}
              >
                <span className="ek-purpose-option-head">
                  <span className="inline-flex items-center gap-1.5">
                    <span>{option.label}</span>
                    <Badge variant={option.variant}>{option.value}</Badge>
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
