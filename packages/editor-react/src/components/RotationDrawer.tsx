import { resolvePartMaterial as partMaterial } from "@ek-aiot/2d-editor-core";
import { allowsIllustration } from "@ek-aiot/2d-editor-core";
import { ConditionFields } from "./ConditionFields";
import { triggerForm, conditionForm } from "@ek-aiot/2d-editor-core";
import { PolicyFields } from "./panels/node/PolicyFields";
import { SourcePicker, DataFieldPicker } from "./panels/node/DataFieldPicker";
import { IllustrationBlockedNotice } from "./panels/node/IllustrationBlockedNotice";
import { useDeviceEndpoint } from "../hooks/useDataSourcesService";
import { useDataSourcesContext } from "../dataSources/DataSourcesContext";
import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  MOTION_PREVIEW_RATES,
  MOTION_PREVIEW_SCOPES,
  pivotControls,
  canPreviewRotation,
  feedbackPending,
  rotationFeedbackOptions,
  rotationFormFields,
  getNodeDeviceBinding,
  restoreShellFocus,
  type MotionPreview,
  type RotationEditor,
} from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { Button } from "./ui/button";
import { FieldLabel, HelperText } from "./panels/panelShared";

export const MotionNavigation = createContext<{
  english?: boolean;
  request?: import("@ek-aiot/2d-editor-core").MotionRequest;
  publisher?: import("@ek-aiot/2d-editor-core").MaterialPublisher;
  inspect?: (id: string) => void;
  open: (id: string, propertyId?: string) => void;
} | null>(null);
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
  const { document: doc, materials, singleSelectedNode } = useEditorSnapshot();
  const target = draft && doc.nodes.find((n) => n.id === draft.nodeId);
  const msg = messages.sidebar;
  const form = useRef<HTMLFormElement>(null);
  const shell = useRef<HTMLElement | null>(null);
  const leaving = editable ? draft?.leaving : undefined;
  useLayoutEffect(() => {
    if (leaving === undefined) {
      const root = shell.current;
      if (editable && root)
        restoreShellFocus(root.querySelector("[name=editRotation], [name=addRotation]"), root);
      shell.current = null;
      return;
    }
    shell.current = form.current?.closest<HTMLElement>(".ek-shell") ?? null;
    const field = editor.getSnapshot()?.focusField;
    const control = field && form.current?.elements.namedItem(field);
    if (!leaving && control instanceof HTMLElement) {
      for (let parent = control.parentElement; parent; parent = parent.parentElement)
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      control.focus();
      return;
    }
    form.current
      ?.querySelector<HTMLElement>(
        leaving
          ? "[name=continueRotation]"
          : "[name=parameterField], [name=rotationTarget], [name=parameterSource], [name=feedbackField]",
      )
      ?.focus();
  }, [leaving, editable]);
  useLayoutEffect(() => {
    if (!editable || !panelOpen || singleSelectedNode?.id !== editor.getSnapshot()?.nodeId)
      editor.requestClose();
  }, [editor, editable, panelOpen, singleSelectedNode?.id]);
  useLayoutEffect(() => () => editor.close(), [editor]);
  const { service } = useDataSourcesContext();
  const binding = draft && getNodeDeviceBinding(doc, draft.nodeId);
  const feedback = draft?.values.feedback;
  const numeric = !!draft && draft.values.parameterSource !== "constant";
  const independent = feedback?.device;
  const remote = useDeviceEndpoint(
    service,
    editable && independent ? doc.dataSources.connections[independent.connectionId] : undefined,
    "deviceRealtime",
  );
  const realtime = useDeviceEndpoint(
    service,
    editable &&
      ((feedback && !independent) || (numeric && !draft?.values.parameterDevice)) &&
      binding
      ? doc.dataSources.connections[binding.connectionId]
      : undefined,
    "deviceRealtime",
  );
  if (!editable || !draft) return null;
  const trigger = triggerForm(
    draft.values.conditions,
    draft.values.trigger,
    msg.rotationFeedback.conditionLocale,
    editor.changeTrigger,
  );
  const pending =
    feedbackPending(feedback, !!binding) ||
    (numeric && !binding && !draft.values.parameterDevice) ||
    (draft?.values.target?.kind === "valve" && !draft.values.parameterField);
  const sample = binding && service?.getEditRealtimeSample(binding.connectionId);
  const records = realtime?.ok ? realtime.records : sample?.records;
  const local = rotationFeedbackOptions(
    records?.find((item) => item.deviceId === binding?.deviceId),
    feedback,
    messages.dataSources.runningStatusLabel,
    draft.values.parameterField,
  );
  const options = independent
    ? {
        ...rotationFeedbackOptions(
          (remote?.ok
            ? remote.records
            : service?.getEditRealtimeSample(independent.connectionId)?.records
          )?.find((item) => item.deviceId === independent.deviceId),
          feedback,
          messages.dataSources.runningStatusLabel,
        ),
        numericFields: local.numericFields,
      }
    : local;
  const { values, preview, nodeId } = draft;
  function source(slot: "feedback" | "parameter" | "direction") {
    const device =
      slot === "direction"
        ? values.directionDevice
        : slot === "feedback"
          ? feedback?.device
          : values.parameterDevice;
    const propertyId =
      slot === "direction"
        ? values.directionField
        : slot === "feedback"
          ? feedback?.propertyId
          : values.parameterField;
    return (
      <SourcePicker
        key={slot + nodeId}
        title={
          slot === "direction"
            ? msg.rotationDirection
            : slot === "feedback"
              ? msg.rotationFeedback.independentFeedback
              : msg.rotationFeedback.independentParameter
        }
        selected={!!device}
      >
        <DataFieldPicker
          motionSlot={slot === "direction" ? "parameter" : slot}
          editable={editable}
          messages={messages}
          binding={device && propertyId ? { ...device, propertyId } : undefined}
          onChange={(binding) => editor.changeSource(slot, binding)}
        />
      </SourcePicker>
    );
  }
  const material = partMaterial(
    target,
    materials.find((m) => m.type === target?.type),
  );
  const pivot =
    target &&
    pivotControls(
      values,
      target.visual,
      material?.[values.target?.kind === "valve" ? "valveHandle" : "impeller"],
    );
  const fields = rotationFormFields(
    values,
    options,
    msg.rotationFeedback,
    target?.type,
    service ?? undefined,
    material?.impeller,
  );
  const rule = editor.rule(!!binding);
  const renderFields = (items: typeof fields.controls) =>
    items.map(({ key, label, choices, table }) => (
      <label key={key} className="ek-editor-react__field">
        <FieldLabel>{label}</FieldLabel>
        {choices ? (
          <select
            name={key}
            className="ek-editor-react__input"
            value={values[key]}
            onChange={(e) => editor.change({ [key]: e.currentTarget.value })}
          >
            {choices.map((choice) => (
              <option key={choice.key} value={choice.key}>
                {choice.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            name={key}
            type={table ? "text" : "number"}
            maxLength={table ? 2048 : undefined}
            step="any"
            required={!table}
            className="ek-editor-react__input"
            value={values[key]}
            onChange={(e) => editor.change({ [key]: e.currentTarget.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        )}
      </label>
    ));
  function resume() {
    actions.setSelectedNodeIds([nodeId]);
    editor.resumeEditing();
  }
  return (
    <form
      ref={form}
      className="ek-rotation-drawer"
      role="dialog"
      aria-label={fields.title}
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
        <span>
          {fields.title} · {target?.name}
        </span>
        {!leaving && (
          <label>
            <input
              type="checkbox"
              name="draftEnabled"
              disabled={pending}
              checked={!pending && values.enabled}
              onChange={(event) => editor.change({ enabled: event.currentTarget.checked })}
            />
            {msg.rotationEnabled}
          </label>
        )}
      </header>
      {leaving ? (
        <div className="ek-rotation-actions">
          <p>{msg.leaveRotation}</p>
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
      ) : (
        <>
          <div className="ek-rotation-fields">
            {renderFields(fields.controls)}
            {numeric && !fields.limitSamples && source("parameter")}
            <PolicyFields
              rows={fields.policy.rows}
              labels={msg.rotationFeedback}
              change={editor.changePolicy}
            />
            {fields.advanced.length > 0 && (
              <details className="ek-motion-advanced">
                <summary>
                  {msg.rotationFeedback.advanced} · {fields.summary}
                </summary>
                {renderFields(fields.advanced)}
                {fields.curve && (
                  <svg
                    viewBox="-2 -2 104 44"
                    className="h-20 w-full"
                    role="img"
                    aria-label={msg.rotationFeedback.easing}
                  >
                    <path d="M0 0 V40 H100" stroke="currentColor" opacity=".35" fill="none" />
                    <polyline
                      points={fields.curve}
                      stroke="currentColor"
                      strokeWidth="1.5"
                      fill="none"
                    />
                  </svg>
                )}
              </details>
            )}
            {pending && values.target?.kind === "valve" && (
              <HelperText>{msg.rotationFeedback.pendingValve}</HelperText>
            )}
            {values.rotationTarget === "rpm" &&
              values.directionSource !== "constant" &&
              source("direction")}
            {fields.notes.map((note) => (
              <p key={note} className="break-words" role="status">
                {note}
              </p>
            ))}
            {fields.error && <p role="alert">{fields.error}</p>}
            <label className="ek-editor-react__field">
              <FieldLabel>{msg.rotationDriver}</FieldLabel>
              <select
                disabled={values.target?.kind === "valve"}
                name="rotationDriver"
                className="ek-editor-react__input"
                value={values.conditions ? "conditions" : feedback ? "feedback" : "auto"}
                onChange={(e) => {
                  const mode = e.currentTarget.value;
                  if (mode === "feedback" || mode === "auto" || mode === "conditions")
                    editor.driver(mode, binding);
                }}
              >
                <option value="conditions">{msg.rotationFeedback.conditionGroups}</option>
                <option value="auto" disabled={!!values.target}>
                  {numeric ? msg.rotationFeedback.ungated : msg.autonomous}
                </option>
                <option value="feedback">
                  {independent ? msg.rotationFeedback.independentFeedback : msg.currentDevice}
                </option>
              </select>
            </label>
            {values.conditions && (
              <ConditionFields
                refresh={editor.refreshConditions}
                messages={messages}
                row={conditionForm(
                  values.conditions,
                  msg.rotationFeedback.conditionLocale,
                  service,
                  editor.changeConditions,
                )}
              />
            )}
            {trigger && (
              <fieldset className="grid min-w-0 gap-2">
                <label className="ek-editor-react__field">
                  {trigger.title}
                  <select
                    name="triggerMode"
                    value={trigger.mode}
                    onChange={(e) => trigger.select(e.target.value)}
                  >
                    {trigger.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                {trigger.inputs.map((f) => (
                  <label key={f.key} className="ek-editor-react__field">
                    {f.label}
                    <input
                      type="number"
                      step="any"
                      name={f.key}
                      value={f.value}
                      onChange={(e) => f.input(e.target.value)}
                    />
                  </label>
                ))}
              </fieldset>
            )}
            {feedback && (
              <>
                {source("feedback")}
                {!independent && (
                  <label className="ek-editor-react__field">
                    <FieldLabel>{msg.feedbackField}</FieldLabel>
                    <select
                      name="feedbackField"
                      className="ek-editor-react__input"
                      value={feedback.propertyId ?? ""}
                      onChange={(e) =>
                        editor.changeFeedback(
                          e.currentTarget.value ? { propertyId: e.currentTarget.value } : {},
                        )
                      }
                    >
                      <option value="">—</option>
                      {options.fields.map((field) => (
                        <option key={field.key} value={field.key}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {(["running", "offline"] as const).map((name) => (
                  <label key={name} className="ek-editor-react__field">
                    <FieldLabel>
                      {name === "running" ? msg.runningValue : msg.offlineValue}
                    </FieldLabel>
                    <select
                      name={name + "Value"}
                      className="ek-editor-react__input"
                      value={JSON.stringify(feedback[name]) ?? ""}
                      disabled={
                        !options.choices.length ||
                        (name === "offline" && feedback.running === undefined)
                      }
                      onChange={(e) =>
                        editor.changeMatch(name, options.value(e.currentTarget.value))
                      }
                    >
                      <option value="">—</option>
                      {options.choices.map((entry) => (
                        <option
                          key={entry.key}
                          value={entry.key}
                          disabled={name === "offline" && entry.value === feedback.running}
                        >
                          {entry.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {pending && <HelperText>{msg.pendingFeedback}</HelperText>}
                {binding && realtime && !options.fields.length && (
                  <HelperText>{msg.feedbackMissing}</HelperText>
                )}
              </>
            )}
            {values.target?.kind !== "marker" &&
              values.directionSource === "constant" &&
              values.rotationTarget === "rpm" && (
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
              )}
            {pivot && (
              <>
                <HelperText>{msg.rotationFeedback.dragPivot}</HelperText>
                <div className="grid grid-cols-3 gap-1">
                  {pivot.grid.map((p) => (
                    <Button
                      key={p.name}
                      type="button"
                      size="sm"
                      name={p.name}
                      variant={p.active ? undefined : "outline"}
                      title={p.label}
                      aria-label={p.label}
                      aria-pressed={p.active}
                      onClick={() => editor.change(p.values)}
                    >
                      {p.active ? "●" : "○"}
                    </Button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  name="resetPivot"
                  size="sm"
                  onClick={() => editor.change(pivot.reset)}
                >
                  {msg.rotationFeedback.resetPivot}
                </Button>
                {pivot.local.map((f) => (
                  <label className="ek-editor-react__field" key={f.name}>
                    <FieldLabel>
                      {msg.rotationFeedback.localPivot} {f.axis}
                    </FieldLabel>
                    <input
                      className="ek-editor-react__input"
                      type="number"
                      step="any"
                      required
                      name={f.name}
                      value={f.value}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.preventDefault();
                      }}
                      onChange={(e) => editor.change(f.change(e.currentTarget.value))}
                    />
                  </label>
                ))}
              </>
            )}
            {fields.fields.map((key) => (
              <label key={key} className="ek-editor-react__field">
                <FieldLabel>{msg[key]}</FieldLabel>
                <input
                  name={key}
                  type="number"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  className="ek-editor-react__input"
                  required
                  min={fields.externalPivot ? undefined : 0}
                  max={fields.externalPivot ? undefined : 100}
                  step="any"
                  value={values[key]}
                  onChange={(e) => editor.change({ [key]: e.currentTarget.value })}
                />
              </label>
            ))}
            <IllustrationBlockedNotice
              scope="rotation-drawer"
              visible={
                !numeric && values.directionSource === "constant" && !feedback && !values.conditions
              }
              messages={messages}
              onBeforeNavigate={editor.requestClose}
            />
          </div>
          {preview && (
            <div className="ek-rotation-actions">
              <HelperText>{msg.previewSource}</HelperText>
              {rule?.directionInput && (
                <label className="ek-editor-react__field">
                  <FieldLabel>{msg.rotationFeedback.directionSample}</FieldLabel>
                  <input
                    type="number"
                    step="any"
                    name="directionSample"
                    className="ek-editor-react__input"
                    value={preview.directionSample ?? ""}
                    onChange={(e) =>
                      editor.play({
                        directionSample:
                          e.currentTarget.value === "" ? undefined : e.currentTarget.valueAsNumber,
                      })
                    }
                  />
                </label>
              )}
              {fields.limitSamples ? (
                <label className="ek-editor-react__field">
                  <FieldLabel>{msg.feedbackSample}</FieldLabel>
                  <select
                    name="limitSample"
                    className="ek-editor-react__input"
                    value={preview.limitSample}
                    onChange={(e) => editor.changeLimitSample(e.currentTarget.value)}
                  >
                    {fields.limitSamples.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                numeric && (
                  <label className="ek-editor-react__field">
                    <FieldLabel>{msg.rotationFeedback.numericSample}</FieldLabel>
                    <input
                      name="numericSample"
                      className="ek-editor-react__input"
                      type="number"
                      step="any"
                      value={preview.numericSample ?? ""}
                      onChange={(e) =>
                        editor.play({
                          numericSample:
                            e.currentTarget.value === ""
                              ? undefined
                              : e.currentTarget.valueAsNumber,
                        })
                      }
                    />
                  </label>
                )
              )}
              {feedback && (
                <label className="ek-editor-react__field">
                  <FieldLabel>{msg.feedbackSample}</FieldLabel>
                  <select
                    name="feedbackSample"
                    className="ek-editor-react__input"
                    value={JSON.stringify(preview.sample)}
                    onChange={(e) =>
                      editor.play({ sample: fields.samples.value(e.currentTarget.value) ?? null })
                    }
                  >
                    {fields.samples.choices.map((entry) => (
                      <option key={entry.key} value={entry.key}>
                        {entry.label}
                      </option>
                    ))}
                    <option value="null">{msg.rotationFeedback.empty}</option>
                  </select>
                </label>
              )}
              <select
                name="previewScope"
                aria-label={msg.previewScope}
                value={preview.scope}
                className="ek-editor-react__input"
                onChange={(e) =>
                  editor.play({ scope: e.currentTarget.value as MotionPreview["scope"] })
                }
              >
                {MOTION_PREVIEW_SCOPES.map((scope) => (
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
                {MOTION_PREVIEW_RATES.map((rate) => (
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
              {fields.fixed && (
                <>
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    name="stopRotation"
                    onClick={() => editor.control("stop")}
                  >
                    {msg.rotationFeedback.stopRotation}
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    name="triggerRotation"
                    onClick={() => editor.control("trigger")}
                  >
                    {msg.rotationFeedback.triggerRotation}
                  </Button>
                </>
              )}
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
                disabled={!canPreviewRotation(rule, allowsIllustration(doc.canvas.motion?.purpose))}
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
