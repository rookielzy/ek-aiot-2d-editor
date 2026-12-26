import type { DeepReadonly } from "../commands/types";
import { resolvePipeFieldSelection } from "../data-sources/pipeFlow";
import { projectPipeFields } from "../data-sources/runtime-bridge";
import type { CoreDataService } from "../data-sources/service";
import type { DataConnection } from "../data-sources/types";
import type {
  CanvasPurpose,
  NodeGeometryData,
  PipeDataFieldBinding,
  PipeFlowSpeedMode,
  RotationRule,
} from "../types/schema";
import { DEFAULT_PIPE_FLOW_SPEED } from "./pipeFlow";

export const CANVAS_PURPOSE_VALUES: readonly CanvasPurpose[] = [
  "monitoring",
  "process",
  "training",
  "mixed",
] as const;

export type CanvasPurposeBadgeTone = "live" | "simulated" | "secondary";

export function isCanvasPurpose(value: unknown): value is CanvasPurpose {
  return typeof value === "string" && CANVAS_PURPOSE_VALUES.includes(value as CanvasPurpose);
}

export function canvasPurposeBadgeTone(purpose: CanvasPurpose): CanvasPurposeBadgeTone {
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

export function isIllustrativeRotation(rule: DeepReadonly<RotationRule>): boolean {
  return (
    !rule.conditions &&
    !rule.feedback &&
    !rule.directionInput &&
    (!rule.parameter || rule.parameter.source === "constant")
  );
}

export function hasConfiguredPipeFlow(geometry?: DeepReadonly<NodeGeometryData>): boolean {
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

export type PipeBindingStatusCode = "ok" | "missing_source" | "missing_field" | "non_numeric";

export type PipeDirectionSummary =
  | { readonly mode: "signed" }
  | {
      readonly mode: "bound";
      readonly targetText: string;
      readonly status: Exclude<PipeBindingStatusCode, "non_numeric">;
    }
  | { readonly mode: "unbound" };

export type PipeSpeedSummary =
  | {
      readonly mode: "bound";
      readonly targetText: string;
      readonly status: PipeBindingStatusCode;
      readonly preservedInFixed: boolean;
    }
  | { readonly mode: "pending" }
  | { readonly mode: "fixed"; readonly speedPx: number };

export type PipeFlowSummaryOverallStatus =
  | "issue"
  | "flow_off"
  | "pending"
  | "live"
  | "illustrative";

export interface PipeDataSummary {
  readonly speedMode: PipeFlowSpeedMode;
  readonly overallStatus: PipeFlowSummaryOverallStatus;
  readonly direction: PipeDirectionSummary;
  readonly speed: PipeSpeedSummary;
  readonly hasAnyBinding: boolean;
}

export interface ProjectPipeDataSummaryInput {
  readonly geometry: DeepReadonly<NodeGeometryData>;
  readonly connections: readonly DeepReadonly<DataConnection>[];
  readonly service?: CoreDataService | null;
  readonly runningStatusLabel: string;
}

function summarizePipeFieldBinding(
  binding: DeepReadonly<PipeDataFieldBinding>,
  connections: readonly DeepReadonly<DataConnection>[],
  service: CoreDataService | null | undefined,
  runningStatusLabel: string,
  requireNumeric: boolean,
): { readonly targetText: string; readonly status: PipeBindingStatusCode } {
  const selection = resolvePipeFieldSelection(connections, binding, null);
  const { field } = projectPipeFields(
    service,
    binding,
    binding.connectionId,
    binding.deviceId,
    runningStatusLabel,
  );
  const connectionLabel = selection.saved?.name ?? binding.connectionId;
  const deviceLabel =
    service?.getDeviceName(binding.connectionId, binding.deviceId) || binding.deviceId;
  const fieldLabel = field?.label ?? binding.propertyId;
  const targetText = [connectionLabel, deviceLabel, fieldLabel].join(" / ");

  const hasSample = Boolean(service?.getEditRealtimeSample(binding.connectionId));
  if (selection.missingSource) {
    return { targetText, status: "missing_source" };
  }
  if (hasSample && !field) {
    return { targetText, status: "missing_field" };
  }
  if (requireNumeric && field && field.valueType !== "number") {
    return { targetText, status: "non_numeric" };
  }
  return { targetText, status: "ok" };
}

export function projectPipeDataSummary({
  geometry,
  connections,
  service,
  runningStatusLabel,
}: ProjectPipeDataSummaryInput): PipeDataSummary {
  const speedMode: PipeFlowSpeedMode = geometry.flowSpeedMode ?? "fixed";
  const isSigned = speedMode === "signed";
  const isFollowSpeed = speedMode === "value" || speedMode === "signed";

  const directionBindingSummary =
    !isSigned && geometry.flowBinding
      ? summarizePipeFieldBinding(
          geometry.flowBinding,
          connections,
          service,
          runningStatusLabel,
          false,
        )
      : null;

  const direction: PipeDirectionSummary = isSigned
    ? { mode: "signed" }
    : directionBindingSummary
      ? {
          mode: "bound",
          targetText: directionBindingSummary.targetText,
          status: directionBindingSummary.status as Exclude<PipeBindingStatusCode, "non_numeric">,
        }
      : { mode: "unbound" };

  const speedBindingSummary = geometry.flowSpeedBinding
    ? summarizePipeFieldBinding(
        geometry.flowSpeedBinding,
        connections,
        service,
        runningStatusLabel,
        true,
      )
    : null;

  const speed: PipeSpeedSummary = speedBindingSummary
    ? {
        mode: "bound",
        targetText: speedBindingSummary.targetText,
        status: speedBindingSummary.status,
        preservedInFixed: !isFollowSpeed,
      }
    : isFollowSpeed
      ? { mode: "pending" }
      : { mode: "fixed", speedPx: geometry.flowSpeed ?? DEFAULT_PIPE_FLOW_SPEED };

  // Only active bindings determine runtime data status (ADR-0086 / ADR-0087):
  // - flowBinding is ignored in signed mode
  // - preserved flowSpeedBinding is ignored in fixed speed mode
  const activeDirectionHasError =
    directionBindingSummary !== null &&
    (directionBindingSummary.status === "missing_source" ||
      directionBindingSummary.status === "missing_field");
  const activeSpeedSummary = isFollowSpeed ? speedBindingSummary : null;
  const activeSpeedHasError =
    activeSpeedSummary !== null &&
    (activeSpeedSummary.status === "missing_source" ||
      activeSpeedSummary.status === "missing_field");
  const activeSpeedHasWarning =
    activeSpeedSummary !== null && activeSpeedSummary.status === "non_numeric";
  const hasActiveBinding = Boolean(
    (!isSigned && geometry.flowBinding) || (isFollowSpeed && geometry.flowSpeedBinding),
  );

  let overallStatus: PipeFlowSummaryOverallStatus;
  if (activeDirectionHasError || activeSpeedHasError) {
    overallStatus = "issue";
  } else if (!geometry.flowEnabled) {
    overallStatus = "flow_off";
  } else if (
    geometry.flowPending ||
    (isFollowSpeed && !geometry.flowSpeedBinding) ||
    activeSpeedHasWarning
  ) {
    overallStatus = "pending";
  } else if (hasActiveBinding) {
    overallStatus = "live";
  } else {
    overallStatus = "illustrative";
  }

  return {
    speedMode,
    overallStatus,
    direction,
    speed,
    hasAnyBinding: Boolean(geometry.flowBinding || geometry.flowSpeedBinding),
  };
}
