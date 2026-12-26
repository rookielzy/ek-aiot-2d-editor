import type { InjectionKey } from "vue";
import type { RotationEditor } from "@ek-aiot/2d-editor-core";

export const motionNavigationKey: InjectionKey<{
  request: import("vue").Ref<import("@ek-aiot/2d-editor-core").MotionRequest | undefined>;
  canvasSettingsRequest?: import("vue").Ref<number>;
  publisher?: import("@ek-aiot/2d-editor-core").MaterialPublisher;
  inspect?: (id: string) => void;
  open: (id: string, propertyId?: string) => void;
  openCanvasSettings?: () => void;
}> = Symbol("motionNavigation");
export const rotationEditorKey: InjectionKey<RotationEditor> = Symbol("rotationEditor");
