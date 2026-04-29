import type { AlignKind, DistributeKind, MatchSizeKind } from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../i18n/messages";
import { HelperText, PanelSectionTitle } from "./panelShared";

export type MultiSelectionPanelProps = {
  editable: boolean;
  messages: ReactEditorMessages;
};

export function MultiSelectionPanel({ editable, messages }: MultiSelectionPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const msg = messages.multiSelection;
  const effectiveSelectedNodes = snapshot.selectedNodes;
  const selectedCountText = msg.selectedCount.replace(
    "{count}",
    String(snapshot.selectedNodeIds.length),
  );
  const canAlign = editable && effectiveSelectedNodes.length >= 2;
  const canDistribute = editable && effectiveSelectedNodes.length >= 3;
  const canMatchSize = editable && effectiveSelectedNodes.length >= 2;
  const canLayer = editable && effectiveSelectedNodes.length > 0;
  const canBatchVisibility = editable && effectiveSelectedNodes.length >= 2;
  const allSelectedVisible =
    canBatchVisibility && effectiveSelectedNodes.every((node) => node.visual.visible);
  const allSelectedHidden =
    canBatchVisibility && effectiveSelectedNodes.every((node) => !node.visual.visible);

  function align(kind: AlignKind): void {
    if (!canAlign) return;
    controller.actions.alignSelectedNodes({ kind });
  }

  function distribute(kind: DistributeKind): void {
    if (!canDistribute) return;
    controller.actions.distributeSelectedNodes({ kind });
  }

  function matchSize(kind: MatchSizeKind): void {
    if (!canMatchSize) return;
    controller.actions.matchSelectedSizes({ kind });
  }

  return (
    <div className="ek-editor-react__panel-stack">
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>
      <HelperText>{selectedCountText}</HelperText>

      <PanelSectionTitle>{msg.align}</PanelSectionTitle>
      <div className="ek-editor-react__button-grid ek-editor-react__button-grid--3">
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canAlign}
          onClick={() => align("left")}
        >
          {msg.alignLeft}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canAlign}
          onClick={() => align("hcenter")}
        >
          {msg.alignHCenter}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canAlign}
          onClick={() => align("right")}
        >
          {msg.alignRight}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canAlign}
          onClick={() => align("top")}
        >
          {msg.alignTop}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canAlign}
          onClick={() => align("vcenter")}
        >
          {msg.alignVCenter}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canAlign}
          onClick={() => align("bottom")}
        >
          {msg.alignBottom}
        </button>
      </div>

      <PanelSectionTitle>{msg.distribute}</PanelSectionTitle>
      <div className="ek-editor-react__button-grid ek-editor-react__button-grid--2">
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canDistribute}
          onClick={() => distribute("hspace")}
        >
          {msg.distributeHSpace}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canDistribute}
          onClick={() => distribute("vspace")}
        >
          {msg.distributeVSpace}
        </button>
      </div>

      <PanelSectionTitle>{msg.size}</PanelSectionTitle>
      <div className="ek-editor-react__button-grid ek-editor-react__button-grid--3">
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canMatchSize}
          onClick={() => matchSize("width")}
        >
          {msg.matchWidth}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canMatchSize}
          onClick={() => matchSize("height")}
        >
          {msg.matchHeight}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canMatchSize}
          onClick={() => matchSize("both")}
        >
          {msg.matchBoth}
        </button>
      </div>

      <PanelSectionTitle>{msg.layer}</PanelSectionTitle>
      <div className="ek-editor-react__button-grid ek-editor-react__button-grid--2">
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canLayer}
          onClick={() => canLayer && controller.actions.sendSelectedToBack()}
        >
          {msg.sendToBack}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canLayer}
          onClick={() => canLayer && controller.actions.sendSelectedBackward()}
        >
          {msg.sendBackward}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canLayer}
          onClick={() => canLayer && controller.actions.bringSelectedForward()}
        >
          {msg.bringForward}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canLayer}
          onClick={() => canLayer && controller.actions.bringSelectedToFront()}
        >
          {msg.bringToFront}
        </button>
      </div>

      <PanelSectionTitle>{msg.visibility}</PanelSectionTitle>
      <div className="ek-editor-react__button-grid ek-editor-react__button-grid--2">
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canBatchVisibility || allSelectedVisible}
          onClick={() => canBatchVisibility && controller.actions.setSelectedNodesVisible(true)}
        >
          {msg.show}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={!canBatchVisibility || allSelectedHidden}
          onClick={() => canBatchVisibility && controller.actions.setSelectedNodesVisible(false)}
        >
          {msg.hide}
        </button>
      </div>

      <HelperText>{msg.helperDistribute}</HelperText>
      <HelperText>{msg.helperMatchSize}</HelperText>
      <HelperText>{msg.helperAspectRatio}</HelperText>
      <HelperText>{msg.helperRotated}</HelperText>
      <HelperText>{msg.helperLayerOrder}</HelperText>
      <HelperText>{msg.helperLayerStep}</HelperText>
      <HelperText>{msg.helperVisibility}</HelperText>
    </div>
  );
}
