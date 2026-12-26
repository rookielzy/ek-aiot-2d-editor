import { allowsIllustration, type CanvasPurpose } from "@ek-aiot/2d-editor-core";
import { useSyncExternalStore, useContext, useLayoutEffect, useState } from "react";
import {
  MOTION_PREVIEW_SCOPES,
  MOTION_PREVIEW_RATES,
  type MotionPreview,
  transformEffects,
  updateTransform,
  transformChanged,
  transformFields,
  transformForm,
} from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import { getCanvasPurposeOption } from "../../../utils/canvasPurpose";
import { MotionNavigation, RotationEditorContext } from "../../RotationDrawer";
import { Button } from "../../ui/button";
import { FieldLabel, PanelCard } from "../panelShared";
import type { NodeIdentityPanelProps } from "./NodeIdentityPanel";

export function BodyTransformPanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const { actions } = useEditorController();
  const { document } = useEditorSnapshot();
  const msg = messages.sidebar;
  const editor = useContext(RotationEditorContext)!;
  const nav = useContext(MotionNavigation);
  const purpose: CanvasPurpose = document.canvas.motion?.purpose ?? "monitoring";
  const illustrationBlocked = !allowsIllustration(purpose);
  const illustrationNoticeText = msg.illustrationBlockedNotice.replace(
    "{purpose}",
    getCanvasPurposeOption(purpose, messages.canvasSettings).label,
  );
  const preview = useSyncExternalStore(
    editor.subscribe,
    editor.getTransformPreview,
    editor.getTransformPreview,
  );
  const effects = transformEffects(node.motion?.transform);
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState(() => transformFields(node.motion?.transform));
  const [enabled, setEnabled] = useState(node.motion?.transform?.enabled ?? true);
  const { controls, rule, composition } = transformForm(values, msg.rotationFeedback, enabled);
  const stop = () => editor.previewTransform(node.id, null);
  useLayoutEffect(() => () => editor.previewTransform(node.id, null), [editor, node.id]);
  const [pending, setPending] = useState<typeof values>();
  function startEffect(next: typeof values) {
    stop();
    setIndex(effects.length);
    setValues(next);
    setEnabled(true);
    setPending(undefined);
  }
  useLayoutEffect(() =>
    editor.picker.subscribe((start) => {
      if (!("transform" in start) || !editable) return;
      if (transformChanged(effects[index], values, enabled)) setPending(start.transform);
      else startEffect(start.transform);
    }),
  );
  function change(key: keyof typeof values, value: string) {
    stop();
    setValues({ ...values, [key]: value });
  }
  function save(remove = false) {
    if (!editable || (!remove && !rule)) return;
    stop();
    actions.setBodyTransform(
      node.id,
      updateTransform(node.motion?.transform, index, remove ? null : rule),
    );
  }
  return (
    <PanelCard className="ek-property-stack">
      <div
        className="ek-property-stack"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            stop();
          }
        }}
      >
        {pending && (
          <div role="alert" className="flex flex-wrap gap-1">
            <span className="w-full">{msg.rotationFeedback.leaveTransform}</span>
            <Button size="sm" name="saveTransform" disabled={!rule} onClick={() => save()}>
              {msg.saveRotation}
            </Button>
            <Button size="sm" name="discardTransform" onClick={() => startEffect(pending)}>
              {msg.discardRotation}
            </Button>
            <Button size="sm" name="continueTransform" onClick={() => setPending(undefined)}>
              {msg.continueRotation}
            </Button>
          </div>
        )}
        {!!effects.length && (
          <label className="ek-editor-react__field">
            <FieldLabel>{msg.rotationFeedback.effectList}</FieldLabel>
            <select
              className="ek-editor-react__input"
              name="transformIndex"
              value={index}
              disabled={!editable}
              onChange={(e) => {
                stop();
                const i = Number(e.currentTarget.value);
                setIndex(i);
                setValues(transformFields(effects[i]));
                setEnabled(effects[i]?.enabled ?? true);
              }}
            >
              {effects.map((effect, i) => (
                <option key={i} value={i}>
                  {i + 1} · {msg.rotationFeedback[effect.kind]} ·{" "}
                  {msg.rotationFeedback[effect.target]}
                </option>
              ))}
              <option value={effects.length}>+ {msg.rotationFeedback.newEffect}</option>
            </select>
          </label>
        )}
        {controls.map((field) => (
          <label key={field.key} className="ek-editor-react__field">
            <FieldLabel>{field.label}</FieldLabel>
            {field.choices ? (
              <select
                className="ek-editor-react__input"
                name={field.name}
                disabled={!editable}
                value={field.key === "composition" ? composition : values[field.key]}
                onChange={(e) => change(field.key, e.currentTarget.value)}
              >
                {field.choices.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                step="any"
                className="ek-editor-react__input"
                name={field.name}
                disabled={!editable}
                value={values[field.key]}
                onChange={(e) => change(field.key, e.currentTarget.value)}
              />
            )}
          </label>
        ))}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={enabled}
            disabled={!editable}
            onChange={() => {
              stop();
              setEnabled(!enabled);
            }}
          />
          {msg.rotationFeedback.enableTransform}
        </label>
        {!rule && <p role="alert">{msg.rotationFeedback.invalidTransform}</p>}
        {preview && editable && (
          <div className="ek-property-stack">
            <span>
              {msg.autonomous} · {msg.rotationFeedback[values.kind]}
            </span>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.previewScope}</FieldLabel>
              <select
                name="transformScope"
                className="ek-editor-react__input"
                value={preview.scope}
                onChange={(e) =>
                  editor.controlTransform({
                    scope: e.currentTarget.value as MotionPreview["scope"],
                  })
                }
              >
                {MOTION_PREVIEW_SCOPES.map((scope) => (
                  <option key={scope} value={scope}>
                    {msg[scope]}
                  </option>
                ))}
              </select>
            </label>
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.previewRate}</FieldLabel>
              <select
                name="transformRate"
                className="ek-editor-react__input"
                value={preview.rate}
                onChange={(e) =>
                  editor.controlTransform({
                    rate: Number(e.currentTarget.value) as MotionPreview["rate"],
                  })
                }
              >
                {MOTION_PREVIEW_RATES.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}×
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                name={preview.paused ? "resumeTransform" : "pauseTransform"}
                onClick={() => editor.controlTransform({ paused: !preview.paused })}
              >
                {preview.paused ? msg.resumeRotation : msg.pauseRotation}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                name="resetTransform"
                onClick={() => editor.controlTransform("reset")}
              >
                {msg.resetRotation}
              </Button>
            </div>
          </div>
        )}
        {illustrationBlocked ? (
          <div
            className="ek-motion-notice-bar"
            role="status"
            data-testid="illustration-blocked-notice"
            data-notice-scope="transform"
          >
            <span>{illustrationNoticeText}</span>
            <button
              type="button"
              className="ek-motion-notice-action"
              data-testid="goto-canvas-purpose"
              onClick={() => nav?.openCanvasSettings?.()}
            >
              {msg.goToCanvasSettings}
            </button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            name="previewTransform"
            disabled={
              !editable || !rule?.enabled || !allowsIllustration(document.canvas.motion?.purpose)
            }
            onClick={() =>
              editor.previewTransform(
                node.id,
                updateTransform(node.motion?.transform, index, rule),
                index,
              )
            }
          >
            {msg.previewRotation}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            name="stopTransform"
            disabled={!editable}
            onClick={stop}
          >
            {msg.rotationFeedback.stopRotation}
          </Button>
          <Button
            type="button"
            size="sm"
            name="applyTransform"
            disabled={!editable || !rule}
            onClick={() => save()}
          >
            {msg.applyRotation}
          </Button>
          {effects[index] && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              name="deleteTransform"
              disabled={!editable}
              onClick={() => save(true)}
            >
              {msg.rotationFeedback.deleteTransform}
            </Button>
          )}
        </div>
      </div>
    </PanelCard>
  );
}
