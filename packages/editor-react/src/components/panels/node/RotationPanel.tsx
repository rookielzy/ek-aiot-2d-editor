import { useState } from "react";
import { ROTATION_LIMITS, DEFAULT_ROTATION, type RotationRule } from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import { Button } from "../../ui/button";
import { FieldLabel, HelperText, PanelCard } from "../panelShared";
import type { NodeIdentityPanelProps } from "./NodeIdentityPanel";

export function RotationPanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const { actions } = useEditorController();
  const purpose = useEditorSnapshot().document.canvas.motion?.purpose ?? "monitoring";
  const msg = messages.sidebar;
  const saved = node.motion?.rotation;
  const [editing, setEditing] = useState(false);
  const initial = saved ?? DEFAULT_ROTATION;
  function save(rule: RotationRule | null) {
    if (!editable) return;
    const result = actions.setRotationRule(node.id, rule);
    if (result.status !== "failed") setEditing(false);
  }
  return (
    <>
      <label className="ek-editor-react__field">
        <FieldLabel>{msg.canvasPurpose}</FieldLabel>
        <select
          name="purpose"
          className="ek-editor-react__input"
          disabled={!editable}
          value={purpose}
          onChange={(e) =>
            editable &&
            actions.setCanvasPurpose(e.currentTarget.value === "process" ? "process" : "monitoring")
          }
        >
          <option value="monitoring">{msg.monitoring}</option>
          <option value="process">{msg.processDisplay}</option>
        </select>
      </label>
      <HelperText>{msg.rotationHint}</HelperText>
      {editing ? (
        <form
          className="ek-editor-react__panel-card ek-property-stack"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              e.preventDefault();
              setEditing(false);
            }
          }}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            save({
              enabled: initial.enabled,
              direction: data.get("direction") === "clockwise" ? "clockwise" : "counterclockwise",
              rpm: Number(data.get("rpm")),
              pivotX: Number(data.get("pivotX")),
              pivotY: Number(data.get("pivotY")),
            });
          }}
        >
          <strong>{msg.rotationIllustration}</strong>
          <label className="ek-editor-react__field">
            <FieldLabel>{msg.rotationDirection}</FieldLabel>
            <select
              name="direction"
              className="ek-editor-react__input"
              disabled={!editable}
              defaultValue={initial.direction}
            >
              <option value="clockwise">{msg.clockwise}</option>
              <option value="counterclockwise">{msg.counterclockwise}</option>
            </select>
          </label>
          {(["rpm", "pivotX", "pivotY"] as const).map((key) => (
            <label key={key} className="ek-editor-react__field">
              <FieldLabel>{msg[key]}</FieldLabel>
              <input
                className="ek-editor-react__input"
                name={key}
                disabled={!editable}
                type="number"
                required
                min="0"
                max={ROTATION_LIMITS[key]}
                step="any"
                defaultValue={initial[key]}
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button name="applyRotation" size="sm" type="submit" disabled={!editable}>
              {msg.applyRotation}
            </Button>
            <Button size="sm" type="button" variant="outline" onClick={() => setEditing(false)}>
              {msg.cancelRotation}
            </Button>
          </div>
        </form>
      ) : saved ? (
        <PanelCard className="ek-property-stack">
          <strong>{msg.rotationIllustration}</strong>
          <span>
            {msg[saved.direction]} · {saved.rpm} rpm · ({saved.pivotX}%, {saved.pivotY}%)
          </span>
          <label className="flex items-center gap-2">
            <input
              name="rotationEnabled"
              type="checkbox"
              checked={saved.enabled}
              disabled={!editable}
              onChange={() => save({ ...saved, enabled: !saved.enabled })}
            />
            {msg.rotationEnabled}
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!editable}
              name="editRotation"
              onClick={() => setEditing(true)}
            >
              {msg.editRotation}
            </Button>
            <Button
              name="deleteRotation"
              type="button"
              size="sm"
              variant="ghost"
              disabled={!editable}
              onClick={() => save(null)}
            >
              {msg.deleteRotation}
            </Button>
          </div>
        </PanelCard>
      ) : (
        <Button
          name="addRotation"
          type="button"
          size="sm"
          disabled={!editable}
          onClick={() => setEditing(true)}
        >
          {msg.addRotation}
        </Button>
      )}
    </>
  );
}
