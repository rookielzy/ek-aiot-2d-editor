import { createContext, useContext } from "react";
import type {
  MaterialPublisher,
  MotionPreview,
  MotionReport,
  MotionRequest,
  RotationRule,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorLocale } from "./i18n/messages";

export interface IsolatedMotionPreviewState {
  readonly nodeId: string;
  readonly ruleId: string;
  readonly preview: MotionPreview;
}

export type IsolatedPreviewControlAction =
  | "trigger"
  | "stop"
  | "reset"
  | { readonly paused?: boolean; readonly scope?: MotionPreview["scope"] };

export interface MotionNavigationContextValue {
  readonly request?: MotionRequest;
  readonly clearRequest?: () => void;
  readonly targetRuleId?: string;
  readonly targetFocusField?: string;
  readonly clearTargetNavigation?: () => void;
  readonly diagnosticsRevision?: number;
  readonly locale?: ReactEditorLocale;
  readonly english: boolean;
  readonly publisher?: MaterialPublisher;
  readonly inspect?: (id: string) => void;
  readonly inspectMotion?: (id: string) => MotionReport | undefined;
  readonly open: (id: string, propertyId?: string, locate?: boolean) => void;
  readonly isolatedPreview?: IsolatedMotionPreviewState | null;
  readonly setIsolatedPreview?: (
    next: IsolatedMotionPreviewState | null,
    action?: "trigger" | "stop",
  ) => void;
  readonly controlIsolatedPreview?: (action: IsolatedPreviewControlAction) => void;
  readonly setQuickRotationPreview?: (nodeId: string, rotation: RotationRule | null) => void;
}

export const MotionNavigation = createContext<MotionNavigationContextValue | null>(null);

export function useMotionNavigation(): MotionNavigationContextValue | null {
  return useContext(MotionNavigation);
}
