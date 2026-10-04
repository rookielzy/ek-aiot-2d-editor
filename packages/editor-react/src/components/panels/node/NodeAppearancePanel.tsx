import type { DeepReadonly, MaterialRenderType, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { formatNumberForInput, parseFiniteNumber } from "../../../utils/numberInput";
import { FieldLabel, PanelCard, PanelSectionTitle, RowField } from "../panelShared";

const DEFAULT_BORDER_WIDTH = 2;

export type NodeAppearancePanelProps = {
  node: DeepReadonly<NodeInstance>;
  renderType: MaterialRenderType | null;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function NodeAppearancePanel({
  node,
  renderType,
  editable,
  messages,
}: NodeAppearancePanelProps) {
  const controller = useEditorController();
  const msg = messages.nodeAppearance;
  const canEditFill =
    renderType === "rect" ||
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "text";
  const canEditStroke =
    renderType === "rect" || renderType === "circle" || renderType === "polygon";
  const borderEnabled = node.visual.strokeWidth > 0;
  const targetKey = `node:${node.id}:render:${renderType ?? "none"}`;

  const fillDraft = useControlDraftSession({
    targetKey,
    fieldKey: "appearance.fill",
    enabled: editable && canEditFill,
    canonicalValue: node.visual.fill,
    createProjection: (fill) => ({
      kind: "node-appearance",
      nodeId: node.id,
      patch: { fill },
    }),
    commit: (fill) => controller.actions.patchNodesAppearance([{ id: node.id, patch: { fill } }]),
  });
  const strokeDraft = useControlDraftSession({
    targetKey,
    fieldKey: "appearance.stroke",
    enabled: editable && canEditStroke,
    canonicalValue: node.visual.stroke,
    createProjection: (stroke) => ({
      kind: "node-appearance",
      nodeId: node.id,
      patch: {
        stroke,
        ...(node.visual.strokeWidth <= 0 ? { strokeWidth: DEFAULT_BORDER_WIDTH } : {}),
      },
    }),
    commit: (stroke) => {
      const latest = controller
        .getSnapshot()
        .document.nodes.find((candidate) => candidate.id === node.id);
      return controller.actions.patchNodesAppearance([
        {
          id: node.id,
          patch: {
            stroke,
            ...(latest && latest.visual.strokeWidth <= 0
              ? { strokeWidth: DEFAULT_BORDER_WIDTH }
              : {}),
          },
        },
      ]);
    },
  });
  const opacityDraft = useControlDraftSession({
    targetKey,
    fieldKey: "appearance.opacity",
    enabled: editable,
    canonicalValue: formatNumberForInput(node.visual.opacity),
    commit: (raw) => {
      const opacity = parseFiniteNumber(raw);
      if (opacity === null) return { status: "no-op" } as const;
      return controller.actions.patchNodesAppearance([{ id: node.id, patch: { opacity } }]);
    },
  });

  function patchVisual(patch: Partial<NodeInstance["visual"]>): void {
    if (!editable) return;
    controller.actions.patchNodesAppearance([{ id: node.id, patch }]);
  }

  return (
    <section className="ek-property-group ek-editor-react__panel-stack" aria-label={msg.title}>
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>

      {canEditFill ? (
        <label className="ek-editor-react__field">
          <FieldLabel>{msg.fill}</FieldLabel>
          <input
            className="ek-editor-react__input ek-editor-react__input--compact"
            type="color"
            disabled={!editable}
            ref={fillDraft.colorInputRef}
            value={fillDraft.value}
            onChange={() => {}}
          />
        </label>
      ) : null}

      {canEditStroke ? (
        <PanelCard>
          <RowField>
            <FieldLabel>{msg.border}</FieldLabel>
            <input
              type="checkbox"
              disabled={!editable}
              checked={borderEnabled}
              onChange={(event) =>
                patchVisual({ strokeWidth: event.currentTarget.checked ? DEFAULT_BORDER_WIDTH : 0 })
              }
            />
          </RowField>
          <label className="ek-editor-react__field">
            <FieldLabel>{msg.borderColor}</FieldLabel>
            <input
              className="ek-editor-react__input ek-editor-react__input--compact"
              type="color"
              disabled={!editable}
              ref={strokeDraft.colorInputRef}
              value={strokeDraft.value}
              onChange={() => {}}
            />
          </label>
        </PanelCard>
      ) : null}

      <RowField>
        <FieldLabel>{msg.visible}</FieldLabel>
        <input
          type="checkbox"
          disabled={!editable}
          checked={node.visual.visible}
          onChange={(event) => {
            if (!editable) return;
            controller.actions.setNodeVisible({
              nodeId: node.id,
              visible: event.currentTarget.checked,
            });
          }}
        />
      </RowField>

      <label className="ek-editor-react__field">
        <FieldLabel>{msg.opacity}</FieldLabel>
        <input
          className="ek-editor-react__input"
          type="number"
          min={0}
          max={1}
          step={0.05}
          disabled={!editable}
          value={opacityDraft.value}
          onFocus={opacityDraft.onFocus}
          onChange={(event) => opacityDraft.onInput(event.currentTarget.value)}
          onBlur={opacityDraft.onBlur}
          onKeyDown={opacityDraft.onKeyDown}
        />
      </label>
    </section>
  );
}
