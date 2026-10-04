import { CanvasSizeMode } from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import { useControlDraftSession } from "../../hooks/useControlDraftSession";
import type { ReactEditorMessages } from "../../i18n/messages";
import { formatNumberForInput, parseFiniteNumber } from "../../utils/numberInput";
import { FieldLabel, HelperText, PanelCard, PanelSectionTitle, RowField } from "./panelShared";

export type CanvasSettingsPanelProps = {
  editable: boolean;
  messages: ReactEditorMessages;
};

const NO_OP_RESULT = Object.freeze({ status: "no-op" } as const);

export function CanvasSettingsPanel({ editable, messages }: CanvasSettingsPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const canvas = snapshot.document.canvas;
  const snapping = snapshot.session.snapping;
  const msg = messages.canvasSettings;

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

  function guard(action: () => void): void {
    if (!editable) return;
    action();
  }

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
