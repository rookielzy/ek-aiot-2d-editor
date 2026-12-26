import { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";
import { restoreShellFocus } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../i18n/messages";
import { Popover, PopoverAnchor, PopoverContent } from "./ui/popover";

export interface CanvasMotionContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  nodeName: string;
  messages: ReactEditorMessages;
  onOpenChange: (open: boolean) => void;
  onAddMotion: () => void;
}

export function CanvasMotionContextMenu({
  open,
  x,
  y,
  nodeName,
  messages,
  onOpenChange,
  onAddMotion,
}: CanvasMotionContextMenuProps) {
  const mp = messages.motionPanel;
  const menuRef = useRef<HTMLDivElement | null>(null);

  function menuItems(): HTMLButtonElement[] {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
  }

  function focusFirstItem(): void {
    queueMicrotask(() => {
      menuItems()[0]?.focus();
    });
  }

  useEffect(() => {
    if (open) focusFirstItem();
  }, [open]);

  function closeAndRestoreShellFocus(): void {
    const shell = menuRef.current?.closest<HTMLElement>(".ek-shell") ?? null;
    onOpenChange(false);
    queueMicrotask(() => {
      restoreShellFocus(null, shell);
    });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAndRestoreShellFocus();
      return;
    }

    const items = menuItems();
    if (!items.length) return;
    const current = items.findIndex((item) => item === document.activeElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      const next = current < 0 ? 0 : (current + 1) % items.length;
      items[next]?.focus();
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      const next = current <= 0 ? items.length - 1 : current - 1;
      items[next]?.focus();
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      items[0]?.focus();
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      items[items.length - 1]?.focus();
    }
  }

  function chooseAdd(): void {
    onOpenChange(false);
    onAddMotion();
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>
        <span
          className="ek-canvas-context-anchor"
          style={{ left: `${x}px`, top: `${y}px` }}
          aria-hidden="true"
        />
      </PopoverAnchor>
      {open ? (
        <PopoverContent
          side="bottom"
          align="start"
          sideOffset={2}
          className="ek-canvas-context-menu"
          data-testid="canvas-motion-context-menu"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusFirstItem();
          }}
          onKeyDown={handleKeyDown}
        >
          <div
            ref={menuRef}
            role="menu"
            aria-label={mp.contextMenuLabel}
            className="flex flex-col gap-0.5"
          >
            <button
              type="button"
              role="menuitem"
              name="contextMotion"
              className="ek-canvas-context-item"
              data-testid="canvas-context-add-motion"
              onClick={chooseAdd}
            >
              <Sparkles size={14} className="shrink-0 text-[var(--ek-accent)]" aria-hidden="true" />
              <span>{mp.contextAddMotion}</span>
              {nodeName ? <span className="ek-canvas-context-target">{nodeName}</span> : null}
            </button>
          </div>
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
