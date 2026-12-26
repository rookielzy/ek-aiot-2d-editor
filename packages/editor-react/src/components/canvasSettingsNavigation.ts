import { createContext } from "react";

export interface CanvasSettingsNavigationValue {
  readonly request: number;
  readonly openCanvasSettings: () => void;
}

export const CanvasSettingsNavigationContext = createContext<CanvasSettingsNavigationValue | null>(
  null,
);
