import { createApp, defineComponent, h, type Component } from "vue";

import { resolveEditorMessages } from "../i18n/messages";
import { EditorLocale, EditorThemeMode } from "../types/ui";
import { provideEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "../app/resolveEditorUiTheme";

export function mountWithEditorUi(component: Component, props: Record<string, unknown>) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const messages = resolveEditorMessages(EditorLocale.ZH_CN, {});
  const themeTokens = resolveEditorUiThemeTokens(EditorThemeMode.LIGHT);
  const app = createApp(
    defineComponent({
      setup() {
        provideEditorUiRuntime({
          themeMode: EditorThemeMode.LIGHT,
          resolvedTheme: EditorThemeMode.LIGHT,
          locale: EditorLocale.ZH_CN,
          messages,
          themeTokens,
          cssVars: toEditorCssVars(themeTokens),
        });

        return () => h(component, props);
      },
    }),
  );

  app.mount(root);
  return {
    root,
    app,
    unmount: () => app.unmount(),
  };
}

export function findButtonByText(root: ParentNode, text: string): HTMLButtonElement {
  const button = Array.from(root.querySelectorAll("button")).find((node) =>
    node.textContent?.trim().includes(text),
  );
  if (!button) throw new Error(`Button not found: ${text}`);
  return button as HTMLButtonElement;
}

export function inputText(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
}
