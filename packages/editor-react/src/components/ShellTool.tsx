import type { ButtonHTMLAttributes } from "react";
import { Button } from "./ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

const paths = {
  resources: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  properties: "M4 3h16v18H4z M14 3v18 M17 7h1 M17 11h1",
  data: "M4 5c0-4 16-4 16 0v14c0 4-16 4-16 0z M4 5c0 4 16 4 16 0 M4 12c0 4 16 4 16 0",
  close: "M15 6l-6 6 6 6",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  reset: "M4 9a8 8 0 1 1 0 6 M4 3v6h6",
  fit: "M8 3H3v5 M16 3h5v5 M3 16v5h5 M21 16v5h-5",
} as const;

export function ShellTool({
  label,
  icon,
  badge,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: keyof typeof paths;
  badge?: number;
}) {
  const showBadge = badge !== undefined && badge > 0;
  const buttonClassName = [showBadge ? "ek-editor-react__rail-tool" : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          className={buttonClassName || undefined}
          {...props}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={paths[icon]} />
          </svg>
          {showBadge ? (
            <span className="ek-editor-react__rail-badge" aria-hidden="true">
              {badge > 99 ? "99+" : badge}
            </span>
          ) : null}
          <span className="ek-shell-sr-only">{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
