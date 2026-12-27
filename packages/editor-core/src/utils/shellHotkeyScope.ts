// Shell ownership is opt-in; standalone headless hotkey controllers keep their contract.
type ShellRegistry = { roots: Set<HTMLElement>; active: HTMLElement | null };
const registries = new WeakMap<Document, ShellRegistry>();

export function createShellHotkeyScope(root: HTMLElement) {
  const document = root.ownerDocument;
  let registry = registries.get(document);
  if (!registry) {
    registry = { roots: new Set(), active: null };
    registries.set(document, registry);
  }
  const state = registry;
  state.roots.add(root);
  state.active ??= root;
  const activate = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    state.active = [...state.roots].find((shell) => shell.contains(target)) ?? null;
  };
  document.addEventListener("pointerdown", activate, true);
  document.addEventListener("focusin", activate, true);
  return {
    enabled: () => {
      const focus = document.activeElement;
      return (
        state.active === root &&
        !document.querySelector(
          '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
        ) &&
        !(
          focus instanceof Element &&
          focus.closest('[role="menu"], [role="tablist"], [role="slider"], [data-ek-ui-overlay]')
        )
      );
    },
    dispose: () => {
      document.removeEventListener("pointerdown", activate, true);
      document.removeEventListener("focusin", activate, true);
      state.roots.delete(root);
      if (state.active === root) state.active = null;
      if (!state.roots.size) registries.delete(document);
    },
  };
}

const MODAL_OVERLAY_SELECTOR =
  '[role="dialog"][aria-modal="true"]:not([hidden]):not([data-state="closed"]), [role="alertdialog"][aria-modal="true"]:not([hidden]):not([data-state="closed"]), dialog[open]';
const FLOATING_OVERLAY_SELECTOR =
  '[data-ek-ui-overlay="popover"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="dialog"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="select"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="dropdown"]:not([hidden]):not([data-state="closed"]), [role="menu"]:not([hidden]):not([data-state="closed"])';

export function shouldShellHandleEscape(shell: HTMLElement | null, event: KeyboardEvent): boolean {
  if (event.key !== "Escape" || event.defaultPrevented) return false;
  if (!shell || !shell.isConnected) return false;
  const doc = shell.ownerDocument;
  if (doc.querySelector(MODAL_OVERLAY_SELECTOR)) return false;

  const target = event.target;
  if (target instanceof Element && target.closest(FLOATING_OVERLAY_SELECTOR)) return false;
  if (shell.querySelector(FLOATING_OVERLAY_SELECTOR)) return false;

  if (
    target instanceof Node &&
    target !== doc &&
    target !== doc.documentElement &&
    target !== doc.body
  ) {
    return shell.contains(target);
  }

  const activeElement = doc.activeElement;
  if (
    activeElement instanceof Node &&
    activeElement !== doc.body &&
    activeElement !== doc.documentElement
  ) {
    return shell.contains(activeElement);
  }

  const registry = registries.get(doc);
  if (registry?.active && registry.active !== shell) {
    return false;
  }
  return true;
}

export function restoreShellFocus(trigger: HTMLElement | null, root: HTMLElement | null): void {
  if (!root?.isConnected) return;
  if (trigger?.isConnected && root.contains(trigger) && !trigger.matches(":disabled, [hidden]")) {
    trigger.focus();
    if (root.ownerDocument.activeElement === trigger) return;
  }
  root.focus();
}
