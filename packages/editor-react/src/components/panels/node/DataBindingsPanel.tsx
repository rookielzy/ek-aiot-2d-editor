import { useState, useRef, useLayoutEffect } from "react";
import { PropertyCatalogPicker } from "./PropertyCatalogPicker";
import type { DeepReadonly, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { Button } from "../../ui/button";
import { DataBindingCard } from "./DataBindingCard";
import { FieldLabel, HelperText } from "../panelShared";

export type DataBindingsPanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function DataBindingsPanel({ node, editable, messages }: DataBindingsPanelProps) {
  const controller = useEditorController();
  const msg = messages.dataBindings;
  const enabled = editable && Boolean(node.businessData.deviceInfo.isBound);
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const wasAdding = useRef(false);
  useLayoutEffect(() => {
    if (wasAdding.current && !adding) addButton.current?.focus();
    wasAdding.current = adding;
  }, [adding]);

  return (
    <section className="ek-property-group ek-editor-react__panel-stack" aria-label={msg.title}>
      <div className="ek-binding-heading">
        <FieldLabel>{msg.title}</FieldLabel>
        <Button
          ref={addButton}
          type="button"
          size="sm"
          disabled={!enabled}
          onClick={() => setAdding(true)}
        >
          {msg.add}
        </Button>
      </div>

      {!node.businessData.deviceInfo.isBound ? (
        <HelperText>{msg.bindDeviceFirst}</HelperText>
      ) : null}
      {node.businessData.deviceInfo.isBound && !editable ? (
        <HelperText>{msg.readonly}</HelperText>
      ) : null}

      {adding && enabled && (
        <PropertyCatalogPicker
          deviceId={node.businessData.deviceInfo.deviceId ?? ""}
          propertyId=""
          name=""
          editable={enabled}
          adding
          messages={messages}
          onCancel={() => setAdding(false)}
          onSelect={(item) => {
            const current = controller.getSnapshot().singleSelectedNode;
            if (
              !enabled ||
              current?.id !== node.id ||
              current.businessData.deviceInfo.deviceId !== node.businessData.deviceInfo.deviceId
            )
              return;
            controller.actions.addNodeDataBinding({
              nodeId: node.id,
              propertyId: item.propertyId,
              propertyName: item.name?.trim() || messages.defaults.newBindingName,
              unit: item.unit,
            });
            setAdding(false);
          }}
        />
      )}
      <div className="ek-editor-react__panel-stack">
        {node.businessData.dataBindings.length === 0 ? <HelperText>{msg.empty}</HelperText> : null}
        {node.businessData.dataBindings.map((binding) => (
          <DataBindingCard
            key={binding.id}
            nodeId={node.id}
            deviceId={node.businessData.deviceInfo.deviceId ?? ""}
            binding={binding}
            enabled={enabled}
            messages={messages}
            onRemove={(bindingId) =>
              enabled &&
              controller.actions.removeNodeDataBinding({ nodeId: node.id, bindingId }).status ===
                "changed"
            }
          />
        ))}
      </div>
    </section>
  );
}
