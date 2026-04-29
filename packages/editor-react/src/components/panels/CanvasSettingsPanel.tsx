import { CanvasSizeMode } from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../i18n/messages";
import {
  FieldLabel,
  HelperText,
  PanelCard,
  PanelSectionTitle,
  RowField,
  toNumber,
} from "./panelShared";

export type CanvasSettingsPanelProps = {
  editable: boolean;
  messages: ReactEditorMessages;
};

export function CanvasSettingsPanel({ editable, messages }: CanvasSettingsPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const canvas = snapshot.headlessState.canvas;
  const snapping = snapshot.headlessState.snapping;
  const msg = messages.canvasSettings;

  function guard(action: () => void): void {
    if (!editable) return;
    action();
  }

  return (
    <section className="ek-editor-react__panel-section">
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
                value={canvas.fixedSize.width}
                onChange={(event) =>
                  guard(() =>
                    controller.actions.setCanvasFixedSize(
                      toNumber(event.currentTarget.value),
                      canvas.fixedSize.height,
                    ),
                  )
                }
              />
            </label>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.height}</FieldLabel>
              <input
                className="ek-editor-react__input"
                type="number"
                min={1}
                disabled={!editable}
                value={canvas.fixedSize.height}
                onChange={(event) =>
                  guard(() =>
                    controller.actions.setCanvasFixedSize(
                      canvas.fixedSize.width,
                      toNumber(event.currentTarget.value),
                    ),
                  )
                }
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
            value={canvas.backgroundColor}
            onChange={(event) =>
              guard(() => controller.actions.setCanvasBackgroundColor(event.currentTarget.value))
            }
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
                value={canvas.grid.size}
                onChange={(event) =>
                  guard(() => controller.actions.setGridSize(toNumber(event.currentTarget.value)))
                }
              />
            </label>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.color}</FieldLabel>
              <input
                className="ek-editor-react__input ek-editor-react__input--compact"
                type="color"
                disabled={!editable}
                value={canvas.grid.color}
                onChange={(event) =>
                  guard(() => controller.actions.setGridColor(event.currentTarget.value))
                }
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
                value={canvas.grid.opacity}
                onChange={(event) =>
                  guard(() =>
                    controller.actions.setGridOpacity(toNumber(event.currentTarget.value)),
                  )
                }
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
                value={canvas.grid.strokeWidth}
                onChange={(event) =>
                  guard(() =>
                    controller.actions.setGridStrokeWidth(toNumber(event.currentTarget.value)),
                  )
                }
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
              onChange={(event) =>
                guard(() =>
                  controller.actions.setSnappingThresholdPx(toNumber(event.currentTarget.value)),
                )
              }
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
