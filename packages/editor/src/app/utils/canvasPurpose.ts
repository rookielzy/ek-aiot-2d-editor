import type { CanvasPurpose, NodeGeometryData, RotationRule } from "@ek-aiot/2d-editor-core";
import type { BadgeVariants } from "../../components/ui/badge";
import type { EditorMessages } from "../../types/ui";

export const CANVAS_PURPOSE_VALUES: readonly CanvasPurpose[] = [
  "monitoring",
  "process",
  "training",
  "mixed",
] as const;

export function isCanvasPurpose(value: unknown): value is CanvasPurpose {
  return typeof value === "string" && CANVAS_PURPOSE_VALUES.includes(value as CanvasPurpose);
}

export function canvasPurposeBadgeVariant(
  purpose: CanvasPurpose,
): NonNullable<BadgeVariants["variant"]> {
  switch (purpose) {
    case "monitoring":
      return "live";
    case "process":
    case "training":
      return "simulated";
    case "mixed":
      return "secondary";
  }
}

export interface CanvasPurposeOptionMeta {
  readonly value: CanvasPurpose;
  readonly label: string;
  readonly description: string;
  readonly variant: NonNullable<BadgeVariants["variant"]>;
}

export function getCanvasPurposeOption(
  purpose: CanvasPurpose,
  messages: EditorMessages["canvasSettings"],
): CanvasPurposeOptionMeta {
  switch (purpose) {
    case "monitoring":
      return {
        value: "monitoring",
        label: messages.purposeMonitoring,
        description: messages.purposeMonitoringDesc,
        variant: canvasPurposeBadgeVariant("monitoring"),
      };
    case "process":
      return {
        value: "process",
        label: messages.purposeProcess,
        description: messages.purposeProcessDesc,
        variant: canvasPurposeBadgeVariant("process"),
      };
    case "training":
      return {
        value: "training",
        label: messages.purposeTraining,
        description: messages.purposeTrainingDesc,
        variant: canvasPurposeBadgeVariant("training"),
      };
    case "mixed":
      return {
        value: "mixed",
        label: messages.purposeMixed,
        description: messages.purposeMixedDesc,
        variant: canvasPurposeBadgeVariant("mixed"),
      };
  }
}

export function listCanvasPurposeOptions(
  messages: EditorMessages["canvasSettings"],
): readonly CanvasPurposeOptionMeta[] {
  return CANVAS_PURPOSE_VALUES.map((purpose) => getCanvasPurposeOption(purpose, messages));
}

export function isIllustrativeRotation(rule: RotationRule): boolean {
  return (
    !rule.conditions &&
    !rule.feedback &&
    !rule.directionInput &&
    (!rule.parameter || rule.parameter.source === "constant")
  );
}

export function hasConfiguredPipeFlow(geometry?: NodeGeometryData): boolean {
  if (!geometry) return false;
  return Boolean(
    geometry.flowEnabled ||
    geometry.flowPending ||
    geometry.flowBinding ||
    geometry.flowSpeedBinding ||
    geometry.flowStyle ||
    geometry.signedFlow,
  );
}
