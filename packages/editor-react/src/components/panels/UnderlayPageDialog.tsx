import type { UnderlayImportPendingPageSelection } from "@ek-aiot/2d-editor-core";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import type { ReactEditorMessages } from "../../i18n/messages";

export type UnderlayPageDialogProps = {
  pending: UnderlayImportPendingPageSelection | null;
  messages: ReactEditorMessages["canvasSettings"];
  onConfirm: (page: number) => void;
  onCancel: () => void;
};

type UnderlayPageDialogModalProps = {
  pending: UnderlayImportPendingPageSelection;
  messages: ReactEditorMessages["canvasSettings"];
  onConfirm: (page: number) => void;
  onCancel: () => void;
};

function UnderlayPageDialogModal({
  pending,
  messages,
  onConfirm,
  onCancel,
}: UnderlayPageDialogModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLFormElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const [pageInput, setPageInput] = useState(() => String(pending.defaultPage));

  useEffect(() => {
    setPageInput(String(pending.defaultPage));
    const input = inputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [pending]);

  useEffect(() => {
    const handleWindowKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCancelRef.current();
        return;
      }
      if (event.key === "Tab") {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        const active = document.activeElement;
        if (event.shiftKey) {
          if (active === first || !dialog.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialog.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleWindowKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleWindowKeyDown, true);
    };
  }, []);

  const trimmed = pageInput.trim();
  const parsedPage = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
  const validPage =
    parsedPage !== null &&
    Number.isInteger(parsedPage) &&
    parsedPage >= 1 &&
    parsedPage <= pending.pageCount
      ? parsedPage
      : null;

  const displayFileName =
    pending.fileName.trim().length > 0 ? pending.fileName.trim() : messages.underlayUnnamedFile;
  const descriptionText = messages.underlayPageDialogDescription
    .replace("{fileName}", displayFileName)
    .replace("{count}", String(pending.pageCount));
  const inputLabel = messages.underlayPageInputLabel.replace("{count}", String(pending.pageCount));
  const invalidMessage =
    validPage === null
      ? messages.underlayPageInvalid.replace("{count}", String(pending.pageCount))
      : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (validPage === null) return;
    onConfirm(validPage);
  }

  return (
    <div
      className="ek-underlay-dialog-backdrop"
      data-testid="underlay-page-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="ek-underlay-dialog"
        data-testid="underlay-page-dialog"
        onSubmit={handleSubmit}
        onKeyDown={(event) => {
          event.stopPropagation();
        }}
      >
        <h2 id={titleId} className="ek-underlay-dialog-title">
          {messages.underlayPageDialogTitle}
        </h2>
        <p className="ek-underlay-dialog-description">{descriptionText}</p>

        <label className="ek-editor-react__field">
          <div className="ek-editor-react__field-label">{inputLabel}</div>
          <input
            ref={inputRef}
            className="ek-underlay-dialog-input"
            data-testid="underlay-page-input"
            type="number"
            inputMode="numeric"
            min={1}
            max={pending.pageCount}
            step={1}
            value={pageInput}
            onChange={(event) => setPageInput(event.currentTarget.value)}
          />
        </label>

        {invalidMessage ? (
          <div role="alert" className="ek-underlay-dialog-error">
            {invalidMessage}
          </div>
        ) : null}

        <div className="ek-underlay-dialog-actions">
          <button
            type="button"
            className="ek-underlay-dialog-btn"
            data-testid="underlay-page-cancel"
            onClick={onCancel}
          >
            {messages.underlayPageCancel}
          </button>
          <button
            type="submit"
            className="ek-underlay-dialog-btn ek-underlay-dialog-btn--primary"
            data-testid="underlay-page-confirm"
            disabled={validPage === null}
          >
            {messages.underlayPageConfirm}
          </button>
        </div>
      </form>
    </div>
  );
}

export function UnderlayPageDialog({
  pending,
  messages,
  onConfirm,
  onCancel,
}: UnderlayPageDialogProps) {
  if (!pending) return null;
  return (
    <UnderlayPageDialogModal
      pending={pending}
      messages={messages}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
