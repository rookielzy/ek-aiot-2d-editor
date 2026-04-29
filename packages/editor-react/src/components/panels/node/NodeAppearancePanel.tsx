import type { MaterialRenderType, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, PanelCard, PanelSectionTitle, RowField, toNumber } from "../panelShared";

const DEFAULT_BORDER_WIDTH = 2;

export type NodeAppearancePanelProps = {
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function NodeAppearancePanel({
  node,
  renderType,
  editable,
  messages,
}: NodeAppearancePanelProps) {
  const controller = useEditorController();
  const msg = messages.nodeAppearance;
  const canEditFill =
    renderType === "rect" ||
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "text";
  const canEditStroke =
    renderType === "rect" || renderType === "circle" || renderType === "polygon";
  const borderEnabled = node.visual.strokeWidth > 0;

  function patchVisual(patch: Partial<NodeInstance["visual"]>): void {
    if (!editable) return;
    controller.actions.patchNodesVisual([{ id: node.id, patch }]);
  }

  return (
    <section className="ek-editor-react__panel-stack">
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>

      {canEditFill ? (
        <label className="ek-editor-react__field">
          <FieldLabel>{msg.fill}</FieldLabel>
          <input
            className="ek-editor-react__input ek-editor-react__input--compact"
            type="color"
            disabled={!editable}
            value={node.visual.fill}
            onChange={(event) => patchVisual({ fill: event.currentTarget.value })}
          />
        </label>
      ) : null}

      {canEditStroke ? (
        <PanelCard>
          <RowField>
            <FieldLabel>{msg.border}</FieldLabel>
            <input
              type="checkbox"
              disabled={!editable}
              checked={borderEnabled}
              onChange={(event) =>
                patchVisual({ strokeWidth: event.currentTarget.checked ? DEFAULT_BORDER_WIDTH : 0 })
              }
            />
          </RowField>
          <label className="ek-editor-react__field">
            <FieldLabel>{msg.borderColor}</FieldLabel>
            <input
              className="ek-editor-react__input ek-editor-react__input--compact"
              type="color"
              disabled={!editable}
              value={node.visual.stroke}
              onChange={(event) =>
                patchVisual({
                  stroke: event.currentTarget.value,
                  strokeWidth: node.visual.strokeWidth <= 0 ? DEFAULT_BORDER_WIDTH : undefined,
                })
              }
            />
          </label>
        </PanelCard>
      ) : null}

      <RowField>
        <FieldLabel>{msg.visible}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={node.visual.visible}
          onChange={(event) => patchVisual({ visible: event.currentTarget.checked })}
        />
      </RowField>

      <label className="ek-editor-react__field">
        <FieldLabel>{msg.opacity}</FieldLabel>
        <input
          className="ek-editor-react__input"
          type="number"
          min={0}
          max={1}
          step={0.05}
          disabled={!editable}
          value={node.visual.opacity}
          onChange={(event) => patchVisual({ opacity: toNumber(event.currentTarget.value) })}
        />
      </label>
    </section>
  );
}
