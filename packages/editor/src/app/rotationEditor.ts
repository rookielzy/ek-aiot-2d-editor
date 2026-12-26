import type { InjectionKey, Ref, ShallowRef } from "vue";
import type {
  MaterialPublisher,
  MotionPreview,
  MotionReport,
  MotionRequest,
  RotationRule,
} from "@ek-aiot/2d-editor-core";
import type { IsolatedPreviewControlAction } from "./composables/useMotionIsolatedPreview";

export interface IsolatedMotionPreviewState {
  readonly nodeId: string;
  readonly ruleId: string;
  readonly preview: MotionPreview;
}

export interface MotionNavigationContext {
  request: Ref<MotionRequest | undefined>;
  targetRuleId?: Ref<string | undefined>;
  targetFocusField?: Ref<string | undefined>;
  diagnosticsRevision?: Ref<number>;
  publisher?: MaterialPublisher;
  inspect?: (id: string) => void;
  inspectMotion?: (id: string) => MotionReport | undefined;
  open: (id: string, propertyId?: string, locate?: boolean) => void;
  isolatedPreview?: ShallowRef<IsolatedMotionPreviewState | null>;
  setIsolatedPreview?: (
    next: IsolatedMotionPreviewState | null,
    action?: "trigger" | "stop",
  ) => void;
  controlIsolatedPreview?: (action: IsolatedPreviewControlAction) => void;
  setQuickRotationPreview?: (nodeId: string, rotation: RotationRule | null) => void;
}

export const motionNavigationKey: InjectionKey<MotionNavigationContext> =
  Symbol("motionNavigation");
