# Shell Primitives (React)

Shell-scoped shadcn/ui primitives adapted for `@ek-aiot/2d-editor-react` on top of `@radix-ui/react-*` and `lucide-react`.

## Primitives Inventory

All primitives are re-exported from `src/components/ui/index.ts` alongside the `cn` class helper (`./utils`):

- **Base primitives (Phase pre-existing)**: `button`, `dropdown-menu`, `sheet`, `tabs`, `tooltip`
- **Compact industrial tool primitives**:
  - Form & value inputs: `checkbox`, `color-swatch-input`, `input` (including affix/tabular `InputGroup`), `label`, `select`, `slider`, `switch`
  - Overlays & search: `command` (grouped searchable command list with keyboard navigation), `dialog`, `popover`
  - Layout, disclosure & feedback: `badge`, `collapsible`, `scroll-area`, `separator`
- **Shell portal helper**: `portal` (`ShellPortalProvider` / `useShellPortalContainer`)

## Theme, Scoping & Host Isolation Contract

- **Shared semantic styles**: Presentational `.ek-ui-*` classes live in `styles/editor-shell.css` and are compiled into `packages/editor-react/dist/style.css` scoped under `.ek-editor-react` by `scripts/build-editor-style.mjs` (`pnpm -C packages/editor-react build:style`).
- **Tailwind source scanning**: `packages/editor-react/style.css` declares `@source "./src/**/*.{ts,tsx}";` so every utility class used across React panels and motion dialogs compiles into `dist/style.css`; consumer apps that import `@ek-aiot/2d-editor-react/style.css` directly require no host Tailwind setup or source scanning.
- **Host CSS isolation**: Compact tool primitive selectors are wrapped in `:where(.ek-ui-*)` inside the `.ek-editor-react` scope (`(0, 1, 0)`), beating unlayered host element resets (`button`, `input`, `select`, `textarea`) while allowing caller Tailwind utilities (`(0, 2, 0)`) to override cleanly; pre-existing base primitives (`button`, `tabs`, `tooltip`) use standard scoped `.ek-ui-*` classes (`(0, 2, 0)`). Published rules never leak outside `.ek-editor-react`.
- **Design density & semantic tokens**: All colors, surfaces, shadows, and borders bind exclusively to `--ek-*` CSS variables driven by `data-ek-theme="light" | "dark"` and optional `accentColor` (compact `28px–32px` control heights, `12px` primary typography, `tabular-nums` numerics, accessible `:focus-visible` rings, and ADR-0087 semantic `Badge` variants: `live`, `simulated`, `pending`, `error`).
- **Scoped overlays & multi-instance safety**: All overlays (`Dialog`, `Popover`, `Select`, `DropdownMenu`, `Tooltip`, `ColorSwatchInput`) portal into the owning `.ek-editor-react` shell container via `ShellPortalProvider` (with inline fallback) and mark themselves with `data-ek-ui-overlay`, ensuring independent light/dark themes across sibling instances and clean `Escape` / global hotkey arbitration.
