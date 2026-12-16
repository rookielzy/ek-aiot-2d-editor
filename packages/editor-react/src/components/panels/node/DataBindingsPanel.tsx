import { useState, useRef, useLayoutEffect } from "react";
import { PropertyCatalogPicker } from "./PropertyCatalogPicker";
import {
  getNodeDeviceBinding,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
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
  const snapshot = useEditorSnapshot();
  const msg = messages.dataBindings;
  const nodeBinding = getNodeDeviceBinding(snapshot.document, node.id);
  const deviceBound = Boolean(nodeBinding || node.businessData.deviceInfo.isBound);
  const effectiveDeviceId = nodeBinding?.deviceId ?? node.businessData.deviceInfo.deviceId ?? "";
  const enabled = editable && deviceBound;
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

      {!deviceBound ? <HelperText>{msg.bindDeviceFirst}</HelperText> : null}
      {deviceBound && !editable ? <HelperText>{msg.readonly}</HelperText> : null}

      {adding && enabled ? (
        <PropertyCatalogPicker
          nodeId={node.id}
          deviceId={effectiveDeviceId}
          propertyId=""
          name=""
          editable={enabled}
          adding
          messages={messages}
          onCancel={() => setAdding(false)}
          onSelect={(item) => {
            const currentSnapshot = controller.getSnapshot();
            const current = currentSnapshot.singleSelectedNode;
            const currentDeviceId = current
              ? (getNodeDeviceBinding(currentSnapshot.document, current.id)?.deviceId ??
                current.businessData.deviceInfo.deviceId ??
                "")
              : "";
            if (!enabled || current?.id !== node.id || currentDeviceId !== effectiveDeviceId)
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
      ) : null}
      <div className="ek-editor-react__panel-stack">
        {node.businessData.dataBindings.length === 0 ? <HelperText>{msg.empty}</HelperText> : null}
        {node.businessData.dataBindings.map((binding) => (
          <DataBindingCard
            key={binding.id}
            nodeId={node.id}
            deviceId={effectiveDeviceId}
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
