import {
  CanvasSizeMode,
  formatUnderlayImportError,
  formatUnderlayImportNotice,
  type CanvasPurpose,
  type UnderlayImportSnapshot,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useRef, type ChangeEvent } from "react";

import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import { useControlDraftSession } from "../../hooks/useControlDraftSession";
import type { ReactEditorMessages } from "../../i18n/messages";
import {
  getCanvasPurposeOption,
  isCanvasPurpose,
  listCanvasPurposeOptions,
} from "../../utils/canvasPurpose";
import { formatNumberForInput, parseFiniteNumber } from "../../utils/numberInput";
import { Badge } from "../ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { FieldLabel, HelperText, PanelCard, PanelSectionTitle, RowField } from "./panelShared";

export type CanvasUnderlayPanelControls = {
  readonly enabled: boolean;
  readonly snapshot: UnderlayImportSnapshot;
  readonly importFile: (file: File) => Promise<boolean>;
  readonly removeUnderlay: () => void;
};

export type CanvasSettingsPanelProps = {
  editable: boolean;
  messages: ReactEditorMessages;
  underlayControls?: CanvasUnderlayPanelControls | null;
  focusPurposeNonce?: number;
  onFocusPurposeHandled?: () => void;
};

const NO_OP_RESULT = Object.freeze({ status: "no-op" } as const);

export function CanvasSettingsPanel({
  editable,
  messages,
  underlayControls,
  focusPurposeNonce = 0,
  onFocusPurposeHandled,
}: CanvasSettingsPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const canvas = snapshot.document.canvas;
  const snapping = snapshot.session.snapping;
  const msg = messages.canvasSettings;
  const purposeSelectRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (focusPurposeNonce <= 0) return;
    const trigger = purposeSelectRef.current;
    if (!trigger) return;
    trigger.scrollIntoView?.({ block: "nearest" });
    trigger.focus();
    onFocusPurposeHandled?.();
  }, [focusPurposeNonce, onFocusPurposeHandled]);

  const widthDraft = useControlDraftSession({
    targetKey: "canvas",
    fieldKey: "fixedSize.width",
    enabled: editable && canvas.sizeMode === CanvasSizeMode.FIXED,
    canonicalValue: formatNumberForInput(canvas.fixedSize.width),
    commit: (raw) => {
      const width = parseFiniteNumber(raw);
      if (width === null) return NO_OP_RESULT;
      const latest = controller.getSnapshot().document.canvas.fixedSize;
      return controller.actions.setCanvasFixedSize(width, latest.height);
    },
  });
  const heightDraft = useControlDraftSession({
    targetKey: "canvas",
    fieldKey: "fixedSize.height",
    enabled: editable && canvas.sizeMode === CanvasSizeMode.FIXED,
    canonicalValue: formatNumberForInput(canvas.fixedSize.height),
    commit: (raw) => {
      const height = parseFiniteNumber(raw);
      if (height === null) return NO_OP_RESULT;
      const latest = controller.getSnapshot().document.canvas.fixedSize;
      return controller.actions.setCanvasFixedSize(latest.width, height);
    },
  });
  const backgroundColorDraft = useControlDraftSession({
    targetKey: "canvas",
    fieldKey: "backgroundColor",
    enabled: editable,
    canonicalValue: canvas.backgroundColor,
    createProjection: (color) => ({ kind: "canvas-background", color }),
    commit: (color) => controller.actions.setCanvasBackgroundColor(color),
  });
  const gridSizeDraft = useControlDraftSession({
    targetKey: "canvas-grid",
    fieldKey: "size",
    enabled: editable,
    canonicalValue: formatNumberForInput(canvas.grid.size),
    commit: (raw) => {
      const value = parseFiniteNumber(raw);
      return value === null ? NO_OP_RESULT : controller.actions.setGridSize(value);
    },
  });
  const gridColorDraft = useControlDraftSession({
    targetKey: "canvas-grid",
    fieldKey: "color",
    enabled: editable,
    canonicalValue: canvas.grid.color,
    createProjection: (color) => ({ kind: "canvas-grid-color", color }),
    commit: (color) => controller.actions.setGridColor(color),
  });
  const gridOpacityDraft = useControlDraftSession({
    targetKey: "canvas-grid",
    fieldKey: "opacity",
    enabled: editable,
    canonicalValue: formatNumberForInput(canvas.grid.opacity),
    commit: (raw) => {
      const value = parseFiniteNumber(raw);
      return value === null ? NO_OP_RESULT : controller.actions.setGridOpacity(value);
    },
  });
  const gridStrokeWidthDraft = useControlDraftSession({
    targetKey: "canvas-grid",
    fieldKey: "strokeWidth",
    enabled: editable,
    canonicalValue: formatNumberForInput(canvas.grid.strokeWidth),
    commit: (raw) => {
      const value = parseFiniteNumber(raw);
      return value === null ? NO_OP_RESULT : controller.actions.setGridStrokeWidth(value);
    },
  });
  const underlay = canvas.underlay;
  const underlayEnabled = Boolean(underlayControls?.enabled);
  const underlayImportSnapshot = underlayControls?.snapshot ?? null;
  const underlayImporting =
    underlayImportSnapshot?.status === "opening" || underlayImportSnapshot?.status === "uploading";
  const underlayFileInputRef = useRef<HTMLInputElement | null>(null);
  const underlayOpacityDraft = useControlDraftSession({
    targetKey: "canvas",
    fieldKey: "underlay.opacity",
    enabled: editable && Boolean(underlay),
    canonicalValue: formatNumberForInput(underlay?.opacity ?? 1),
    createProjection: (raw) => {
      const parsed = parseFiniteNumber(raw);
      return {
        kind: "canvas-underlay-opacity",
        opacity: parsed ?? underlay?.opacity ?? 1,
      };
    },
    commit: (raw) => {
      const value = parseFiniteNumber(raw);
      return value === null
        ? NO_OP_RESULT
        : controller.actions.updateCanvasUnderlay({ opacity: value });
    },
  });
  const parsedUnderlayOpacity = parseFiniteNumber(underlayOpacityDraft.value);
  const underlayOpacityPercent = Math.round(
    (parsedUnderlayOpacity === null ? 1 : Math.min(1, Math.max(0, parsedUnderlayOpacity))) * 100,
  );
  const underlayDisplayName =
    underlay?.fileName && underlay.fileName.trim().length > 0
      ? underlay.fileName.trim()
      : msg.underlayUnnamedFile;
  const underlayPageText = msg.underlayPageSummary.replace("{page}", String(underlay?.page ?? 1));
  const underlayErrorMessage = underlayImportSnapshot?.error
    ? formatUnderlayImportError(underlayImportSnapshot.error, msg)
    : null;
  const underlayNoticeMessages = (underlayImportSnapshot?.notices ?? []).map((notice) =>
    formatUnderlayImportNotice(notice, msg),
  );

  function handleUnderlaySelectClick(): void {
    if (!editable || !underlayEnabled) return;
    underlayFileInputRef.current?.click();
  }

  function handleUnderlayFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    if (!file || !editable || !underlayEnabled) return;
    void underlayControls?.importFile(file);
  }

  function guard(action: () => void): void {
    if (!editable) return;
    action();
  }

  const currentPurpose: CanvasPurpose = canvas.motion?.purpose ?? "monitoring";
  const currentPurposeMeta = getCanvasPurposeOption(currentPurpose, msg);
  const purposeOptions = listCanvasPurposeOptions(msg);

  return (
    <section className="ek-property-group ek-editor-react__panel-section">
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>

      <div
        className={
          editable
            ? "ek-editor-react__panel-stack"
            : "ek-editor-react__panel-stack ek-editor-react__panel-stack--disabled"
        }
      >
        <label className="ek-editor-react__field">
          <FieldLabel>{msg.sizeMode}</FieldLabel>
          <select
            className="ek-editor-react__select"
            value={canvas.sizeMode}
            disabled={!editable}
            onChange={(event) => {
              const value = event.currentTarget.value;
              guard(() => {
                if (value === CanvasSizeMode.FIT)
                  controller.actions.setCanvasSizeMode(CanvasSizeMode.FIT);
                if (value === CanvasSizeMode.FIXED) {
                  controller.actions.setCanvasSizeMode(CanvasSizeMode.FIXED);
                }
              });
            }}
          >
            <option value={CanvasSizeMode.FIT}>{msg.fit}</option>
            <option value={CanvasSizeMode.FIXED}>{msg.fixed}</option>
          </select>
        </label>

        {canvas.sizeMode === CanvasSizeMode.FIXED ? (
          <div className="ek-editor-react__field-grid ek-editor-react__field-grid--2">
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.width}</FieldLabel>
              <input
                className="ek-editor-react__input"
                type="number"
                min={1}
                disabled={!editable}
                value={widthDraft.value}
                onFocus={widthDraft.onFocus}
                onChange={(event) => widthDraft.onInput(event.currentTarget.value)}
                onBlur={widthDraft.onBlur}
                onKeyDown={widthDraft.onKeyDown}
              />
            </label>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.height}</FieldLabel>
              <input
                className="ek-editor-react__input"
                type="number"
                min={1}
                disabled={!editable}
                value={heightDraft.value}
                onFocus={heightDraft.onFocus}
                onChange={(event) => heightDraft.onInput(event.currentTarget.value)}
                onBlur={heightDraft.onBlur}
                onKeyDown={heightDraft.onKeyDown}
              />
            </label>
          </div>
        ) : null}

        <label className="ek-editor-react__field">
          <FieldLabel>{msg.backgroundColor}</FieldLabel>
          <input
            className="ek-editor-react__input ek-editor-react__input--compact"
            type="color"
            disabled={!editable}
            ref={backgroundColorDraft.colorInputRef}
            value={backgroundColorDraft.value}
            onChange={() => {}}
          />
        </label>

        <div className="ek-canvas-purpose-card" data-testid="canvas-purpose-section">
          <div className="ek-canvas-purpose-header">
            <span className="ek-canvas-purpose-title">{msg.motionPolicyTitle}</span>
            <Badge variant={currentPurposeMeta.variant} data-testid="canvas-purpose-badge">
              {currentPurposeMeta.label}
            </Badge>
          </div>
          <Select
            value={currentPurpose}
            disabled={!editable}
            onValueChange={(value) => {
              if (!editable || !isCanvasPurpose(value)) return;
              controller.actions.setCanvasPurpose(value);
            }}
          >
            <SelectTrigger
              ref={purposeSelectRef}
              size="sm"
              data-testid="canvas-purpose-select"
              aria-label={msg.canvasPurposeLabel}
            >
              <SelectValue>{currentPurposeMeta.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {purposeOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="ek-canvas-purpose-desc" data-testid="canvas-purpose-description">
            {currentPurposeMeta.description}
          </p>
        </div>

        {underlayEnabled ? (
          <PanelCard className="ek-editor-react__underlay-card">
            <div data-testid="canvas-underlay-section" className="ek-editor-react__underlay-body">
              <FieldLabel>{msg.underlayTitle}</FieldLabel>

              <input
                ref={underlayFileInputRef}
                className="ek-editor-react__hidden-input"
                type="file"
                accept=".pdf,application/pdf"
                hidden
                disabled={!editable}
                data-testid="underlay-file-input"
                onChange={handleUnderlayFileChange}
              />

              {!underlay ? (
                <button
                  type="button"
                  className="ek-editor-react__button"
                  data-testid="underlay-import-button"
                  disabled={!editable}
                  onClick={handleUnderlaySelectClick}
                >
                  {msg.underlayImport}
                </button>
              ) : (
                <>
                  <div className="ek-editor-react__underlay-meta">
                    <div
                      className="ek-editor-react__underlay-file-name"
                      title={underlayDisplayName}
                      data-testid="underlay-file-name"
                    >
                      {underlayDisplayName}
                    </div>
                    <div className="ek-editor-react__underlay-submeta">
                      <span data-testid="underlay-page-summary">{underlayPageText}</span>
                      <span>
                        {underlay.width} × {underlay.height}
                      </span>
                    </div>
                  </div>

                  <RowField>
                    <FieldLabel>{msg.underlayVisible}</FieldLabel>
                    <input
                      type="checkbox"
                      data-testid="underlay-visible-toggle"
                      disabled={!editable}
                      checked={underlay.visible}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        guard(() => controller.actions.updateCanvasUnderlay({ visible: checked }));
                      }}
                    />
                  </RowField>

                  <label className="ek-editor-react__field">
                    <div className="ek-editor-react__split-row">
                      <FieldLabel>{msg.underlayOpacity}</FieldLabel>
                      <span
                        className="ek-editor-react__helper-text"
                        data-testid="underlay-opacity-value"
                      >
                        {underlayOpacityPercent}%
                      </span>
                    </div>
                    <input
                      ref={underlayOpacityDraft.rangeInputRef}
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      className="ek-editor-react__underlay-range"
                      data-testid="underlay-opacity-slider"
                      disabled={!editable}
                      value={underlayOpacityDraft.value}
                      onChange={() => {}}
                    />
                  </label>

                  <div className="ek-editor-react__button-grid ek-editor-react__button-grid--2">
                    <button
                      type="button"
                      className="ek-editor-react__button"
                      data-testid="underlay-replace-button"
                      disabled={!editable}
                      onClick={handleUnderlaySelectClick}
                    >
                      {msg.underlayReplace}
                    </button>
                    <button
                      type="button"
                      className="ek-editor-react__button ek-editor-react__button--danger-outline"
                      data-testid="underlay-remove-button"
                      disabled={!editable}
                      onClick={() => guard(() => underlayControls?.removeUnderlay())}
                    >
                      {msg.underlayRemove}
                    </button>
                  </div>
                </>
              )}

              {underlayImporting ? (
                <div role="status" className="ek-editor-react__helper-text">
                  {msg.underlayImporting}
                </div>
              ) : null}

              {underlayErrorMessage ? (
                <div
                  role="alert"
                  className="ek-editor-react__underlay-error"
                  data-testid="underlay-error"
                >
                  {underlayErrorMessage}
                </div>
              ) : null}

              {underlayNoticeMessages.map((noticeText, index) => (
                <div
                  key={index}
                  role="status"
                  className="ek-editor-react__warning-text"
                  data-testid="underlay-notice"
                >
                  {noticeText}
                </div>
              ))}
            </div>
          </PanelCard>
        ) : null}

        <PanelCard>
          <RowField>
            <FieldLabel>{msg.grid}</FieldLabel>
            <input
              type="checkbox"
              disabled={!editable}
              checked={canvas.grid.enabled}
              onChange={(event) =>
                guard(() => controller.actions.setGridEnabled(event.currentTarget.checked))
              }
            />
          </RowField>

          <div className="ek-editor-react__field-grid ek-editor-react__field-grid--2">
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.spacing}</FieldLabel>
              <input
                className="ek-editor-react__input"
                type="number"
                min={4}
                disabled={!editable}
                value={gridSizeDraft.value}
                onFocus={gridSizeDraft.onFocus}
                onChange={(event) => gridSizeDraft.onInput(event.currentTarget.value)}
                onBlur={gridSizeDraft.onBlur}
                onKeyDown={gridSizeDraft.onKeyDown}
              />
            </label>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.color}</FieldLabel>
              <input
                className="ek-editor-react__input ek-editor-react__input--compact"
                type="color"
                disabled={!editable}
                ref={gridColorDraft.colorInputRef}
                value={gridColorDraft.value}
                onChange={() => {}}
              />
            </label>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.opacity}</FieldLabel>
              <input
                className="ek-editor-react__input"
                type="number"
                min={0}
                max={1}
                step={0.05}
                disabled={!editable}
                value={gridOpacityDraft.value}
                onFocus={gridOpacityDraft.onFocus}
                onChange={(event) => gridOpacityDraft.onInput(event.currentTarget.value)}
                onBlur={gridOpacityDraft.onBlur}
                onKeyDown={gridOpacityDraft.onKeyDown}
              />
            </label>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.strokeWidth}</FieldLabel>
              <input
                className="ek-editor-react__input"
                type="number"
                min={1}
                step={1}
                disabled={!editable}
                value={gridStrokeWidthDraft.value}
                onFocus={gridStrokeWidthDraft.onFocus}
                onChange={(event) => gridStrokeWidthDraft.onInput(event.currentTarget.value)}
                onBlur={gridStrokeWidthDraft.onBlur}
                onKeyDown={gridStrokeWidthDraft.onKeyDown}
              />
            </label>
          </div>
        </PanelCard>

        <PanelCard>
          <RowField>
            <FieldLabel>{msg.snapping}</FieldLabel>
            <input
              type="checkbox"
              disabled={!editable}
              checked={snapping.enabled}
              onChange={(event) =>
                guard(() => controller.actions.setSnappingEnabled(event.currentTarget.checked))
              }
            />
          </RowField>
          <label className="ek-editor-react__field">
            <FieldLabel>{msg.snappingThresholdPx}</FieldLabel>
            <input
              className="ek-editor-react__input"
              type="number"
              min={1}
              max={32}
              disabled={!editable}
              value={snapping.thresholdPx}
              onChange={(event) => {
                const value = parseFiniteNumber(event.currentTarget.value);
                if (editable && value !== null) controller.actions.setSnappingThresholdPx(value);
              }}
            />
          </label>
          <HelperText>{msg.snappingHintPrimary}</HelperText>
          <HelperText>{msg.snappingHintGrid}</HelperText>
          <HelperText>{msg.snappingHintBindings}</HelperText>
        </PanelCard>
      </div>
    </section>
  );
}
