import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronDown, Info, Lock, Pause, Play, SkipForward, SlidersHorizontal } from "lucide-react";
import {
  EMPTY_SELECT_VALUE,
  EditorMode,
  MOTION_PREVIEW_RATES,
  MOTION_QUALITIES,
  buildViewerMetricsView,
  changeViewer,
  decodeSelectValue,
  encodeSelectValue,
  isViewerModeBlockedByCanvas,
  parseViewerMode,
  parseViewerQuality,
  parseViewerRate,
  resolveEffectiveViewerControlState,
  toggleViewerPause,
  usesLiveInput,
  type EditorModeType,
  type MotionMetrics,
  type MotionPreference,
  type MotionViewer,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../i18n/messages";
import { Badge } from "../ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Separator } from "../ui/separator";
import { Switch } from "../ui/switch";

export interface MotionViewerControlProps {
  mode: EditorModeType;
  messages: ReactEditorMessages["motionViewer"];
  viewer: MotionViewer;
  onViewerChange: (next: MotionViewer) => void;
  target: string;
  onTargetChange: (next: string) => void;
  nodes: readonly { id: string; name: string }[];
  hasEntrance: boolean;
  metrics?: MotionMetrics;
  onSkipEntrance: () => void;
}

export function MotionViewerControl({
  mode,
  messages: msg,
  viewer,
  onViewerChange,
  target,
  onTargetChange,
  nodes,
  hasEntrance,
  metrics,
  onSkipEntrance,
}: MotionViewerControlProps) {
  const [open, setOpen] = useState(false);
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSystemReducedMotion(mediaQuery.matches);
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemReducedMotion(event.matches);
    };
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleChange);
      return () => mediaQuery.removeEventListener("change", handleChange);
    }
    if (typeof mediaQuery.addListener === "function") {
      mediaQuery.addListener(handleChange);
      return () => mediaQuery.removeListener(handleChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [mode]);

  useEffect(() => {
    if (target && !nodes.some((node) => node.id === target)) {
      onTargetChange("");
    }
  }, [nodes, onTargetChange, target]);

  const labels = msg.labels;
  const live = usesLiveInput(mode, viewer.previewSource);
  const controlState = resolveEffectiveViewerControlState(
    viewer,
    target,
    systemReducedMotion,
    metrics,
  );
  const metricsView = useMemo(() => buildViewerMetricsView(labels, metrics), [labels, metrics]);
  const encodedTarget = encodeSelectValue(target);
  const motionModes = useMemo(
    () =>
      [
        { value: "full", label: msg.modeFull },
        { value: "reduced", label: msg.modeReduced },
        { value: "static", label: msg.modeStatic },
      ] as const,
    [msg.modeFull, msg.modeReduced, msg.modeStatic],
  );

  function patchViewer(patch: MotionPreference): void {
    onViewerChange(changeViewer(viewer, target, patch));
  }

  function handleTogglePause(): void {
    onViewerChange(toggleViewerPause(viewer, target));
  }

  function handleSourceChange(checked: boolean): void {
    onViewerChange({
      ...viewer,
      previewSource: checked ? "live" : "none",
    });
  }

  function handleTargetChange(value: string): void {
    onTargetChange(decodeSelectValue(value));
  }

  function handleModeChange(value: string): void {
    const nextMode = parseViewerMode(value);
    if (!nextMode) return;
    patchViewer({ mode: nextMode });
  }

  function handleRateChange(value: string): void {
    const rate = parseViewerRate(value);
    if (!rate) return;
    patchViewer({ rate });
  }

  function handleQualityChange(value: string): void {
    const quality = parseViewerQuality(value);
    if (!quality) return;
    onViewerChange({
      ...viewer,
      quality,
    });
  }

  function stopNonEscapeKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") return;
    event.stopPropagation();
    event.nativeEvent.stopPropagation();
  }

  function handleSettingsTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setOpen((prev) => !prev);
    }
  }

  return (
    <div
      className="ek-viewer-capsule"
      role="toolbar"
      aria-label={msg.capsuleAria}
      data-testid="motion-viewer-capsule"
      onKeyDown={stopNonEscapeKeyDown}
    >
      <button
        type="button"
        name="viewerPause"
        className={`ek-viewer-capsule-btn ek-viewer-capsule-btn--icon${
          controlState.effectivePaused ? " ek-viewer-capsule-btn--active" : ""
        }`}
        data-testid="motion-viewer-pause"
        aria-pressed={controlState.effectivePaused}
        aria-label={controlState.effectivePaused ? labels.resume : labels.pause}
        title={controlState.effectivePaused ? labels.resume : labels.pause}
        onClick={handleTogglePause}
      >
        {controlState.effectivePaused ? (
          <Play size={13} aria-hidden="true" />
        ) : (
          <Pause size={13} aria-hidden="true" />
        )}
      </button>

      <div className="ek-viewer-capsule-status">
        <Badge variant={live ? "live" : "secondary"} data-testid="motion-viewer-source-badge">
          {!live ? <span className="ek-viewer-capsule-dot" aria-hidden="true" /> : null}
          <span>{live ? msg.liveShort : msg.motionOnlyShort}</span>
        </Badge>

        {controlState.motionStatus !== "full" ? (
          <Badge
            variant={controlState.motionStatus === "reduced" ? "pending" : "outline"}
            data-testid="motion-viewer-motion-status"
          >
            {controlState.motionStatus === "reduced" ? msg.reducedShort : msg.staticShort}
          </Badge>
        ) : null}

        {controlState.effectiveRate !== 1 ? (
          <span className="ek-viewer-capsule-rate" data-testid="motion-viewer-rate-badge">
            {controlState.effectiveRate}×
          </span>
        ) : null}
      </div>

      {hasEntrance ? (
        <>
          <span className="ek-viewer-capsule-divider" aria-hidden="true" />
          <button
            type="button"
            name="skipEntrance"
            className="ek-viewer-capsule-btn"
            data-testid="motion-viewer-skip-entrance"
            title={msg.skipEntrance}
            onClick={onSkipEntrance}
          >
            <SkipForward size={12} aria-hidden="true" />
            <span>{msg.skipEntrance}</span>
          </button>
        </>
      ) : null}

      <span className="ek-viewer-capsule-divider" aria-hidden="true" />

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={`ek-viewer-capsule-btn${open ? " ek-viewer-capsule-btn--active" : ""}`}
            data-testid="motion-viewer-settings-trigger"
            aria-label={msg.settingsAria}
            title={labels.title}
            onKeyDown={handleSettingsTriggerKeyDown}
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            <ChevronDown
              className={`ek-viewer-capsule-chevron${
                open ? " ek-viewer-capsule-chevron--open" : ""
              }`}
              aria-hidden="true"
            />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          className="ek-viewer-popover"
          data-testid="motion-viewer-popover"
          onKeyDown={stopNonEscapeKeyDown}
        >
          <div className="ek-viewer-popover-head">
            <span className="ek-viewer-popover-title">{labels.title}</span>
            <Badge variant={live ? "live" : "secondary"}>
              {!live ? <span className="ek-viewer-capsule-dot" aria-hidden="true" /> : null}
              <span>{live ? msg.liveShort : msg.motionOnlyShort}</span>
            </Badge>
          </div>

          <div className="ek-viewer-section">
            {mode === EditorMode.PREVIEW ? (
              <div className="ek-viewer-switch-row">
                <div className="ek-viewer-switch-meta">
                  <span className="ek-viewer-field-label">{msg.sourceLabel}</span>
                  <span className="ek-viewer-switch-desc">
                    {viewer.previewSource === "live" ? msg.sourceLive : msg.sourceNone}
                  </span>
                </div>
                <Switch
                  size="sm"
                  checked={viewer.previewSource === "live"}
                  aria-label={msg.sourceLabel}
                  data-testid="motion-viewer-source-switch"
                  onCheckedChange={handleSourceChange}
                />
              </div>
            ) : (
              <div className="ek-viewer-locked-row" data-testid="motion-viewer-source-locked">
                <Lock size={12} className="shrink-0" aria-hidden="true" />
                <span>{msg.sourceDisplayLocked}</span>
              </div>
            )}
          </div>

          <Separator />

          <div className="ek-viewer-section">
            <div className="ek-viewer-field">
              <span className="ek-viewer-field-label">{msg.targetLabel}</span>
              <Select value={encodedTarget} onValueChange={handleTargetChange}>
                <SelectTrigger
                  size="sm"
                  name="viewerTarget"
                  data-testid="motion-viewer-target-select"
                  aria-label={msg.targetLabel}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EMPTY_SELECT_VALUE}>{msg.targetAll}</SelectItem>
                  {nodes.map((node) => (
                    <SelectItem key={node.id} value={node.id}>
                      {node.name} ({node.id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="ek-viewer-grid-2">
              <div className="ek-viewer-field">
                <span className="ek-viewer-field-label">{msg.modeLabel}</span>
                <Select value={controlState.effectiveMode} onValueChange={handleModeChange}>
                  <SelectTrigger
                    size="sm"
                    name="viewerMode"
                    data-testid="motion-viewer-mode-select"
                    aria-label={msg.modeLabel}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {motionModes.map((item) => (
                      <SelectItem
                        key={item.value}
                        value={item.value}
                        disabled={isViewerModeBlockedByCanvas(viewer, target, item.value)}
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-viewer-field">
                <span className="ek-viewer-field-label">{msg.rateLabel}</span>
                <Select value={String(controlState.effectiveRate)} onValueChange={handleRateChange}>
                  <SelectTrigger
                    size="sm"
                    name="viewerRate"
                    data-testid="motion-viewer-rate-select"
                    aria-label={msg.rateLabel}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MOTION_PREVIEW_RATES.map((rate) => (
                      <SelectItem key={rate} value={String(rate)}>
                        {rate}×
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {systemReducedMotion ? (
              <div
                className="ek-viewer-system-notice"
                role="status"
                data-testid="motion-viewer-system-reduced-notice"
              >
                <Info size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{msg.systemReducedHint}</span>
              </div>
            ) : null}
          </div>

          <Separator />

          <div className="ek-viewer-section">
            <div className="ek-viewer-field">
              <span className="ek-viewer-field-label">{msg.qualityLabel}</span>
              <Select value={viewer.quality ?? "auto"} onValueChange={handleQualityChange}>
                <SelectTrigger
                  size="sm"
                  name="viewerQuality"
                  data-testid="motion-viewer-quality-select"
                  aria-label={msg.qualityLabel}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MOTION_QUALITIES.map((quality) => (
                    <SelectItem key={quality} value={quality}>
                      {labels[quality]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div
              className="ek-viewer-metrics"
              data-motion-metrics=""
              data-testid="motion-viewer-metrics"
            >
              {metricsView ? (
                <>
                  <div className="ek-viewer-metrics-head">
                    <Badge variant={metricsView.degraded ? "pending" : "secondary"}>
                      {metricsView.levelLabel}
                    </Badge>
                    {metricsView.reasonLabel ? (
                      <Badge variant="outline">{metricsView.reasonLabel}</Badge>
                    ) : null}
                  </div>
                  <div className="ek-viewer-metrics-grid">
                    <div className="ek-viewer-metric-cell">
                      <span className="ek-viewer-metric-label">{msg.metricsFps}</span>
                      <span className="ek-viewer-metric-value">
                        {metricsView.fps !== null ? `${metricsView.fps} FPS` : "—"}
                      </span>
                      <span className="ek-viewer-metric-sub">{metricsView.frameIntervalText}</span>
                    </div>
                    <div className="ek-viewer-metric-cell">
                      <span className="ek-viewer-metric-label">{msg.metricsActive}</span>
                      <span className="ek-viewer-metric-value">{metricsView.activeCount}</span>
                    </div>
                    <div className="ek-viewer-metric-cell">
                      <span className="ek-viewer-metric-label">{msg.metricsLatency}</span>
                      <span className="ek-viewer-metric-value">
                        {metricsView.updateLatencyText}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <span className="ek-viewer-metrics-empty">{msg.metricsWaiting}</span>
              )}
            </div>
          </div>

          <span className="ek-viewer-footer-hint">{msg.localPreferenceHint}</span>
        </PopoverContent>
      </Popover>
    </div>
  );
}
