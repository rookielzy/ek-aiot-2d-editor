import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { Button } from "../../ui/button";
import { projectPipeFlowConditions, type PipeStylePatch } from "@ek-aiot/2d-editor-core";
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
  if (geometry?.kind !== "pipe_path") return null;
  function patch(patch: PipeStylePatch) {
    if (editable) controller.actions.patchPipeGeometryStyle({ id: node.id, patch });
  }
  const enabled = draft.directionConfigEnabled;
  const follow = draft.speedMode === "value";
  return (
    <>
      <RowField>
        <FieldLabel>{msg.flowEnabled}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={!!geometry.flowEnabled}
          onChange={(e) => patch({ flowEnabled: e.target.checked })}
        />
      </RowField>
      {!geometry.flowEnabled && <HelperText>{msg.enableFlowHint}</HelperText>}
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
          {(field) => (
            <>
              <HelperText>{msg.priority}</HelperText>
              {projectPipeFlowConditions(geometry, field, msg).map((row) => (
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
                e.target.value === "value"
                  ? { flowSpeedMode: "value" }
                  : { flowSpeedMode: "fixed", flowSpeedBinding: null },
              )
            }
          >
            <option value="fixed">{msg.speedModeFixed}</option>
            <option value="value">{msg.speedModeValue}</option>
          </select>
        </label>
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
    </>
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
