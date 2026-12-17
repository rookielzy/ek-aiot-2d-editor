import {
  getNodeDeviceBinding,
  type ConnectionPortEditTarget,
  type ConnectionPortCatalog,
  type DeepReadonly,
  type MaterialRenderType,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { DataBindingsPanel } from "./DataBindingsPanel";
import { DeviceBindingForm } from "./DeviceBindingForm";
import { PanelSectionTitle } from "../panelShared";
import { ConnectionPortsPanel } from "./ConnectionPortsPanel";

export type NodeBusinessPanelProps = {
  node: DeepReadonly<NodeInstance>;
  renderType: MaterialRenderType | null;
  editable: boolean;
  messages: ReactEditorMessages;
  connectionPortCatalog?: ConnectionPortCatalog;
  connectionPortEditTarget: ConnectionPortEditTarget | null;
  onConnectionPortEditTargetChange: (target: ConnectionPortEditTarget | null) => void;
};

export function NodeBusinessPanel({
  node,
  editable,
  messages,
  connectionPortCatalog,
  connectionPortEditTarget,
  onConnectionPortEditTargetChange,
}: NodeBusinessPanelProps) {
  const snapshot = useEditorSnapshot();
  const nodeBinding = getNodeDeviceBinding(snapshot.document, node.id);
  const effectiveDeviceId = nodeBinding?.deviceId ?? "";
  return (
    <section className="ek-editor-react__panel-stack">
      <PanelSectionTitle>{messages.nodeBusiness.title}</PanelSectionTitle>
      <ConnectionPortsPanel
        node={node}
        editable={editable}
        messages={messages}
        connectionPortCatalog={connectionPortCatalog}
        editTarget={connectionPortEditTarget}
        onEditTargetChange={onConnectionPortEditTargetChange}
      />
      <DeviceBindingForm node={node} editable={editable} messages={messages} />
      <DataBindingsPanel
        key={`${node.id}:${effectiveDeviceId}:${nodeBinding?.connectionId ?? ""}`}
        node={node}
        editable={editable}
        messages={messages}
      />
    </section>
  );
}
