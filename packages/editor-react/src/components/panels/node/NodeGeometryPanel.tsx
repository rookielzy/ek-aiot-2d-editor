import type { DeepReadonly, MaterialRenderType, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import { useGeometryDraft, type GeometryField } from "../../../hooks/useGeometryDraft";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, HelperText, PanelSectionTitle } from "../panelShared";

export type NodeGeometryPanelProps = {
  node: DeepReadonly<NodeInstance>;
  renderType: MaterialRenderType | null;
  editable: boolean;
  messages: ReactEditorMessages;
};

const GEOMETRY_FIELDS: Array<{ field: GeometryField; label: string; min?: number }> = [
  { field: "x", label: "X" },
  { field: "y", label: "Y" },
  { field: "width", label: "W", min: 8 },
  { field: "height", label: "H", min: 8 },
];

export function NodeGeometryPanel({
  node,
  renderType,
  editable,
  messages,
}: NodeGeometryPanelProps) {
  const controller = useEditorController();
  const msg = messages.nodeGeometry;

  const geometryDraft = useGeometryDraft({
    node,
    renderType,
    editable,
    moveNode: (nodeId, patch) => controller.actions.moveNodes([{ id: nodeId, patch }]),
    transformNode: (nodeId, patch) => controller.actions.transformNodes([{ id: nodeId, patch }]),
  });

  return (
    <section className="ek-editor-react__panel-stack">
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>
      {geometryDraft.keepRatio ? <HelperText>{msg.keepRatioLocked}</HelperText> : null}

      <div className="ek-editor-react__field-grid ek-editor-react__field-grid--2">
        {GEOMETRY_FIELDS.map((item) => (
          <label key={item.field} className="ek-editor-react__field">
            <FieldLabel>{item.label}</FieldLabel>
            <input
              className="ek-editor-react__input"
              type="number"
              min={item.min}
              disabled={!editable}
              value={geometryDraft.draft[item.field]}
              onFocus={() => geometryDraft.onFocus(item.field)}
              onChange={(event) => geometryDraft.onInput(item.field, event.currentTarget.value)}
              onBlur={() => geometryDraft.onBlur(item.field)}
              onKeyDown={(event) => geometryDraft.onKeyDown(item.field, event)}
            />
          </label>
        ))}
      </div>

      <label className="ek-editor-react__field">
        <FieldLabel>{msg.angle}</FieldLabel>
        <input
          className="ek-editor-react__input"
          type="number"
          disabled={!editable}
          value={geometryDraft.draft.rotation}
          onFocus={() => geometryDraft.onFocus("rotation")}
          onChange={(event) => geometryDraft.onInput("rotation", event.currentTarget.value)}
          onBlur={() => geometryDraft.onBlur("rotation")}
          onKeyDown={(event) => geometryDraft.onKeyDown("rotation", event)}
        />
      </label>

      <PanelSectionTitle>{msg.layer}</PanelSectionTitle>
      <div className="ek-editor-react__button-grid ek-editor-react__button-grid--2">
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!editable}
          onClick={() => editable && controller.actions.sendSelectedToBack()}
        >
          {msg.sendToBack}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!editable}
          onClick={() => editable && controller.actions.sendSelectedBackward()}
        >
          {msg.sendBackward}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!editable}
          onClick={() => editable && controller.actions.bringSelectedForward()}
        >
          {msg.bringForward}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!editable}
          onClick={() => editable && controller.actions.bringSelectedToFront()}
        >
          {msg.bringToFront}
        </button>
      </div>
      <HelperText>{msg.helperLayerOrder}</HelperText>
      <HelperText>{msg.helperLayerStep}</HelperText>
    </section>
  );
}
