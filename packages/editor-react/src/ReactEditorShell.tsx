import type { CSSProperties, ReactNode } from "react";

export type ReactEditorShellProps = {
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
};

export function ReactEditorShell({ className, style, children }: ReactEditorShellProps) {
  const rootClassName = ["ek-editor-react", className].filter(Boolean).join(" ");
  return (
    <div className={rootClassName} style={style}>
      {children}
    </div>
  );
}
