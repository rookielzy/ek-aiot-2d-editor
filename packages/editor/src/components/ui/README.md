# Shell primitives

Button, Tabs and Tooltip source is adapted from the MIT-licensed shadcn-vue
new-york registry: https://www.shadcn-vue.com/r/styles/new-york/{button,tabs,tooltip}.json.
Retrieved 2026-10-04. Reka owns keyboard navigation and accessibility behavior.
Presentational classes use shared Tailwind utilities in styles/editor-shell.css,
compiled with each editor's scope and instance tokens.
Tooltips stay within the owning shell DOM to inherit theme and stylesheet scope.

Dropdown Menu follows the same shadcn anatomy, using Reka / Radix primitives.
Menu content stays in the owning shell DOM for theme, style scope and hotkey arbitration.
