import {
  projectPipeFields,
  resolvePipeFieldSelection,
  type DeepReadonly,
  type NodeInstance,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge, type BadgeProps } from "../../ui/badge";
import { Button } from "../../ui/button";

const DEFAULT_FLOW_SPEED = 120;

export type PipeDataSummaryCardProps = {
  node: DeepReadonly<NodeInstance>;
  messages: ReactEditorMessages;
  onOpenMotion: () => void;
};

type BindingRowSummary = {
  readonly bound: boolean;
  readonly targetText: string;
  readonly statusLabel: string;
  readonly statusVariant: NonNullable<BadgeProps["variant"]>;
  readonly hasError: boolean;
  readonly hasWarning: boolean;
};

export function PipeDataSummaryCard({ node, messages, onOpenMotion }: PipeDataSummaryCardProps) {
  const snapshot = useEditorSnapshot();
  const { service } = useDataSourcesContext();
  const msg = messages.pipeStyle;
  const ds = messages.dataSources;
  const geometry = node.geometryData;
  if (!geometry) return null;

  const connections = Object.values(snapshot.document.dataSources.connections);

  function summarizeBinding(
    binding: DeepReadonly<PipeDataFieldBinding> | undefined,
    requireNumeric: boolean,
  ): BindingRowSummary | null {
    if (!binding) return null;
    const selection = resolvePipeFieldSelection(connections, binding, null);
    const { field } = projectPipeFields(
      service,
      binding,
      binding.connectionId,
      binding.deviceId,
      ds.runningStatusLabel,
    );
    const connectionLabel = selection.saved?.name ?? binding.connectionId;
    const deviceLabel =
      service?.getDeviceName(binding.connectionId, binding.deviceId) || binding.deviceId;
    const fieldLabel = field?.label ?? binding.propertyId;
    const targetText = [connectionLabel, deviceLabel, fieldLabel].join(" / ");

    const hasSample = Boolean(service?.getEditRealtimeSample(binding.connectionId));
    if (selection.missingSource) {
      return {
        bound: true,
        targetText,
        statusLabel: msg.summarySourceMissing,
        statusVariant: "error",
        hasError: true,
        hasWarning: false,
      };
    }
    if (hasSample && !field) {
      return {
        bound: true,
        targetText,
        statusLabel: msg.summaryFieldMissing,
        statusVariant: "error",
        hasError: true,
        hasWarning: false,
      };
    }
    if (requireNumeric && field && field.valueType !== "number") {
      return {
        bound: true,
        targetText,
        statusLabel: msg.summarySpeedNonNumeric,
        statusVariant: "pending",
        hasError: false,
        hasWarning: true,
      };
    }
    return {
      bound: true,
      targetText,
      statusLabel: msg.summaryBound,
      statusVariant: "live",
      hasError: false,
      hasWarning: false,
    };
  }

  const speedMode = geometry.flowSpeedMode ?? "fixed";
  const isSigned = speedMode === "signed";
  const isFollowSpeed = speedMode === "value" || speedMode === "signed";
  const directionSummary = summarizeBinding(geometry.flowBinding, false);
  const speedSummary = summarizeBinding(geometry.flowSpeedBinding, true);

  const speedModeLabel =
    speedMode === "signed"
      ? msg.signedFlow.mode
      : speedMode === "value"
        ? msg.speedModeValue
        : msg.speedModeFixed;

  const fixedSpeedText = msg.summaryFixedSpeed.replace(
    "{speed}",
    String(geometry.flowSpeed ?? DEFAULT_FLOW_SPEED),
  );

  let overallStatus: { label: string; variant: NonNullable<BadgeProps["variant"]> };
  if (directionSummary?.hasError || speedSummary?.hasError) {
    overallStatus = { label: msg.summaryStatusIssue, variant: "error" };
  } else if (!geometry.flowEnabled) {
    overallStatus = { label: msg.summaryStatusFlowOff, variant: "secondary" };
  } else if (
    geometry.flowPending ||
    (isFollowSpeed && !geometry.flowSpeedBinding) ||
    speedSummary?.hasWarning
  ) {
    overallStatus = { label: msg.summaryStatusPending, variant: "pending" };
  } else if (geometry.flowBinding || geometry.flowSpeedBinding) {
    overallStatus = { label: msg.summaryStatusLive, variant: "live" };
  } else {
    overallStatus = { label: msg.summaryStatusIllustrative, variant: "simulated" };
  }

  const hasAnyBinding = Boolean(geometry.flowBinding || geometry.flowSpeedBinding);

  return (
    <section
      className="ek-pipe-summary-card"
      data-testid="pipe-data-summary-card"
      aria-label={msg.summaryTitle}
    >
      <div className="ek-pipe-summary-header">
        <span className="ek-pipe-summary-title">{msg.summaryTitle}</span>
        <Badge variant={overallStatus.variant} data-testid="pipe-summary-status">
          {overallStatus.label}
        </Badge>
      </div>

      <div className="ek-pipe-summary-rows">
        <div className="ek-pipe-summary-row" data-testid="pipe-summary-direction">
          <div className="ek-pipe-summary-row-head">
            <span>{msg.summaryDirection}</span>
            {isSigned ? (
              <Badge variant="secondary">{msg.signedFlow.mode}</Badge>
            ) : directionSummary ? (
              <Badge variant={directionSummary.statusVariant}>{directionSummary.statusLabel}</Badge>
            ) : (
              <Badge variant="outline">{msg.summaryUnbound}</Badge>
            )}
          </div>
          <div className="ek-pipe-summary-row-value">
            {isSigned
              ? msg.summarySignedDirection
              : directionSummary
                ? directionSummary.targetText
                : msg.summaryUnbound}
          </div>
        </div>

        <div className="ek-pipe-summary-row" data-testid="pipe-summary-speed">
          <div className="ek-pipe-summary-row-head">
            <span>{msg.summarySpeed}</span>
            {speedSummary ? (
              <Badge variant={speedSummary.statusVariant}>{speedSummary.statusLabel}</Badge>
            ) : isFollowSpeed ? (
              <Badge variant="pending">{msg.summaryStatusPending}</Badge>
            ) : (
              <Badge variant="outline">{speedModeLabel}</Badge>
            )}
          </div>
          <div className="ek-pipe-summary-row-value">
            {speedSummary ? (
              <>
                {speedSummary.targetText}
                {!isFollowSpeed ? (
                  <span className="ek-pipe-summary-row-meta"> {msg.summaryPreservedInFixed}</span>
                ) : null}
              </>
            ) : isFollowSpeed ? (
              msg.summaryUnbound
            ) : (
              fixedSpeedText
            )}
          </div>
        </div>
      </div>

      {!hasAnyBinding ? <p className="ek-pipe-summary-hint">{msg.summaryEmptyHint}</p> : null}

      <Button
        type="button"
        size="sm"
        variant="outline"
        data-ek-ui-control=""
        className="w-full"
        data-testid="pipe-goto-motion"
        onClick={onOpenMotion}
      >
        {msg.goToMotionFlow}
      </Button>
    </section>
  );
}
