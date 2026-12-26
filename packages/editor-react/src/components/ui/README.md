# Shell primitives (React)

Shell-scoped shadcn/ui primitives adapted for `@ek-aiot/2d-editor-react` using `@radix-ui/react-*` and `lucide-react`.

## Primitives

- Existing: `button`, `dropdown-menu`, `sheet`, `tabs`, `tooltip`
- Compact tool primitives: `badge`, `checkbox`, `collapsible`, `color-swatch-input`, `command`, `dialog`, `input`, `label`, `popover`, `scroll-area`, `select`, `separator`, `slider`, `switch`
- Shell portal helper: `portal` (`ShellPortalProvider` / `useShellPortalContainer`)

## Theme & Scoping Contract

- Presentational `.ek-ui-*` classes live in `styles/editor-shell.css` and are compiled with the `.ek-editor-react` scope via `scripts/build-editor-style.mjs` (with `@source "./src/**/*.{ts,tsx}";` in `packages/editor-react/style.css`).
- All visual tokens bind to `--ek-*` light/dark CSS variables (compact `28px–32px` control heights, `12px` primary typography, `tabular-nums` numerics, accessible focus rings, and ADR-0087 semantic `Badge` variants: `live`, `simulated`, `pending`, `error`).
- Overlays (`Dialog`, `Popover`, `Select`, `DropdownMenu`, `Tooltip`, `ColorSwatchInput`) mount inside the owning `.ek-editor-react` shell DOM (via `ShellPortalProvider` or inline fallback) so they inherit instance themes, stylesheet scoping, and hotkey isolation (`data-ek-ui-overlay`).
