import type { DeepReadonly, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import { useDataBindingDrafts } from "../../../hooks/useDataBindingDrafts";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { DataBindingCard } from "./DataBindingCard";
import { FieldLabel, HelperText, PanelCard } from "../panelShared";

export type DataBindingsPanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function DataBindingsPanel({ node, editable, messages }: DataBindingsPanelProps) {
  const controller = useEditorController();
  const msg = messages.dataBindings;
  const enabled = editable && Boolean(node.businessData.deviceInfo.isBound);
  const drafts = useDataBindingDrafts({
    enabled,
    addBinding: () =>
      controller.actions.addNodeDataBinding({
        nodeId: node.id,
        propertyName: messages.defaults.newBindingName,
      }),
    removeBinding: (bindingId) =>
      controller.actions.removeNodeDataBinding({ nodeId: node.id, bindingId }),
  });

  return (
    <PanelCard muted={!enabled}>
      <div className="ek-editor-react__split-row">
        <FieldLabel>{msg.title}</FieldLabel>
        <button
          type="button"
          className="ek-editor-react__button ek-editor-react__button--primary"
          disabled={!enabled}
          onClick={drafts.onAdd}
        >
          {msg.add}
        </button>
      </div>

      {!node.businessData.deviceInfo.isBound ? (
        <HelperText>{msg.bindDeviceFirst}</HelperText>
      ) : null}
      {node.businessData.deviceInfo.isBound && !editable ? (
        <HelperText>{msg.readonly}</HelperText>
      ) : null}

      <div className="ek-editor-react__panel-stack">
        {node.businessData.dataBindings.length === 0 ? <HelperText>{msg.empty}</HelperText> : null}
        {node.businessData.dataBindings.map((binding) => (
          <DataBindingCard
            key={binding.id}
            nodeId={node.id}
            binding={binding}
            enabled={enabled}
            messages={messages}
            onRemove={drafts.onRemove}
          />
        ))}
      </div>
    </PanelCard>
  );
}
