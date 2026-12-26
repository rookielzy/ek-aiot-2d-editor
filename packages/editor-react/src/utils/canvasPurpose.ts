import {
  CANVAS_PURPOSE_VALUES,
  canvasPurposeBadgeTone,
  type CanvasPurpose,
  type CanvasPurposeBadgeTone,
} from "@ek-aiot/2d-editor-core";
import type { ReactEditorMessages } from "../i18n/messages";

export interface CanvasPurposeOptionView {
  readonly value: CanvasPurpose;
  readonly label: string;
  readonly tag: string;
  readonly description: string;
  readonly variant: CanvasPurposeBadgeTone;
}

export function getCanvasPurposeOption(
  purpose: CanvasPurpose,
  messages: ReactEditorMessages["canvasSettings"],
): CanvasPurposeOptionView {
  const variant = canvasPurposeBadgeTone(purpose);
  switch (purpose) {
    case "monitoring":
      return {
        value: "monitoring",
        label: messages.purposeMonitoring,
        tag: messages.purposeMonitoringTag,
        description: messages.purposeMonitoringDesc,
        variant,
      };
    case "process":
      return {
        value: "process",
        label: messages.purposeProcess,
        tag: messages.purposeProcessTag,
        description: messages.purposeProcessDesc,
        variant,
      };
    case "training":
      return {
        value: "training",
        label: messages.purposeTraining,
        tag: messages.purposeTrainingTag,
        description: messages.purposeTrainingDesc,
        variant,
      };
    case "mixed":
      return {
        value: "mixed",
        label: messages.purposeMixed,
        tag: messages.purposeMixedTag,
        description: messages.purposeMixedDesc,
        variant,
      };
  }
}

export function listCanvasPurposeOptions(
  messages: ReactEditorMessages["canvasSettings"],
): readonly CanvasPurposeOptionView[] {
  return CANVAS_PURPOSE_VALUES.map((purpose) => getCanvasPurposeOption(purpose, messages));
}
