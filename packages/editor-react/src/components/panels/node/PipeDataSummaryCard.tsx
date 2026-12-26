import { useCallback, useSyncExternalStore } from "react";
import {
  projectPipeDataSummary,
  type DeepReadonly,
  type NodeInstance,
  type PipeBindingStatusCode,
  type PipeFlowSummaryOverallStatus,
} from "@ek-aiot/2d-editor-core";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge, type BadgeProps } from "../../ui/badge";
import { Button } from "../../ui/button";

export type PipeDataSummaryCardProps = {
  node: DeepReadonly<NodeInstance>;
  messages: ReactEditorMessages;
  onOpenMotion: () => void;
};

const NOOP_SUBSCRIBE = () => () => undefined;

export function PipeDataSummaryCard({ node, messages, onOpenMotion }: PipeDataSummaryCardProps) {
  const snapshot = useEditorSnapshot();
  const { service } = useDataSourcesContext();
  const subscribe = useCallback(
    (onStoreChange: () => void) => (service ? service.subscribe(onStoreChange) : NOOP_SUBSCRIBE()),
    [service],
  );
  const getServiceState = useCallback(() => service?.getState() ?? null, [service]);
  useSyncExternalStore(subscribe, getServiceState, getServiceState);

  const msg = messages.pipeStyle;
  const ds = messages.dataSources;
  const geometry = node.geometryData;
  if (!geometry) return null;

  const summary = projectPipeDataSummary({
    geometry,
    connections: Object.values(snapshot.document.dataSources.connections),
    service,
    runningStatusLabel: ds.runningStatusLabel,
  });

  function overallBadge(status: PipeFlowSummaryOverallStatus): {
    label: string;
    variant: NonNullable<BadgeProps["variant"]>;
  } {
    switch (status) {
      case "issue":
        return { label: msg.summaryStatusIssue, variant: "error" };
      case "flow_off":
        return { label: msg.summaryStatusFlowOff, variant: "secondary" };
      case "pending":
        return { label: msg.summaryStatusPending, variant: "pending" };
      case "live":
        return { label: msg.summaryStatusLive, variant: "live" };
      case "illustrative":
        return { label: msg.summaryStatusIllustrative, variant: "simulated" };
    }
  }

  function bindingBadge(status: PipeBindingStatusCode): {
    label: string;
    variant: NonNullable<BadgeProps["variant"]>;
  } {
    switch (status) {
      case "missing_source":
        return { label: msg.summarySourceMissing, variant: "error" };
      case "missing_field":
        return { label: msg.summaryFieldMissing, variant: "error" };
      case "non_numeric":
        return { label: msg.summarySpeedNonNumeric, variant: "pending" };
      case "ok":
        return { label: msg.summaryBound, variant: "live" };
    }
  }

  const headerBadge = overallBadge(summary.overallStatus);

  return (
    <section
      className="ek-pipe-summary-card"
      data-testid="pipe-data-summary-card"
      aria-label={msg.summaryTitle}
    >
      <div className="ek-pipe-summary-header">
        <span className="ek-pipe-summary-title">{msg.summaryTitle}</span>
        <Badge variant={headerBadge.variant} data-testid="pipe-summary-status">
          {headerBadge.label}
        </Badge>
      </div>

      <div className="ek-pipe-summary-rows">
        <div className="ek-pipe-summary-row" data-testid="pipe-summary-direction">
          <div className="ek-pipe-summary-row-head">
            <span>{msg.summaryDirection}</span>
            {summary.direction.mode === "signed" ? (
              <Badge variant="secondary">{msg.signedFlow.mode}</Badge>
            ) : summary.direction.mode === "bound" ? (
              <Badge variant={bindingBadge(summary.direction.status).variant}>
                {bindingBadge(summary.direction.status).label}
              </Badge>
            ) : (
              <Badge variant="outline">{msg.summaryUnbound}</Badge>
            )}
          </div>
          <div className="ek-pipe-summary-row-value">
            {summary.direction.mode === "signed"
              ? msg.summarySignedDirection
              : summary.direction.mode === "bound"
                ? summary.direction.targetText
                : msg.summaryUnbound}
          </div>
        </div>

        <div className="ek-pipe-summary-row" data-testid="pipe-summary-speed">
          <div className="ek-pipe-summary-row-head">
            <span>{msg.summarySpeed}</span>
            {summary.speed.mode === "bound" ? (
              <Badge variant={bindingBadge(summary.speed.status).variant}>
                {bindingBadge(summary.speed.status).label}
              </Badge>
            ) : summary.speed.mode === "pending" ? (
              <Badge variant="pending">{msg.summaryStatusPending}</Badge>
            ) : (
              <Badge variant="outline">{msg.speedModeFixed}</Badge>
            )}
          </div>
          <div className="ek-pipe-summary-row-value">
            {summary.speed.mode === "bound" ? (
              <>
                {summary.speed.targetText}
                {summary.speed.preservedInFixed ? (
                  <span className="ek-pipe-summary-row-meta"> {msg.summaryPreservedInFixed}</span>
                ) : null}
              </>
            ) : summary.speed.mode === "pending" ? (
              msg.summaryUnbound
            ) : (
              msg.summaryFixedSpeed.replace("{speed}", String(summary.speed.speedPx))
            )}
          </div>
        </div>
      </div>

      {!summary.hasAnyBinding ? (
        <p className="ek-pipe-summary-hint">{msg.summaryEmptyHint}</p>
      ) : null}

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
