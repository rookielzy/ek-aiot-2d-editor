import { PathEffectPanel } from "./PathEffectPanel";
import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { Button } from "../../ui/button";
import {
  signedFlowFields,
  projectPipeFlowConditions,
  type PipeStylePatch,
} from "@ek-aiot/2d-editor-core";
import { useEditorController } from "../../../hooks/useEditorController";
import { usePipeStyleDraft } from "../../../hooks/usePipeStyleDraft";
import { FieldLabel, HelperText, RowField } from "../panelShared";
import type { PipeStylePanelProps } from "./PipeStylePanel";
import { DataFieldPicker } from "./DataFieldPicker";

export function PipeDataPanel({ node, editable, messages }: PipeStylePanelProps) {
  const controller = useEditorController();
  const msg = messages.pipeStyle;
  const geometry = node.geometryData;
  const draft = usePipeStyleDraft({
    node,
    editable,
    patchPipeGeometryStyle: (id, patch) => controller.actions.patchPipeGeometryStyle({ id, patch }),
  });
  if (!geometry) return null;
  function patch(patch: PipeStylePatch) {
    if (editable) controller.actions.patchPipeGeometryStyle({ id: node.id, patch });
  }
  const enabled = draft.flowConfigEnabled;
  const follow = draft.speedMode !== "fixed";
  const signed = draft.speedMode === "signed";
  return (
    <>
      <RowField>
        <FieldLabel>{msg.flowEnabled}</FieldLabel>
        <input
          type="checkbox"
          name="flowEnabled"
          disabled={!editable}
          checked={!!geometry.flowEnabled}
          onChange={(e) => patch({ flowEnabled: e.target.checked })}
        />
      </RowField>
      {!geometry.flowEnabled && <HelperText>{msg.enableFlowHint}</HelperText>}
      {!signed && (
        <section
          className="ek-editor-react__panel-card ek-property-stack"
          aria-label={msg.directionControl}
        >
          <FieldLabel>{msg.directionControl}</FieldLabel>
          <DataFieldPicker
            key={JSON.stringify(geometry.flowBinding)}
            messages={messages}
            editable={enabled}
            binding={geometry.flowBinding}
            onChange={(flowBinding) =>
              patch({ flowBinding, flowActiveValues: [], flowReverseValues: [] })
            }
          >
            {(field, offline) => (
              <>
                <HelperText>{msg.priority}</HelperText>
                {projectPipeFlowConditions(geometry, field, msg, offline).map((row) => (
                  <FlowValues
                    key={row.key}
                    nodeId={node.id}
                    enabled={enabled}
                    row={row}
                    placeholder={msg.addValue}
                  />
                ))}
              </>
            )}
          </DataFieldPicker>
          {!geometry.flowBinding && <HelperText>{msg.directionHint}</HelperText>}
        </section>
      )}
      <section
        className="ek-editor-react__panel-card ek-property-stack"
        aria-label={msg.speedMapping}
      >
        <FieldLabel>{msg.speedMapping}</FieldLabel>
        <label className="ek-editor-react__field">
          <FieldLabel>{msg.speedMode}</FieldLabel>
          <select
            className="ek-editor-react__select"
            disabled={!enabled}
            aria-label={msg.speedMode}
            value={draft.speedMode}
            onChange={(e) =>
              patch(
                e.target.value === "signed"
                  ? { flowSpeedMode: "signed" }
                  : e.target.value === "value"
                    ? { flowSpeedMode: "value" }
                    : { flowSpeedMode: "fixed" },
              )
            }
          >
            <option value="fixed">{msg.speedModeFixed}</option>
            <option value="value">{msg.speedModeValue}</option>
            <option value="signed">{msg.signedFlow.mode}</option>
          </select>
        </label>
        {signed && (
          <>
            <HelperText>{msg.signedFlow.hint}</HelperText>
            {signedFlowFields(geometry.signedFlow).map((field) => (
              <SignedField
                key={field.key}
                field={field}
                enabled={enabled}
                nodeId={node.id}
                messages={messages}
              />
            ))}
          </>
        )}
        {follow && (
          <DataFieldPicker
            key={JSON.stringify(geometry.flowSpeedBinding)}
            messages={messages}
            speed
            editable={enabled}
            binding={geometry.flowSpeedBinding}
            onChange={(flowSpeedBinding) => patch({ flowSpeedBinding })}
          />
        )}
        <label className="ek-editor-react__field">
          <FieldLabel>{follow ? msg.maxSpeedLabel : msg.speedLabel}</FieldLabel>
          <input
            className="ek-editor-react__input"
            type="number"
            min={0}
            max={2000}
            step={1}
            disabled={!enabled}
            aria-label={follow ? msg.maxSpeedLabel : msg.speedLabel}
            value={draft.speedDraft.speed}
            onFocus={draft.onSpeedFocus}
            onChange={(e) => draft.onSpeedInput(e.target.value)}
            onBlur={draft.onSpeedBlur}
            onKeyDown={draft.onSpeedKeyDown}
          />
        </label>
        <HelperText>{msg.speedValueHint}</HelperText>
      </section>
      {geometry.flowEnabled && (
        <PathEffectPanel node={node} messages={messages} editable={editable} />
      )}
    </>
  );
}
function SignedField({
  field,
  enabled,
  nodeId,
  messages,
}: {
  field: ReturnType<typeof signedFlowFields>[number];
  enabled: boolean;
  nodeId: string;
  messages: PipeStylePanelProps["messages"];
}) {
  const controller = useEditorController();
  const labels = messages.pipeStyle.signedFlow;
  const draft = useControlDraftSession({
    targetKey: "pipe:" + nodeId,
    fieldKey: "pipe.signedFlow." + field.key,
    enabled,
    canonicalValue: field.value,
    commit: (raw) => {
      const signedFlow = field.parse(raw);
      return signedFlow
        ? controller.actions.patchPipeGeometryStyle({ id: nodeId, patch: { signedFlow } })
        : { status: "no-op" as const };
    },
  });
  const invalid = draft.active && !field.parse(draft.value);
  return (
    <label className="ek-editor-react__field">
      <FieldLabel>{labels[field.key]}</FieldLabel>
      <input
        className="ek-editor-react__input"
        aria-label={labels[field.key]}
        aria-invalid={invalid}
        type={field.key === "segments" ? "text" : "number"}
        min={0}
        step="any"
        disabled={!enabled}
        value={draft.value}
        onChange={(e) => draft.onInput(e.target.value)}
        onBlur={draft.onBlur}
        onKeyDown={draft.onKeyDown}
      />
      {invalid && <HelperText>{labels.invalid}</HelperText>}
    </label>
  );
}
function FlowValues({
  nodeId,
  enabled,
  row,
  placeholder,
}: {
  nodeId: string;
  enabled: boolean;
  row: ReturnType<typeof projectPipeFlowConditions>[number];
  placeholder: string;
}) {
  const controller = useEditorController();
  const commit = (patch: PipeStylePatch) =>
    controller.actions.patchPipeGeometryStyle({ id: nodeId, patch });
  const draft = useControlDraftSession({
    targetKey: "pipe:" + nodeId,
    fieldKey: "pipe." + row.key,
    enabled: enabled && row.manual,
    canonicalValue: "" as string,
    commit: (raw) => commit(row.append(raw)),
  });
  return (
    <div role="group" aria-label={row.label} className="ek-property-stack">
      {row.manual ? (
        <label className="ek-editor-react__field">
          <FieldLabel>{row.label}</FieldLabel>
          <input
            type="text"
            className="ek-editor-react__input"
            placeholder={placeholder}
            disabled={!enabled}
            value={draft.active ? draft.value : ""}
            onChange={(e) => draft.onInput(e.target.value)}
            onBlur={draft.onBlur}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "," || e.key === "，") {
                e.preventDefault();
                draft.commit();
              } else draft.onKeyDown(e);
            }}
          />
        </label>
      ) : (
        <FieldLabel>{row.label}</FieldLabel>
      )}
      <div className="ek-device-actions">
        {row.options.map((option) => (
          <Button
            key={JSON.stringify(option.value)}
            type="button"
            size="sm"
            variant={option.selected ? "default" : "outline"}
            aria-pressed={option.selected}
            disabled={!enabled}
            onClick={() => commit(row.toggle(option.value))}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
