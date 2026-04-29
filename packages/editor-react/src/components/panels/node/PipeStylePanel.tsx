import type { NodeInstance, PipeGeometryData } from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import { usePipeStyleDraft } from "../../../hooks/usePipeStyleDraft";
import type { ReactEditorMessages } from "../../../i18n/messages";
import {
  FieldLabel,
  HelperText,
  PanelCard,
  PanelSectionTitle,
  RowField,
  toNumber,
} from "../panelShared";

export type PipeStylePanelProps = {
  node: NodeInstance;
  editable: boolean;
  messages: ReactEditorMessages;
};

function resolvePipeGeometry(node: NodeInstance): PipeGeometryData | null {
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;
  return geometry;
}

export function PipeStylePanel({ node, editable, messages }: PipeStylePanelProps) {
  const controller = useEditorController();
  const msg = messages.pipeStyle;
  const geometry = resolvePipeGeometry(node);
  const flowEnabled = geometry?.flowEnabled ?? false;
  const speedMode = geometry?.flowSpeedMode === "value" ? "value" : "fixed";
  const draft = usePipeStyleDraft({
    node,
    editable,
    patchPipeGeometryStyle: (patch) => {
      if (!editable || !geometry) return;
      controller.actions.patchPipeGeometryStyle({ id: node.id, patch });
    },
  });

  function patchPipeStyle(
    patch: Parameters<typeof controller.actions.patchPipeGeometryStyle>[0]["patch"],
  ): void {
    if (!editable || !geometry) return;
    controller.actions.patchPipeGeometryStyle({ id: node.id, patch });
  }

  function patchVisual(patch: Partial<NodeInstance["visual"]>): void {
    if (!editable) return;
    controller.actions.patchNodesVisual([{ id: node.id, patch }]);
  }

  if (!geometry) return null;

  return (
    <section className="ek-editor-react__panel-stack">
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>

      <label className="ek-editor-react__field">
        <FieldLabel>{msg.color}</FieldLabel>
        <input
          className="ek-editor-react__input ek-editor-react__input--compact"
          type="color"
          disabled={!editable}
          value={node.visual.stroke}
          onChange={(event) => patchVisual({ stroke: event.currentTarget.value })}
        />
      </label>

      <label className="ek-editor-react__field">
        <FieldLabel>{msg.strokeWidth}</FieldLabel>
        <input
          className="ek-editor-react__input"
          type="number"
          min={1}
          max={16}
          step={1}
          disabled={!editable}
          value={node.visual.strokeWidth}
          onChange={(event) => patchVisual({ strokeWidth: toNumber(event.currentTarget.value) })}
        />
      </label>

      <RowField>
        <FieldLabel>{msg.dashed}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={geometry.dashed}
          onChange={(event) => patchPipeStyle({ dashed: event.currentTarget.checked })}
        />
      </RowField>

      <RowField>
        <FieldLabel>{msg.rounded}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={geometry.cornerRadius === 0}
          onChange={(event) =>
            patchPipeStyle({ cornerRadius: event.currentTarget.checked ? 0 : 1 })
          }
        />
      </RowField>

      <RowField>
        <FieldLabel>{msg.arrowStart}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={geometry.arrowStart}
          onChange={(event) => patchPipeStyle({ arrowStart: event.currentTarget.checked })}
        />
      </RowField>

      <RowField>
        <FieldLabel>{msg.arrowEnd}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={geometry.arrowEnd}
          onChange={(event) => patchPipeStyle({ arrowEnd: event.currentTarget.checked })}
        />
      </RowField>

      <RowField>
        <FieldLabel>{msg.flowEnabled}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={flowEnabled}
          onChange={(event) => patchPipeStyle({ flowEnabled: event.currentTarget.checked })}
        />
      </RowField>

      <PanelCard muted={!draft.directionConfigEnabled}>
        <FieldLabel>{msg.directionControl}</FieldLabel>
        <HelperText>{flowEnabled ? msg.directionHint : msg.enableFlowHint}</HelperText>

        <label className="ek-editor-react__field">
          <FieldLabel>{msg.bindingKey}</FieldLabel>
          <input
            className="ek-editor-react__input"
            type="text"
            placeholder={msg.bindingKeyPlaceholder}
            disabled={!draft.directionConfigEnabled}
            value={draft.flowDraft.bindingKey}
            onFocus={() => draft.onFlowFocus("bindingKey")}
            onChange={(event) => draft.onFlowInput("bindingKey", event.currentTarget.value)}
            onBlur={() => draft.onFlowBlur("bindingKey")}
            onKeyDown={draft.onFlowKeyDown}
          />
        </label>

        <label className="ek-editor-react__field">
          <FieldLabel>{msg.forwardValues}</FieldLabel>
          <input
            className="ek-editor-react__input"
            type="text"
            placeholder={msg.forwardValuesPlaceholder}
            disabled={!draft.directionConfigEnabled}
            value={draft.flowDraft.activeValues}
            onFocus={() => draft.onFlowFocus("activeValues")}
            onChange={(event) => draft.onFlowInput("activeValues", event.currentTarget.value)}
            onBlur={() => draft.onFlowBlur("activeValues")}
            onKeyDown={draft.onFlowKeyDown}
          />
        </label>

        <label className="ek-editor-react__field">
          <FieldLabel>{msg.reverseValues}</FieldLabel>
          <input
            className="ek-editor-react__input"
            type="text"
            placeholder={msg.reverseValuesPlaceholder}
            disabled={!draft.directionConfigEnabled}
            value={draft.flowDraft.reverseValues}
            onFocus={() => draft.onFlowFocus("reverseValues")}
            onChange={(event) => draft.onFlowInput("reverseValues", event.currentTarget.value)}
            onBlur={() => draft.onFlowBlur("reverseValues")}
            onKeyDown={draft.onFlowKeyDown}
          />
        </label>
      </PanelCard>

      <PanelCard muted={!draft.directionConfigEnabled}>
        <FieldLabel>{msg.speedMapping}</FieldLabel>
        <HelperText>{flowEnabled ? msg.speedHint : msg.enableFlowHint}</HelperText>

        <label className="ek-editor-react__field">
          <FieldLabel>{msg.speedMode}</FieldLabel>
          <select
            className="ek-editor-react__select"
            disabled={!draft.directionConfigEnabled}
            value={speedMode}
            onChange={(event) =>
              patchPipeStyle({
                flowSpeedMode: event.currentTarget.value === "value" ? "value" : "fixed",
              })
            }
          >
            <option value="fixed">{msg.speedModeFixed}</option>
            <option value="value">{msg.speedModeValue}</option>
          </select>
        </label>

        <label className="ek-editor-react__field">
          <FieldLabel>{speedMode === "value" ? msg.maxSpeedLabel : msg.speedLabel}</FieldLabel>
          <input
            className="ek-editor-react__input"
            type="number"
            min={0}
            max={2000}
            step={1}
            disabled={!draft.directionConfigEnabled}
            value={draft.speedDraft.speed}
            onFocus={() => draft.onSpeedFocus("speed")}
            onChange={(event) => draft.onSpeedInput("speed", event.currentTarget.value)}
            onBlur={() => draft.onSpeedBlur("speed")}
            onKeyDown={draft.onSpeedKeyDown}
          />
          <HelperText>{msg.speedValueHint}</HelperText>
        </label>

        <label className="ek-editor-react__field">
          <FieldLabel>{msg.speedBindingKey}</FieldLabel>
          <input
            className="ek-editor-react__input"
            type="text"
            placeholder={msg.speedBindingKeyPlaceholder}
            disabled={!draft.directionConfigEnabled || speedMode !== "value"}
            value={draft.speedDraft.speedBindingKey}
            onFocus={() => draft.onSpeedFocus("speedBindingKey")}
            onChange={(event) => draft.onSpeedInput("speedBindingKey", event.currentTarget.value)}
            onBlur={() => draft.onSpeedBlur("speedBindingKey")}
            onKeyDown={draft.onSpeedKeyDown}
          />
          {speedMode !== "value" ? <HelperText>{msg.speedBindingKeyHint}</HelperText> : null}
        </label>
      </PanelCard>
    </section>
  );
}
