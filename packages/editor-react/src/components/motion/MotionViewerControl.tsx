import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronDown, Info, Lock, Pause, Play, SkipForward, SlidersHorizontal } from "lucide-react";
import {
  EMPTY_SELECT_VALUE,
  EditorMode,
  MOTION_PREVIEW_RATES,
  MOTION_QUALITIES,
  VIEWER_LABELS,
  buildViewerMetricsView,
  changeViewer,
  decodeSelectValue,
  encodeSelectValue,
  resolveViewerMotionStatus,
  usesLiveInput,
  viewerPreference,
  type EditorModeType,
  type MotionMetrics,
  type MotionPreference,
  type MotionQuality,
  type MotionViewer,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorLocale, ReactEditorMessages } from "../../i18n/messages";
import { Badge } from "../ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Separator } from "../ui/separator";
import { Switch } from "../ui/switch";

export interface MotionViewerControlProps {
  mode: EditorModeType;
  locale: ReactEditorLocale;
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
  locale,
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

  const labels = VIEWER_LABELS[locale];
  const live = usesLiveInput(mode, viewer.previewSource);
  const preference = viewerPreference(viewer, target);
  const effectiveStatus = resolveViewerMotionStatus(viewer, preference, systemReducedMotion);
  const activeRate = preference.rate ?? viewer.rate ?? 1;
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
    if (value !== "full" && value !== "reduced" && value !== "static") return;
    patchViewer({ mode: value });
  }

  function handleRateChange(value: string): void {
    const parsed = Number(value);
    if (parsed !== 0.5 && parsed !== 1 && parsed !== 2) return;
    patchViewer({ rate: parsed });
  }

  function handleQualityChange(value: string): void {
    if (!(MOTION_QUALITIES as readonly string[]).includes(value)) return;
    onViewerChange({
      ...viewer,
      quality: value as MotionQuality,
    });
  }

  function handleCapsuleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape") return;
    event.stopPropagation();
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
      onKeyDown={handleCapsuleKeyDown}
    >
      <button
        type="button"
        name="viewerPause"
        className={`ek-viewer-capsule-btn ek-viewer-capsule-btn--icon${
          preference.paused ? " ek-viewer-capsule-btn--active" : ""
        }`}
        data-testid="motion-viewer-pause"
        aria-pressed={Boolean(preference.paused)}
        aria-label={preference.paused ? labels.resume : labels.pause}
        title={preference.paused ? labels.resume : labels.pause}
        onClick={() => patchViewer({ paused: !preference.paused })}
      >
        {preference.paused ? (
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

        {effectiveStatus !== "full" ? (
          <Badge
            variant={effectiveStatus === "reduced" ? "pending" : "outline"}
            data-testid="motion-viewer-motion-status"
          >
            {effectiveStatus === "reduced" ? msg.reducedShort : msg.staticShort}
          </Badge>
        ) : null}

        {activeRate !== 1 ? (
          <span className="ek-viewer-capsule-rate" data-testid="motion-viewer-rate-badge">
            {activeRate}×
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
                <Select value={preference.mode ?? "full"} onValueChange={handleModeChange}>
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
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-viewer-field">
                <span className="ek-viewer-field-label">{msg.rateLabel}</span>
                <Select value={String(activeRate)} onValueChange={handleRateChange}>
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
