import {
  allowsIllustration,
  resolvePartMaterial as partMaterial,
  type CanvasPurpose,
} from "@ek-aiot/2d-editor-core";
import { StylePanel } from "./StylePanel";
import {
  copyRotation,
  rotorLabels,
  restoredPumpRule,
  supportsStyleRules,
} from "@ek-aiot/2d-editor-core";
import { BodyTransformPanel } from "./BodyTransformPanel";
import { useContext, useLayoutEffect } from "react";
import {
  feedbackPending,
  rotationProperty,
  getNodeDeviceBinding,
  ROTATION_LIMITS,
  rotationWithSpeed,
  type RotationRule,
} from "@ek-aiot/2d-editor-core";
import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import { getCanvasPurposeOption, isIllustrativeRotation } from "../../../utils/canvasPurpose";
import { MotionNavigation, RotationEditorContext } from "../../RotationDrawer";
import { Button } from "../../ui/button";
import { FieldLabel, HelperText, PanelCard } from "../panelShared";
import type { NodeIdentityPanelProps } from "./NodeIdentityPanel";

export function RotationPanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const { actions } = useEditorController();
  const { document, materials } = useEditorSnapshot();
  const part = partMaterial(
    node,
    materials.find((m) => m.type === node.type),
  )?.impeller;
  const purpose: CanvasPurpose = document.canvas.motion?.purpose ?? "monitoring";
  const msg = messages.sidebar;
  const saved = node.motion?.rotation;
  const bound = !!getNodeDeviceBinding(document, node.id);
  const defaults = restoredPumpRule(part, saved, bound);
  const pending =
    (saved?.target?.kind === "valve" && !rotationProperty(saved)) ||
    feedbackPending(saved?.feedback, bound) ||
    (!!rotationProperty(saved) &&
      !bound &&
      !(saved?.parameter?.source !== "constant" && saved?.parameter?.device));
  const editor = useContext(RotationEditorContext)!;
  const nav = useContext(MotionNavigation);
  const showIllustrationNotice =
    !allowsIllustration(purpose) && (saved ? isIllustrativeRotation(saved) : node.type === "rect");
  const illustrationNoticeText = msg.illustrationBlockedNotice.replace(
    "{purpose}",
    getCanvasPurposeOption(purpose, messages.canvasSettings).label,
  );
  const speed = useControlDraftSession({
    targetKey: `node:${node.id}`,
    fieldKey: "motion.rotation.rpm",
    enabled: editable && !!saved && !saved.parameter,
    canonicalValue: String(saved?.rpm ?? 0),
    commit(raw) {
      const rule = rotationWithSpeed(saved, raw);
      if (!editable || !rule) return { status: "no-op" as const };
      return actions.setRotationRule(node.id, rule);
    },
  });
  useLayoutEffect(() => {
    editor.previewSpeed(
      node.id,
      editable && speed.active ? rotationWithSpeed(saved, speed.value) : null,
    );
  }, [editor, node.id, editable, saved, speed.active, speed.value]);
  useLayoutEffect(() => () => editor.previewSpeed(node.id, null), [editor, node.id]);
  function save(rule: RotationRule | null) {
    if (!editable) return;
    actions.setRotationRule(node.id, rule);
  }
  return (
    <>
      {(node.type === "rect" || saved) && (
        <>
          {showIllustrationNotice ? (
            <div
              className="ek-motion-notice-bar"
              role="status"
              data-testid="illustration-blocked-notice"
              data-notice-scope="rotation"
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
          {saved ? (
            <PanelCard className="ek-property-stack">
              <strong>
                {saved.target
                  ? msg.rotationFeedback[
                      saved.target.kind === "marker"
                        ? "marker"
                        : rotorLabels(node.type, saved.target, part).preset
                    ]
                  : saved.conditions
                    ? msg.rotationFeedback.conditionGroups
                    : saved.parameter
                      ? msg.rotationFeedback.rotation
                      : msg.rotationIllustration}
              </strong>
              {pending ? (
                <HelperText>
                  {saved.target?.kind === "valve"
                    ? msg.rotationFeedback.pendingValve
                    : msg.pendingFeedback}
                </HelperText>
              ) : (
                saved.feedback && (
                  <span className="break-all">
                    {msg.currentDevice} · {saved.feedback.propertyId} ={" "}
                    {JSON.stringify(saved.feedback.running)}
                  </span>
                )
              )}
              {saved.target?.kind !== "marker" && (
                <span>
                  {saved.parameter ? (
                    <>
                      {msg.rotationFeedback[saved.parameter.target]} ·{" "}
                      {msg.rotationFeedback[saved.parameter.source]} ·{" "}
                      {saved.parameter.source === "constant"
                        ? saved.parameter.value + "°"
                        : saved.parameter.propertyId}
                    </>
                  ) : (
                    <>
                      {msg[saved.direction]} · {saved.rpm} rpm
                    </>
                  )}{" "}
                  · ({saved.pivotX}%, {saved.pivotY}%)
                </span>
              )}
              <label className="flex items-center gap-2">
                <input
                  name="rotationEnabled"
                  type="checkbox"
                  checked={saved.enabled}
                  disabled={!editable || pending}
                  onChange={() => save({ ...copyRotation(saved), enabled: !saved.enabled })}
                />
                {msg.rotationEnabled}
              </label>
              {!saved.parameter && saved.target?.kind !== "marker" && (
                <>
                  <label className="ek-editor-react__field">
                    <FieldLabel>{msg.rpm}</FieldLabel>
                    <input
                      name="quickRpm"
                      type="number"
                      min="0"
                      max={ROTATION_LIMITS.rpm}
                      step="any"
                      disabled={!editable}
                      className="ek-editor-react__input"
                      value={speed.value}
                      onChange={(e) => speed.onInput(e.currentTarget.value)}
                      onBlur={speed.onBlur}
                      onKeyDown={speed.onKeyDown}
                    />
                  </label>
                  <input
                    name="rotationRange"
                    type="range"
                    min="0"
                    max={Math.max(120, saved.rpm)}
                    aria-label={msg.rotationRange}
                    disabled={!editable}
                    ref={speed.rangeInputRef}
                    value={speed.value}
                    onChange={() => {}}
                  />
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!editable}
                  name="editRotation"
                  onClick={() => editor.open(node.id, saved)}
                >
                  {msg.editRotation}
                </Button>
                {defaults && (
                  <Button
                    name="restorePump"
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!editable}
                    onClick={() => save(defaults)}
                  >
                    {msg.rotationFeedback[rotorLabels(node.type, saved.target, part).restore]}
                  </Button>
                )}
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
              onClick={() => editor.open(node.id)}
            >
              {msg.addRotation}
            </Button>
          )}
        </>
      )}
      {supportsStyleRules(node.type) && (
        <StylePanel
          key={JSON.stringify([
            node.id,
            editable,
            node.motion?.styles,
            document.dataSources.bindings[node.id],
          ])}
          node={node}
          editable={editable}
          messages={messages}
        />
      )}
      <BodyTransformPanel
        key={JSON.stringify([node.id, editable, node.motion?.transform, purpose])}
        node={node}
        editable={editable}
        messages={messages}
      />
    </>
  );
}
