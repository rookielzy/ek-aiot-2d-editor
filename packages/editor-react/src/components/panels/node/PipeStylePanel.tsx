import type { DeepReadonly, NodeInstance, PipeGeometryData } from "@ek-aiot/2d-editor-core";

import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { formatNumberForInput, parseFiniteNumber } from "../../../utils/numberInput";
import { FieldLabel, PanelSectionTitle, RowField } from "../panelShared";

export type PipeStylePanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

function resolvePipeGeometry(
  node: DeepReadonly<NodeInstance>,
): DeepReadonly<PipeGeometryData> | null {
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;
  return geometry;
}

export function PipeStylePanel({ node, editable, messages }: PipeStylePanelProps) {
  const controller = useEditorController();
  const msg = messages.pipeStyle;
  const geometry = resolvePipeGeometry(node);
  const colorDraft = useControlDraftSession({
    targetKey: `pipe:${node.id}`,
    fieldKey: "appearance.stroke",
    enabled: editable && geometry !== null,
    canonicalValue: node.visual.stroke,
    createProjection: (stroke) => ({
      kind: "pipe-style",
      nodeId: node.id,
      visualPatch: { stroke },
    }),
    commit: (stroke) =>
      controller.actions.patchNodesAppearance([{ id: node.id, patch: { stroke } }]),
  });
  const strokeWidthDraft = useControlDraftSession({
    targetKey: `pipe:${node.id}`,
    fieldKey: "appearance.strokeWidth",
    enabled: editable && geometry !== null,
    canonicalValue: formatNumberForInput(node.visual.strokeWidth),
    commit: (raw) => {
      const strokeWidth = parseFiniteNumber(raw);
      if (strokeWidth === null) return { status: "no-op" } as const;
      return controller.actions.patchNodesAppearance([{ id: node.id, patch: { strokeWidth } }]);
    },
  });

  function patchPipeStyle(
    patch: Parameters<typeof controller.actions.patchPipeGeometryStyle>[0]["patch"],
  ): void {
    if (!editable || !geometry) return;
    controller.actions.patchPipeGeometryStyle({ id: node.id, patch });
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
          ref={colorDraft.colorInputRef}
          value={colorDraft.value}
          onChange={() => {}}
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
          value={strokeWidthDraft.value}
          onFocus={strokeWidthDraft.onFocus}
          onChange={(event) => strokeWidthDraft.onInput(event.currentTarget.value)}
          onBlur={strokeWidthDraft.onBlur}
          onKeyDown={strokeWidthDraft.onKeyDown}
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
    </section>
  );
}
