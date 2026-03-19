import { computed, onBeforeUnmount, ref, watch, type ComputedRef } from "vue";

import {
  EditorThemeMode,
  type EditorThemeMode as EditorThemeModeValue,
  type ResolvedEditorTheme,
} from "../../types/ui";
import { resolveEditorTheme } from "../resolveEditorTheme";

function resolveSystemThemeSnapshot(): ResolvedEditorTheme {
  return resolveEditorTheme(EditorThemeMode.SYSTEM);
}

export function useResolvedEditorTheme(
  getThemeMode: () => EditorThemeModeValue,
): ComputedRef<ResolvedEditorTheme> {
  const systemTheme = ref<ResolvedEditorTheme>(resolveSystemThemeSnapshot());

  let mediaQueryList: MediaQueryList | null = null;
  let detachListener: (() => void) | null = null;

  function stopListening(): void {
    detachListener?.();
    detachListener = null;
    mediaQueryList = null;
  }

  function syncFromSystem(): void {
    systemTheme.value = resolveSystemThemeSnapshot();
  }

  function startListening(): void {
    if (mediaQueryList) return;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;

    const nextMediaQueryList = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (): void => {
      systemTheme.value = nextMediaQueryList.matches ? EditorThemeMode.DARK : EditorThemeMode.LIGHT;
    };

    if (typeof nextMediaQueryList.addEventListener === "function") {
      nextMediaQueryList.addEventListener("change", onChange);
      detachListener = () => nextMediaQueryList.removeEventListener("change", onChange);
    } else {
      nextMediaQueryList.addListener(onChange);
      detachListener = () => nextMediaQueryList.removeListener(onChange);
    }

    mediaQueryList = nextMediaQueryList;
    onChange();
  }

  watch(
    getThemeMode,
    (nextThemeMode) => {
      if (nextThemeMode === EditorThemeMode.SYSTEM) {
        startListening();
        syncFromSystem();
        return;
      }

      stopListening();
    },
    { immediate: true },
  );

  onBeforeUnmount(() => {
    stopListening();
  });

  return computed<ResolvedEditorTheme>(() => {
    const themeMode = getThemeMode();
    if (themeMode !== EditorThemeMode.SYSTEM) return resolveEditorTheme(themeMode);
    return systemTheme.value;
  });
}
