import type { DeepReadonly, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, PanelCard } from "../panelShared";

export type NodeIdentityPanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function NodeIdentityPanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const controller = useEditorController();
  const nameDraft = useControlDraftSession({
    targetKey: `node:${node.id}`,
    fieldKey: "identity.name",
    enabled: editable,
    canonicalValue: node.name,
    commit: (name) => controller.actions.setNodesName({ targetIds: [node.id], name }),
  });

  return (
    <PanelCard muted={!editable}>
      <label className="ek-editor-react__field">
        <FieldLabel>{messages.sidebar.nodeName ?? "名称"}</FieldLabel>
        <input
          data-testid="node-name-input"
          className="ek-editor-react__input"
          type="text"
          disabled={!editable}
          value={nameDraft.value}
          onFocus={nameDraft.onFocus}
          onChange={(event) => nameDraft.onInput(event.currentTarget.value)}
          onBlur={nameDraft.onBlur}
          onKeyDown={nameDraft.onKeyDown}
        />
      </label>
    </PanelCard>
  );
}
