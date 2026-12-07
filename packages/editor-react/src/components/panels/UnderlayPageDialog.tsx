import type { UnderlayImportPendingPageSelection } from "@ek-aiot/2d-editor-core";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import type { ReactEditorMessages } from "../../i18n/messages";

export type UnderlayPageDialogProps = {
  pending: UnderlayImportPendingPageSelection | null;
  messages: ReactEditorMessages["canvasSettings"];
  onConfirm: (page: number) => void;
  onCancel: () => void;
};

export function UnderlayPageDialog({
  pending,
  messages,
  onConfirm,
  onCancel,
}: UnderlayPageDialogProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pageInput, setPageInput] = useState("1");

  useEffect(() => {
    if (!pending) return;
    setPageInput(String(pending.defaultPage));
    const input = inputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [pending]);

  if (!pending) return null;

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

  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  }

  return (
    <div
      className="ek-underlay-dialog-backdrop"
      data-testid="underlay-page-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      onKeyDown={handleKeyDown}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="ek-underlay-page-dialog-title"
        className="ek-underlay-dialog"
        data-testid="underlay-page-dialog"
        onSubmit={handleSubmit}
        onKeyDown={(event) => {
          event.stopPropagation();
          handleKeyDown(event);
        }}
      >
        <h2 id="ek-underlay-page-dialog-title" className="ek-underlay-dialog-title">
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
