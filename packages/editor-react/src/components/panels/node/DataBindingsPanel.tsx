import {
  discoverDeviceRealtimeProperties,
  getNodeDeviceBinding,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../hooks/useDataSourcesService";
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
  const deviceBound = Boolean(nodeBinding);
  const effectiveDeviceId = nodeBinding?.deviceId ?? "";
  const enabled = editable && deviceBound;
  const { service } = useDataSourcesContext();
  const connection =
    enabled && nodeBinding && node.businessData.dataBindings.length
      ? snapshot.document.dataSources.connections[nodeBinding.connectionId]
      : undefined;
  const realtime = useDeviceEndpoint(service, connection, "deviceRealtime");
  const device =
    realtime?.ok && realtime.records.find((item) => item.deviceId === effectiveDeviceId);
  const fields = device ? discoverDeviceRealtimeProperties(device) : [];

  return (
    <section className="ek-property-group ek-editor-react__panel-stack" aria-label={msg.title}>
      <div className="ek-binding-heading">
        <FieldLabel>{msg.title}</FieldLabel>
        <Button
          type="button"
          size="sm"
          disabled={!enabled}
          onClick={() => {
            if (!enabled) return;
            controller.actions.addNodeDataBinding({
              nodeId: node.id,
              propertyName: messages.defaults.newBindingName,
            });
          }}
        >
          {msg.add}
        </Button>
      </div>

      {!deviceBound ? <HelperText>{msg.bindDeviceFirst}</HelperText> : null}
      {deviceBound && !editable ? <HelperText>{msg.readonly}</HelperText> : null}

      <div className="ek-editor-react__panel-stack">
        {node.businessData.dataBindings.length === 0 ? <HelperText>{msg.empty}</HelperText> : null}
        {node.businessData.dataBindings.map((binding) => (
          <DataBindingCard
            key={binding.id}
            nodeId={node.id}
            fields={fields}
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
