import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";

export type DataModalDiscardPrompt = {
  readonly title: string;
  readonly description: string;
  readonly keepLabel: string;
  readonly discardLabel: string;
  readonly onKeepEditing: () => void;
  readonly onDiscard: () => void;
};

export type DataModalDialogProps = {
  readonly onDismiss: () => void;
  readonly label: string;
  readonly title: ReactNode;
  readonly headerActions?: ReactNode;
  readonly className?: string;
  readonly initialFocus: RefObject<HTMLElement | null>;
  readonly returnFocus?: RefObject<HTMLElement | null>;
  readonly discard?: DataModalDiscardPrompt;
  readonly children: ReactNode;
};

const FOCUSABLE_SELECTOR =
  "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]";

export function DataModalDialog({
  onDismiss,
  label,
  title,
  headerActions,
  className,
  initialFocus,
  returnFocus,
  discard,
  children,
}: DataModalDialogProps) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  const confirming = discard !== undefined;

  useLayoutEffect(() => {
    if (!dialog) return;
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") {
        try {
          dialog.showModal();
        } catch {
          // Nonvisual DOM hosts may throw on showModal().
        }
      }
      if (!dialog.open) {
        dialog.setAttribute("open", "");
      }
      initialFocus.current?.focus();
      return;
    }
    if (confirming) {
      keepEditingRef.current?.focus();
      return;
    }
    const previous = lastFocused.current;
    const target = returnFocus?.current?.isConnected
      ? returnFocus.current
      : previous?.isConnected
        ? previous
        : initialFocus.current;
    target?.focus();
  }, [dialog, confirming, initialFocus, returnFocus]);

  function dismissTopLayer(): void {
    if (discard) {
      discard.onKeepEditing();
      return;
    }
    onDismiss();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>): void {
    event.stopPropagation();
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return;

    if (event.key === "Escape") {
      event.preventDefault();
      dismissTopLayer();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter(
      (element) =>
        element.tabIndex >= 0 && !element.closest("[inert], [hidden], [aria-hidden='true']"),
    );
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && (event.target === first || event.target === event.currentTarget)) {
      event.preventDefault();
      last.focus();
      return;
    }
    if (!event.shiftKey && (event.target === last || event.target === event.currentTarget)) {
      event.preventDefault();
      first.focus();
    }
  }

  const dialogClassName = ["ek-editor-react__ds-dialog", className].filter(Boolean).join(" ");

  return (
    <dialog
      ref={setDialog}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className={dialogClassName}
      onFocus={(event) => {
        if (
          !confirming &&
          event.target instanceof HTMLElement &&
          event.target !== event.currentTarget &&
          !event.target.hasAttribute("data-dialog-dismiss")
        ) {
          lastFocused.current = event.target;
        }
      }}
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        dismissTopLayer();
      }}
    >
      <div className="ek-editor-react__ds-dialog-scroll">
        <div inert={confirming || undefined}>
          <div className="ek-editor-react__ds-dialog-header">
            <h3 className="ek-editor-react__ds-dialog-title">{title}</h3>
            {headerActions}
          </div>
          {children}
        </div>
        {discard ? (
          <div
            className="ek-editor-react__ds-discard"
            role="alertdialog"
            aria-modal="true"
            aria-label={discard.title}
            aria-describedby={descriptionId}
          >
            <strong>{discard.title}</strong>
            <p id={descriptionId}>{discard.description}</p>
            <div className="ek-editor-react__ds-discard-actions">
              <button
                ref={keepEditingRef}
                type="button"
                className="ek-editor-react__button"
                onClick={discard.onKeepEditing}
              >
                {discard.keepLabel}
              </button>
              <button
                type="button"
                className="ek-editor-react__button ek-editor-react__button--danger"
                onClick={discard.onDiscard}
              >
                {discard.discardLabel}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
