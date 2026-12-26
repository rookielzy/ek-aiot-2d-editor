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

export function restoreShellFocus(trigger: HTMLElement | null, root: HTMLElement | null): void {
  if (!root?.isConnected) return;
  if (trigger?.isConnected && root.contains(trigger) && !trigger.matches(":disabled, [hidden]")) {
    trigger.focus();
    if (root.ownerDocument.activeElement === trigger) return;
  }
  root.focus();
}
