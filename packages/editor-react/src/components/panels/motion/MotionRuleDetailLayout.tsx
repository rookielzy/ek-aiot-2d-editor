import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Link2,
  Play,
  SlidersHorizontal,
  Square,
  Trash2,
} from "lucide-react";
import { MOTION_PREVIEW_RATES } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../ui/collapsible";
import { Input } from "../../ui/input";
import { Switch } from "../../ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import {
  resolveMotionSlotIcon,
  resolveMotionStatusBadge,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "./motionUiHelpers";

export interface MotionRuleDetailLayoutHandle {
  openAdvanced: (field?: string) => void;
}

export interface MotionRuleDetailLayoutProps {
  detail: MotionRuleDetailMeta;
  editable: boolean;
  messages: ReactEditorMessages;
  showUnboundGuidance?: boolean;
  canUseIndependentSource?: boolean;
  previewing: boolean;
  previewRate: MotionPreviewRate;
  showSampleInput?: boolean;
  sampleText?: string;
  focusField?: string;
  children?: ReactNode;
  advanced?: ReactNode;
  previewExtra?: ReactNode;
  onBack: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
  onBindDevice: () => void;
  onTogglePreview: () => void;
  onPreviewRateChange: (rate: MotionPreviewRate) => void;
  onSampleTextChange?: (value: string) => void;
  onFocusFieldHandled?: () => void;
}

export const MotionRuleDetailLayout = forwardRef<
  MotionRuleDetailLayoutHandle,
  MotionRuleDetailLayoutProps
>(function MotionRuleDetailLayout(
  {
    detail,
    editable,
    messages,
    showUnboundGuidance = false,
    canUseIndependentSource = false,
    previewing,
    previewRate,
    showSampleInput = false,
    sampleText = "",
    focusField,
    children,
    advanced,
    previewExtra,
    onBack,
    onToggle,
    onDelete,
    onBindDevice,
    onTogglePreview,
    onPreviewRateChange,
    onSampleTextChange,
    onFocusFieldHandled,
  },
  ref,
) {
  const mp = messages.motionPanel;
  const badge = resolveMotionStatusBadge(detail.status, detail.statusReasonCode, mp);
  const IconComponent = resolveMotionSlotIcon(detail.slot, detail.subKind);
  const previewBlockedByPurpose = detail.statusReasonCode === "purpose_blocks_illustration";

  const detailRootRef = useRef<HTMLElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);
  const advancedSectionRef = useRef<HTMLDivElement | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const pendingFocusFieldRef = useRef<string | undefined>(undefined);
  const pendingIndependentFocusRef = useRef(false);

  const findFocusTarget = useCallback((root: HTMLElement, field: string): HTMLElement | null => {
    const escaped = field.replace(/["\\]/g, "\\$&");
    return (
      root.querySelector<HTMLElement>(`[data-focus-field="${escaped}"]`) ??
      root.querySelector<HTMLElement>(`[name="${escaped}"]`)
    );
  }, []);

  const tryFocusField = useCallback(
    (field: string): boolean => {
      const root = detailRootRef.current;
      if (!root) return false;
      const target = findFocusTarget(root, field);
      if (target && !target.closest("[hidden]")) {
        target.scrollIntoView?.({ block: "nearest" });
        target.focus();
        onFocusFieldHandled?.();
        return true;
      }
      return false;
    },
    [findFocusTarget, onFocusFieldHandled],
  );

  // Focus back button on initial mount when no focusField was requested
  useEffect(() => {
    if (focusField) return;
    queueMicrotask(() => {
      const root = detailRootRef.current;
      if (root && !root.contains(document.activeElement)) {
        backBtnRef.current?.focus();
      }
    });
  }, []);

  // Apply requested focusField, opening Advanced collapsible if needed
  useEffect(() => {
    if (!focusField) return;
    if (tryFocusField(focusField)) return;
    if (advancedSectionRef.current) {
      pendingFocusFieldRef.current = focusField;
      setAdvancedOpen(true);
    }
  }, [focusField, tryFocusField]);

  // Complete deferred focus once Advanced finishes opening
  useEffect(() => {
    if (!advancedOpen) return;
    if (pendingFocusFieldRef.current) {
      const field = pendingFocusFieldRef.current;
      pendingFocusFieldRef.current = undefined;
      queueMicrotask(() => {
        tryFocusField(field);
      });
    } else if (pendingIndependentFocusRef.current) {
      pendingIndependentFocusRef.current = false;
      queueMicrotask(() => {
        const target =
          advancedSectionRef.current?.querySelector<HTMLElement>(
            '[data-testid="independent-source-section"] button, [data-testid="independent-source-section"] input, button, input, [tabindex]',
          ) ?? null;
        target?.focus();
      });
    }
  }, [advancedOpen, tryFocusField]);

  useImperativeHandle(
    ref,
    () => ({
      openAdvanced(field?: string) {
        if (field) pendingFocusFieldRef.current = field;
        setAdvancedOpen(true);
      },
    }),
    [],
  );

  function hasOpenChildOverlay(): boolean {
    const scope = detailRootRef.current?.closest(".ek-shell") ?? document;
    const overlays = scope.querySelectorAll<HTMLElement>(
      '[data-ek-ui-overlay="popover"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="dialog"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="select"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="dropdown"]:not([hidden]):not([data-state="closed"]), dialog[open]',
    );
    return overlays.length > 0;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLElement>): void {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (hasOpenChildOverlay()) return;
    event.preventDefault();
    event.stopPropagation();
    onBack();
  }

  function handleUseIndependentSource(): void {
    pendingIndependentFocusRef.current = true;
    setAdvancedOpen(true);
    if (advancedOpen) {
      pendingIndependentFocusRef.current = false;
      queueMicrotask(() => {
        const target =
          advancedSectionRef.current?.querySelector<HTMLElement>(
            '[data-testid="independent-source-section"] button, [data-testid="independent-source-section"] input, button, input, [tabindex]',
          ) ?? null;
        target?.focus();
      });
    }
  }

  return (
    <section
      ref={detailRootRef}
      className="ek-motion-detail"
      tabIndex={-1}
      data-testid="motion-rule-detail"
      data-detail-rule-id={detail.id}
      onKeyDown={handleKeyDown}
    >
      {/* 1. Sticky Header */}
      <header className="ek-motion-detail-header" data-testid="motion-detail-header">
        <div className="ek-motion-detail-back-row">
          <button
            ref={backBtnRef}
            type="button"
            className="ek-motion-detail-back"
            data-testid="motion-detail-back"
            onClick={onBack}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>{mp.backToList}</span>
          </button>

          <div className="ek-motion-detail-actions">
            {detail.supportsToggle ? (
              <Switch
                size="sm"
                checked={detail.enabled}
                disabled={!editable || !detail.canToggle}
                aria-label={`${mp.enableRule}: ${detail.title}`}
                data-testid="motion-detail-toggle"
                onCheckedChange={onToggle}
              />
            ) : null}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="ek-motion-icon-btn ek-motion-icon-btn--danger"
                  disabled={!editable}
                  aria-label={`${mp.deleteRule}: ${detail.title}`}
                  data-testid="motion-detail-delete"
                  onClick={onDelete}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{mp.deleteRule}</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="ek-motion-detail-title-row">
          <div className="ek-motion-detail-identity">
            <span className="ek-motion-card-icon" aria-hidden="true">
              <IconComponent size={14} />
            </span>
            <span className="ek-motion-detail-title">{detail.title}</span>
          </div>
          <Badge
            variant={badge.variant}
            title={detail.statusReason}
            data-testid="motion-detail-status"
          >
            {badge.label}
          </Badge>
        </div>
      </header>

      {/* Unbound Device Guidance Bar */}
      {showUnboundGuidance ? (
        <div className="ek-motion-unbound-bar" role="status" data-testid="motion-unbound-guidance">
          <div className="ek-motion-unbound-title">
            <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
            <span>{mp.unboundGuidanceTitle}</span>
          </div>
          <p className="ek-motion-unbound-body">{mp.unboundGuidanceBody}</p>
          <div className="ek-motion-unbound-actions">
            <button
              type="button"
              className="ek-motion-unbound-btn"
              data-testid="motion-guidance-bind-device"
              onClick={onBindDevice}
            >
              <Link2 size={12} aria-hidden="true" />
              <span>{mp.goBindDevice}</span>
            </button>
            {canUseIndependentSource ? (
              <button
                type="button"
                className="ek-motion-unbound-btn"
                disabled={!editable}
                data-testid="motion-guidance-independent-source"
                onClick={handleUseIndependentSource}
              >
                <span>{mp.useIndependentSource}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 2. Core Configuration Slot */}
      <div className="ek-motion-detail-body" data-testid="motion-detail-core">
        {children}

        {/* 3. Collapsible Advanced Settings Slot */}
        {advanced ? (
          <div ref={advancedSectionRef}>
            <Collapsible
              open={advancedOpen}
              onOpenChange={setAdvancedOpen}
              className="ek-motion-detail-advanced"
            >
              <CollapsibleTrigger
                className="ek-motion-detail-advanced-trigger"
                data-testid="motion-detail-advanced-trigger"
              >
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal size={13} aria-hidden="true" />
                  <span>
                    {mp.advancedSettings}
                    {detail.advancedCount > 0 ? ` · ${detail.advancedCount}` : null}
                  </span>
                </span>
                <ChevronRight className="ek-motion-detail-advanced-chevron" aria-hidden="true" />
              </CollapsibleTrigger>
              <CollapsibleContent
                className="ek-motion-detail-advanced-body"
                data-testid="motion-detail-advanced-content"
              >
                {advanced}
              </CollapsibleContent>
            </Collapsible>
          </div>
        ) : null}
      </div>

      {/* 4. Sticky Bottom Isolated Preview Bar */}
      <footer
        className="ek-motion-preview-bar"
        data-active={previewing ? "true" : undefined}
        data-testid="motion-detail-preview-bar"
      >
        {previewing ? (
          <div
            className="ek-motion-preview-status"
            role="status"
            data-testid="motion-preview-active-banner"
          >
            <span className="ek-motion-preview-status-dot" aria-hidden="true" />
            <span>{mp.previewActiveNotice}</span>
          </div>
        ) : null}

        <div className="ek-motion-preview-controls">
          <Button
            type="button"
            size="sm"
            variant={previewing ? "default" : "outline"}
            data-ek-ui-control=""
            disabled={!editable || !detail.canPreview}
            data-testid="motion-detail-preview-toggle"
            onClick={onTogglePreview}
          >
            {previewing ? (
              <Square size={12} aria-hidden="true" />
            ) : (
              <Play size={12} aria-hidden="true" />
            )}
            <span>{previewing ? mp.previewStop : mp.previewPlay}</span>
          </Button>

          <div
            className="ek-motion-rate-group"
            role="group"
            aria-label={mp.previewRateLabel}
            data-testid="motion-preview-rates"
          >
            {MOTION_PREVIEW_RATES.map((rate) => (
              <button
                key={rate}
                type="button"
                className="ek-motion-rate-btn"
                disabled={!editable || !detail.canPreview}
                aria-pressed={previewRate === rate}
                data-testid={`motion-preview-rate-${rate}`}
                onClick={() => onPreviewRateChange(rate)}
              >
                {rate}×
              </button>
            ))}
          </div>
        </div>

        {showSampleInput && detail.canPreview ? (
          <div className="ek-motion-preview-sample">
            <label className="ek-motion-preview-sample-label" htmlFor={`ek-sample-${detail.id}`}>
              {mp.previewSampleLabel}
            </label>
            <Input
              id={`ek-sample-${detail.id}`}
              size="sm"
              tabularNums
              disabled={!editable}
              value={sampleText}
              placeholder={mp.previewSamplePlaceholder}
              data-testid="motion-preview-sample-input"
              onChange={(event) => onSampleTextChange?.(event.target.value)}
            />
          </div>
        ) : null}

        {previewExtra && detail.canPreview ? (
          <div className="ek-motion-preview-extra">{previewExtra}</div>
        ) : null}

        {!detail.canPreview ? (
          <div className="ek-motion-preview-hint">
            {previewBlockedByPurpose ? mp.previewBlockedByPurpose : mp.previewUnavailable}
          </div>
        ) : null}
      </footer>
    </section>
  );
});
