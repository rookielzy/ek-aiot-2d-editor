import type { ReactNode } from "react";

export function PanelSectionTitle({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={["ek-editor-react__panel-title", className].filter(Boolean).join(" ")}>
      {children}
    </div>
  );
}

export function PanelCard({
  children,
  muted = false,
  className,
}: {
  children: ReactNode;
  muted?: boolean;
  className?: string;
}) {
  return (
    <div
      className={[
        "ek-editor-react__panel-card",
        muted ? "ek-editor-react__panel-card--muted" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <div className="ek-editor-react__field-label">{children}</div>;
}

export function HelperText({
  children,
  warning = false,
}: {
  children: ReactNode;
  warning?: boolean;
}) {
  return (
    <div
      className={
        warning
          ? "ek-editor-react__helper-text ek-editor-react__warning-text"
          : "ek-editor-react__helper-text"
      }
    >
      {children}
    </div>
  );
}

export function RowField({ children }: { children: ReactNode }) {
  return <label className="ek-editor-react__row-field">{children}</label>;
}

export function toNumber(raw: string): number {
  return Number(raw);
}
