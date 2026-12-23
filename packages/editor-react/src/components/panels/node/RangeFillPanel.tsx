import { PolicyFields } from "./PolicyFields";
import { updatePolicy, numericPolicy } from "@ek-aiot/2d-editor-core";
import { SourcePicker, DataFieldPicker } from "./DataFieldPicker";
import { useState, useContext, useEffect } from "react";
import {
  liquidEditor,
  fillDraft,
  meterPointInputs,
  fillKinds,
  fillInputs,
  decodeFill,
  getNodeDeviceBinding,
} from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import { MotionNavigation, RotationEditorContext } from "../../RotationDrawer";
import { Button } from "../../ui/button";
import type { NodeIdentityPanelProps } from "./NodeIdentityPanel";
export function RangeFillPanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const { actions } = useEditorController();
  const { document } = useEditorSnapshot();
  const editor = useContext(RotationEditorContext)!;
  const labels = messages.sidebar.rotationFeedback;
  const [draft, setDraft] = useState(() => fillDraft(node.type, node.motion?.rangeFill));
  const masks = liquidEditor(draft.parts, !!useContext(MotionNavigation)?.english);
  const rule = decodeFill(node.type, draft);
  const missing =
    !!draft.pointId && !node.businessData.dataBindings.some((b) => b.id === draft.pointId);
  const ready =
    !missing &&
    (!!draft.device || !!getNodeDeviceBinding(document, node.id)) &&
    !!draft.propertyId.trim();
  useEffect(() => () => editor.previewFill(node.id, null), [editor, node.id, draft, missing]);
  function save(remove = false) {
    if (!editable || (!remove && (!rule || !ready))) return;
    editor.previewFill(node.id, null);
    actions.setRangeFill(node.id, remove ? null : rule);
  }
  return (
    <fieldset
      disabled={!editable}
      className="ek-editor-react__panel-card ek-property-stack min-w-0"
    >
      <label className="ek-editor-react__field">
        {node.type === "air_receiver_tank"
          ? labels.pressure
          : draft.kind === "meter"
            ? labels.meter
            : labels.rangeFill}
        <select
          className="ek-editor-react__select"
          name="fillKind"
          value={draft.kind}
          onChange={(e) => {
            const kind = fillKinds(node.type).find((k) => k === e.target.value);
            if (kind) setDraft({ ...draft, kind });
          }}
        >
          {fillKinds(node.type).map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
      </label>
      {(draft.kind === "volume" || draft.kind === "level") && (
        <label className="flex justify-between">
          {labels.flowReverse}
          <input
            type="checkbox"
            checked={draft.reverse}
            onChange={(e) => setDraft({ ...draft, reverse: e.target.checked })}
          />
        </label>
      )}
      {(draft.kind === "level" || draft.kind === "volume") && (
        <details className="min-w-0">
          <summary className="cursor-pointer">{masks.title}</summary>
          {masks.rows.map((row) => (
            <div key={row.id} className="grid min-w-0 gap-1 py-1">
              <label className="ek-editor-react__field">
                {masks.names[row.id]}
                <select
                  className="ek-editor-react__select"
                  name={"clip-" + row.id}
                  value={row.kind}
                  onChange={(e) => setDraft({ ...draft, parts: row.select(e.target.value) })}
                >
                  {Object.entries(masks.kinds).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {row.hint && (
                <label className="ek-editor-react__field">
                  {row.hint}
                  {row.kind === "part" ? (
                    <select
                      className="ek-editor-react__select"
                      name={"clipData-" + row.id}
                      value={row.data}
                      onChange={(e) => setDraft({ ...draft, parts: row.change(e.target.value) })}
                    >
                      {Object.entries(masks.names).map(([key, name]) => (
                        <option key={key} value={key} disabled={key === row.id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="ek-editor-react__input"
                      name={"clipData-" + row.id}
                      value={row.data}
                      onChange={(e) => setDraft({ ...draft, parts: row.change(e.target.value) })}
                    />
                  )}
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  name={"hide-" + row.id}
                  checked={!!row.hidden}
                  onChange={() => setDraft({ ...draft, parts: row.toggle() })}
                />{" "}
                {masks.hide} · {masks.names[row.id]}
              </label>
            </div>
          ))}
          {masks.error && <p role="alert">{masks.error}</p>}
        </details>
      )}
      <PolicyFields
        prefix="fill"
        rows={numericPolicy(draft.policies, labels).rows}
        labels={labels}
        change={(entry, choice, text) =>
          setDraft({ ...draft, policies: updatePolicy(draft.policies, entry, choice, text) })
        }
      />
      <SourcePicker selected={!!draft.device} title={labels.independentParameter}>
        <DataFieldPicker
          editable={editable}
          messages={messages}
          motionSlot="parameter"
          binding={draft.device ? { ...draft.device, propertyId: draft.propertyId } : undefined}
          onChange={(binding) =>
            setDraft({
              ...draft,
              device: binding
                ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
                : undefined,
              propertyId: binding?.propertyId ?? "",
            })
          }
        />
      </SourcePicker>
      <div className="grid grid-cols-2 gap-2">
        {fillInputs(draft.kind)
          .filter((f) => !draft.device || f.key !== "propertyId")
          .map((f) => (
            <label className="ek-editor-react__field min-w-0" key={f.key}>
              {labels[f.label]}
              <input
                className="ek-editor-react__input"
                name={"fill-" + f.key}
                type={f.type}
                step={f.type === "number" ? "any" : undefined}
                value={draft[f.key]}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              />
            </label>
          ))}
      </div>
      {draft.kind === "meter" && (
        <>
          <label className="ek-editor-react__field">
            {labels.meterPoint}
            <select
              name="meterPoint"
              className="ek-editor-react__select"
              value={draft.pointId}
              onChange={(e) => setDraft({ ...draft, pointId: e.target.value })}
            >
              <option value="">{labels.meterNone}</option>
              {missing && <option value={draft.pointId}>{draft.pointId}</option>}
              {node.businessData.dataBindings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.propertyName} ({b.propertyId})
                </option>
              ))}
            </select>
          </label>
          {missing && (
            <p role="alert">
              {labels.meterMissing} · {draft.pointId}
            </p>
          )}
          <p>{labels.meterHint}</p>
          {draft.pointId && !missing && (
            <>
              {meterPointInputs.map((f) => (
                <label className="ek-editor-react__field" key={f.key}>
                  {labels[f.label]}
                  <input
                    className="ek-editor-react__input"
                    name={f.key}
                    type={f.type}
                    value={draft[f.key]}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                  />
                </label>
              ))}
              <label className="flex justify-between">
                {labels.meterBold}
                <input
                  type="checkbox"
                  name="meterBold"
                  checked={draft.bold}
                  onChange={(e) => setDraft({ ...draft, bold: e.target.checked })}
                />
              </label>
              <label className="ek-editor-react__field">
                {labels.meterRoll}
                <input
                  className="ek-editor-react__input"
                  name="meterRoll"
                  type="number"
                  min="0"
                  max="10000"
                  value={draft.rollMs}
                  onChange={(e) => setDraft({ ...draft, rollMs: e.target.value })}
                />
              </label>
            </>
          )}
        </>
      )}
      {!missing && (!rule || !ready) && <p>{!rule ? labels.invalidNumber : labels.fillPending}</p>}
      <div className="ek-property-stack">
        <Button
          type="button"
          variant="outline"
          name="fillPreview"
          disabled={!rule || missing}
          onClick={() =>
            editable &&
            rule &&
            editor.previewFill(node.id, rule, draft.sample ? Number(draft.sample) : null)
          }
        >
          {labels.fillPreview}
        </Button>
        <Button variant="outline" type="button" onClick={() => editor.previewFill(node.id, null)}>
          {labels.fillStop}
        </Button>
        <Button type="button" name="fillApply" disabled={!rule || !ready} onClick={() => save()}>
          {labels.fillApply}
        </Button>
        {node.motion?.rangeFill && (
          <Button type="button" variant="destructive" name="fillRemove" onClick={() => save(true)}>
            {labels.remove}
          </Button>
        )}
      </div>
    </fieldset>
  );
}
