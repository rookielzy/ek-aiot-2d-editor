import { useState, useContext, useEffect } from "react";
import {
  mechanicalDraft,
  mechanicalReady,
  mechanicalKinds,
  mechanicalFields,
  decodeMechanical,
  getNodeDeviceBinding,
} from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import { RotationEditorContext } from "../../RotationDrawer";
import { Button } from "../../ui/button";
import type { NodeIdentityPanelProps } from "./NodeIdentityPanel";
export function MechanicalPanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const { actions } = useEditorController();
  const { document } = useEditorSnapshot();
  const editor = useContext(RotationEditorContext)!;
  const labels = messages.sidebar.rotationFeedback;
  const [draft, setDraft] = useState(() => mechanicalDraft(node.type, node.motion?.mechanical));
  const rule = decodeMechanical(node.type, draft);
  useEffect(
    () =>
      editor.picker.subscribe((start) => {
        if (editable && "mechanical" in start)
          setDraft((d) => ({
            ...d,
            kind: start.mechanical,
            propertyId: start.field ?? d.propertyId,
          }));
      }),
    [editor, editable],
  );
  const ready =
    (!!draft.device || !!getNodeDeviceBinding(document, node.id)) && mechanicalReady(draft);
  useEffect(() => () => editor.previewMechanical(node.id, null), [editor, node.id, draft]);
  function save(remove = false) {
    if (!editable || (!remove && (!rule || !ready))) return;
    editor.previewMechanical(node.id, null);
    actions.setMechanical(node.id, remove ? null : rule);
  }
  return (
    <fieldset
      disabled={!editable}
      className="ek-editor-react__panel-card ek-property-stack min-w-0"
    >
      <label className="ek-editor-react__field">
        {labels.mechanical}
        <select
          className="ek-editor-react__select"
          name="mechanicalKind"
          value={draft.kind}
          onChange={(e) => {
            const kind = mechanicalKinds(node.type).find((k) => k === e.target.value);
            if (kind) setDraft({ ...draft, kind });
          }}
        >
          {mechanicalKinds(node.type).map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        {mechanicalFields(draft).map((k) => (
          <label key={k} className="ek-editor-react__field min-w-0">
            {labels[k === "propertyId" ? "runProperty" : k]}
            <input
              className="ek-editor-react__input"
              name={"mechanical-" + k}
              type={k.endsWith("Id") ? "text" : "number"}
              value={draft[k]}
              onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {(draft.kind === "swing" || draft.kind === "belt") && (
        <label className="flex justify-between">
          {labels.flowReverse}
          <input
            type="checkbox"
            checked={draft.reverse}
            onChange={(e) => setDraft({ ...draft, reverse: e.target.checked })}
          />
        </label>
      )}
      {draft.kind === "belt" && (
        <>
          <label className="flex justify-between">
            {labels.verticalAxis}
            <input
              type="checkbox"
              checked={draft.axis === "y"}
              onChange={(e) => setDraft({ ...draft, axis: e.target.checked ? "y" : "x" })}
            />
          </label>
          <label className="flex justify-between">
            {labels.dotTexture}
            <input
              type="checkbox"
              checked={draft.texture === "dots"}
              onChange={(e) => setDraft({ ...draft, texture: e.target.checked ? "dots" : "bars" })}
            />
          </label>
        </>
      )}
      {(!rule || !ready) && <p>{!rule ? labels.invalidNumber : labels.mechanicalPending}</p>}
      <div className="ek-property-stack">
        <Button
          type="button"
          variant="outline"
          name="mechanicalPreview"
          disabled={!rule}
          onClick={() => editable && rule && editor.previewMechanical(node.id, rule)}
        >
          {labels.fillPreview}
        </Button>
        <Button
          variant="outline"
          type="button"
          onClick={() => editor.previewMechanical(node.id, null)}
        >
          {labels.fillStop}
        </Button>
        <Button
          type="button"
          name="mechanicalApply"
          disabled={!rule || !ready}
          onClick={() => save()}
        >
          {labels.mechanicalApply}
        </Button>
        {node.motion?.mechanical && (
          <Button
            type="button"
            variant="destructive"
            name="mechanicalRemove"
            onClick={() => save(true)}
          >
            {labels.remove}
          </Button>
        )}
      </div>
    </fieldset>
  );
}
