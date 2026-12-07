export const editorUiClassNames = {
  sectionTitle: "text-xs font-semibold text-[var(--ek-text-primary)]",
  fieldLabel: "text-[var(--ek-text-muted)]",
  helperText: "text-[11px] text-[var(--ek-text-muted)]",
  warningText: "text-[11px] text-[var(--ek-warning)]",
  card: "rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2",
  rowCard:
    "flex items-center justify-between rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2",
  input:
    "mt-1 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)] disabled:cursor-not-allowed disabled:opacity-60",
  inputCompact:
    "mt-1 h-8 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)] disabled:cursor-not-allowed disabled:opacity-60",
  inputInline:
    "w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)] disabled:cursor-not-allowed disabled:opacity-60",
  inputCompactInline:
    "h-8 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)] disabled:cursor-not-allowed disabled:opacity-60",
  select:
    "mt-1 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-[var(--ek-text-primary)] disabled:cursor-not-allowed disabled:opacity-60",
  selectCompact:
    "mt-1 h-8 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 text-[var(--ek-text-primary)] disabled:cursor-not-allowed disabled:opacity-60",
  selectCompactInline:
    "h-8 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 text-[var(--ek-text-primary)] disabled:cursor-not-allowed disabled:opacity-60",
  buttonSecondary:
    "rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60",
  buttonDangerSecondary:
    "rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-xs font-medium text-[var(--ek-danger)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60",
  buttonSecondaryCompact:
    "rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 text-[11px] font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60",
  buttonSecondaryToolbar:
    "rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60",
  buttonPrimary:
    "rounded bg-[var(--ek-accent)] px-2 py-1 text-[11px] font-medium text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60",
  buttonPrimaryToolbar:
    "rounded bg-[var(--ek-accent)] px-3 py-1.5 text-xs font-medium text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60",
  buttonDangerText:
    "text-[11px] font-medium text-[var(--ek-danger)] hover:opacity-80 disabled:text-[var(--ek-text-muted)] disabled:opacity-60",
  warningBorder: "!border-[var(--ek-warning)]",
  statusSuccess: "text-[var(--ek-success)]",
  statusDanger: "text-[var(--ek-danger)]",
  statusMuted: "text-[var(--ek-text-muted)]",
} as const;
