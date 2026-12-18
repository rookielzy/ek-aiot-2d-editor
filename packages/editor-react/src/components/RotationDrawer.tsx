import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { ROTATION_LIMITS, type MotionPreview, type RotationEditor } from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { Button } from "./ui/button";
import { FieldLabel, HelperText } from "./panels/panelShared";

export const RotationEditorContext = createContext<RotationEditor | null>(null);

export function RotationDrawer({
  editable,
  panelOpen,
  messages,
}: {
  editable: boolean;
  panelOpen: boolean;
  messages: ReactEditorMessages;
}) {
  const editor = useContext(RotationEditorContext)!;
  const draft = useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const { actions } = useEditorController();
  const { document: doc, singleSelectedNode } = useEditorSnapshot();
  const target = doc.nodes.find((n) => n.id === draft?.nodeId);
  const msg = messages.sidebar;
  const form = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const leaving = draft?.leaving;
  useLayoutEffect(() => {
    if (leaving === undefined) {
      trigger.current?.focus();
      trigger.current = null;
      return;
    }
    if (!trigger.current && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement;
    form.current
      ?.querySelector<HTMLElement>(leaving ? "[name=continueRotation]" : "[name=direction]")
      ?.focus();
  }, [leaving]);
  useLayoutEffect(() => {
    if (!editable) editor.close();
    else if (!panelOpen || singleSelectedNode?.id !== editor.getSnapshot()?.nodeId)
      editor.requestClose();
  }, [editor, editable, panelOpen, singleSelectedNode?.id]);
  useLayoutEffect(() => () => editor.close(), [editor]);
  if (!editable || !draft) return null;
  const { values, preview, nodeId } = draft;
  const rule = editor.rule();
  function resume() {
    actions.setSelectedNodeIds([nodeId]);
    editor.resumeEditing();
  }
  return (
    <form
      ref={form}
      className="ek-rotation-drawer"
      role="dialog"
      aria-label={msg.rotationIllustration}
      onSubmit={(event) => {
        event.preventDefault();
        if (!target || !rule) return;
        const result = actions.setRotationRule(nodeId, rule);
        if (result.status !== "failed") editor.close();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        if (leaving) resume();
        else editor.requestClose();
      }}
    >
      <header className="ek-shell-panel-heading">
        {msg.rotationIllustration} · {target?.name}
      </header>
      {leaving ? (
        <div className="p-3">
          <p>{msg.leaveRotation}</p>
          <div className="flex flex-wrap gap-2">
            <Button name="saveRotation" size="sm" type="submit" disabled={!rule}>
              {msg.saveRotation}
            </Button>
            <Button
              name="discardRotation"
              size="sm"
              type="button"
              variant="outline"
              onClick={editor.close}
            >
              {msg.discardRotation}
            </Button>
            <Button
              name="continueRotation"
              size="sm"
              type="button"
              variant="outline"
              onClick={resume}
            >
              {msg.continueRotation}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="ek-shell-panel-body p-3 gap-3">
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.rotationDirection}</FieldLabel>
              <select
                className="ek-editor-react__input"
                name="direction"
                value={values.direction}
                onChange={(e) =>
                  editor.change({
                    direction:
                      e.currentTarget.value === "clockwise" ? "clockwise" : "counterclockwise",
                  })
                }
              >
                <option value="clockwise">{msg.clockwise}</option>
                <option value="counterclockwise">{msg.counterclockwise}</option>
              </select>
            </label>
            {(["rpm", "pivotX", "pivotY"] as const).map((key) => (
              <label key={key} className="ek-editor-react__field">
                <FieldLabel>{msg[key]}</FieldLabel>
                <input
                  name={key}
                  type="number"
                  className="ek-editor-react__input"
                  required
                  min="0"
                  max={ROTATION_LIMITS[key]}
                  step="any"
                  value={values[key]}
                  onChange={(e) => editor.change({ [key]: e.currentTarget.value })}
                />
              </label>
            ))}
            {doc.canvas.motion?.purpose !== "process" && (
              <HelperText>{msg.rotationHint}</HelperText>
            )}
          </div>
          {preview && (
            <div className="ek-rotation-actions">
              <HelperText>{msg.previewSource}</HelperText>
              <select
                name="previewScope"
                aria-label={msg.previewScope}
                value={preview.scope}
                className="ek-editor-react__input"
                onChange={(e) =>
                  editor.play({ scope: e.currentTarget.value as MotionPreview["scope"] })
                }
              >
                {(["rule", "object", "canvas"] as const).map((scope) => (
                  <option key={scope} value={scope}>
                    {msg[scope]}
                  </option>
                ))}
              </select>
              <select
                aria-label={msg.previewRate}
                value={preview.rate}
                className="ek-editor-react__input"
                onChange={(e) =>
                  editor.play({ rate: Number(e.currentTarget.value) as MotionPreview["rate"] })
                }
              >
                {[0.5, 1, 2].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}×
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                type="button"
                name={preview.paused ? "resumeRotation" : "pauseRotation"}
                onClick={() => editor.play({ paused: !preview.paused })}
              >
                {preview.paused ? msg.resumeRotation : msg.pauseRotation}
              </Button>
              <Button
                size="sm"
                type="button"
                variant="outline"
                name="resetRotation"
                onClick={editor.reset}
              >
                {msg.resetRotation}
              </Button>
              <Button
                size="sm"
                type="button"
                variant="outline"
                name="exitRotation"
                onClick={editor.exit}
              >
                {msg.exitRotation}
              </Button>
            </div>
          )}
          <footer className="ek-rotation-actions">
            {!preview && (
              <Button
                size="sm"
                type="button"
                name="previewRotation"
                variant="outline"
                disabled={!rule?.enabled || doc.canvas.motion?.purpose !== "process"}
                onClick={() => editor.play()}
              >
                {msg.previewRotation}
              </Button>
            )}
            <Button
              size="sm"
              type="button"
              name="cancelRotation"
              variant="outline"
              onClick={editor.requestClose}
            >
              {msg.cancelRotation}
            </Button>
            <Button size="sm" type="submit" name="applyRotation" disabled={!rule}>
              {msg.applyRotation}
            </Button>
          </footer>
        </>
      )}
    </form>
  );
}
