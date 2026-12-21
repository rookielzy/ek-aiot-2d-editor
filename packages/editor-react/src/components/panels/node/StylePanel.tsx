import { PolicyFields } from "./PolicyFields";
import { updatePolicy, stylePolicy } from "@ek-aiot/2d-editor-core";
import { SourcePicker, DataFieldPicker } from "./DataFieldPicker";
import { useContext, useState, useSyncExternalStore, useLayoutEffect, useRef } from "react";
import {
  getNodeDeviceBinding,
  styleRows,
  styleForm,
  moveStyle,
  editStyle,
  type StyleFields,
  MOTION_PREVIEW_RATES,
  type MotionPreview,
} from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import { RotationEditorContext } from "../../RotationDrawer";
import { Button } from "../../ui/button";
import { PanelCard } from "../panelShared";
import type { NodeIdentityPanelProps } from "./NodeIdentityPanel";

export function StylePanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const editor = useContext(RotationEditorContext)!;
  const preview = useSyncExternalStore(
    editor.subscribe,
    editor.getStylePreview,
    editor.getStylePreview,
  );
  const { actions } = useEditorController();
  const bound = !!getNodeDeviceBinding(useEditorSnapshot().document, node.id);
  const msg = messages.sidebar,
    l = msg.rotationFeedback;
  const [rows, setRows] = useState(() => styleRows(node.motion?.styles));
  const drag = useRef(-1);
  const form = styleForm(
    rows,
    l,
    bound,
    preview?.scope === "rule" ? preview.styles[0] : undefined,
    node.type,
  );
  const stop = () => editor.previewStyles(null);
  useLayoutEffect(() => () => editor.previewStyles(null), [editor, node.id]);
  useLayoutEffect(() =>
    editor.picker.subscribe((start) => {
      if ("deviceStates" in start && !rows.length) update(form.restoreStates());
      if ("blank" in start) update(form.add(start.propertyId, start.blank));
    }),
  );
  function update(next: StyleFields[]) {
    if (editable) {
      stop();
      setRows(next);
    }
  }
  function play(index?: number) {
    if (editable && form.valid) editor.previewStyles(form.preview(node.id, index));
  }
  return (
    <PanelCard className="ek-property-stack">
      <fieldset
        disabled={!editable}
        className="min-w-0 space-y-2"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            stop();
          }
        }}
      >
        <legend>{form.stateTitle ?? l.styles}</legend>
        {form.stateTitle && (
          <Button
            name="restoreStates"
            size="sm"
            variant="outline"
            onClick={() => update(form.restoreStates())}
          >
            {l.restoreStates}
          </Button>
        )}
        {!!rows.length && (
          <p className="text-xs">
            {l.styleHelp} {!bound && rows.some((r) => !r.device) && l.unboundStyle}
          </p>
        )}
        {rows.map((row, i) => (
          <section
            key={row.id}
            className="min-w-0 space-y-2 rounded border p-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              update(moveStyle(rows, drag.current, i));
              drag.current = -1;
            }}
          >
            <div
              draggable={editable}
              className="cursor-grab break-all font-medium"
              onDragStart={(e) => {
                drag.current = i;
                e.dataTransfer.setData("text/plain", row.id);
              }}
              onDragEnd={() => {
                drag.current = -1;
              }}
            >
              ⠿ {i + 1} · {row.name} ({row.priority})
            </div>
            <div className="flex flex-wrap gap-1">
              <Button
                size="sm"
                variant="outline"
                name={"style-up-" + i}
                disabled={!i}
                onClick={() => update(moveStyle(rows, i, i - 1))}
              >
                {l.up}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={i === rows.length - 1}
                onClick={() => update(moveStyle(rows, i, i + 1))}
              >
                {l.down}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => update(rows.filter((r) => r !== row))}
              >
                {l.remove}
              </Button>
            </div>
            <details open>
              <summary className="cursor-pointer text-xs">
                {l.condition} · {row.propertyId}
              </summary>
              <PolicyFields
                prefix={"style-" + i}
                rows={stylePolicy(row, l).rows}
                labels={l}
                change={(entry, choice, text) =>
                  update(
                    rows.map((item, index) =>
                      index === i
                        ? { ...item, policies: updatePolicy(item.policies, entry, choice, text) }
                        : item,
                    ),
                  )
                }
              />
              <SourcePicker selected={!!row.device} title={l.independentCondition}>
                <DataFieldPicker
                  editable={editable}
                  messages={messages}
                  motionSlot="style"
                  binding={row.device ? { ...row.device, propertyId: row.propertyId } : undefined}
                  onChange={(binding) => update(form.source(i, binding))}
                />
              </SourcePicker>
              <div className="grid grid-cols-2 gap-2">
                {form.fields[i]!.map(({ key, choices, color }) => {
                  const name = "style-" + key + "-" + i;
                  const change = (value: string) => update(editStyle(rows, i, key, value));
                  return (
                    <div key={key} className="min-w-0 text-xs">
                      {color && key !== "second" && (
                        <input
                          type="checkbox"
                          aria-label={l.styleEnabled + " " + l[key]}
                          checked={!!row[key]}
                          onChange={(e) => change(e.target.checked ? "#16a34a" : "")}
                        />
                      )}
                      <label>
                        {l[key]}
                        {choices ? (
                          <select
                            className="ek-editor-react__input w-full"
                            name={name}
                            value={row[key]}
                            onChange={(e) => change(e.target.value)}
                          >
                            {choices.map((option) => (
                              <option key={option} value={option}>
                                {l[option]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          (!color || row[key]) && (
                            <input
                              className="ek-editor-react__input w-full"
                              name={name}
                              value={row[key]}
                              type={color ? "color" : "text"}
                              onChange={(e) => change(e.target.value)}
                            />
                          )
                        )}
                      </label>
                    </div>
                  );
                })}
              </div>
            </details>
            <p data-style-decisions="" className="break-words text-xs">
              {l.simulated} · {form.reasons[i]}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={!form.valid}
              name={"soloStyle-" + i}
              onClick={() => play(i)}
            >
              {l.solo}
            </Button>
          </section>
        ))}
        {!form.valid && <p role="alert">{l.invalidStyles}</p>}
        <div className="flex flex-wrap gap-1">
          <Button name="addStyle" size="sm" variant="outline" onClick={() => update(form.add())}>
            {l.addStyle}
          </Button>
          {!!rows.length && (
            <Button
              name="previewStyles"
              size="sm"
              variant="outline"
              disabled={!form.valid}
              onClick={() => play()}
            >
              {msg.previewRotation}
            </Button>
          )}
          {(!!rows.length || !!node.motion?.styles) && (
            <Button
              name="applyStyles"
              size="sm"
              disabled={!form.valid}
              onClick={() => {
                if (editable && form.valid) {
                  stop();
                  actions.setStyleRules(node.id, form.saved);
                }
              }}
            >
              {msg.applyRotation}
            </Button>
          )}
        </div>
        {preview && (
          <div className="flex flex-wrap gap-1">
            <label>
              {l.simulated} · {msg.previewRate}
              <select
                value={preview.rate}
                onChange={(e) =>
                  editor.controlTransform({ rate: Number(e.target.value) as MotionPreview["rate"] })
                }
              >
                {MOTION_PREVIEW_RATES.map((rate) => (
                  <option key={rate}>{rate}</option>
                ))}
              </select>
            </label>
            <Button size="sm" onClick={() => editor.controlTransform({ paused: !preview.paused })}>
              {preview.paused ? msg.resumeRotation : msg.pauseRotation}
            </Button>
            <Button size="sm" onClick={() => editor.controlTransform("reset")}>
              {msg.resetRotation}
            </Button>
            <Button size="sm" name="stopStyles" onClick={stop}>
              {l.stopRotation}
            </Button>
          </div>
        )}
      </fieldset>
    </PanelCard>
  );
}
