import type { InjectionKey, Ref } from "vue";

export interface CanvasSettingsNavigation {
  readonly request: Ref<number>;
  readonly openCanvasSettings: () => void;
}

export const canvasSettingsNavigationKey: InjectionKey<CanvasSettingsNavigation> = Symbol(
  "canvasSettingsNavigation",
);
