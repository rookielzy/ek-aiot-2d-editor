import type {
  ConnectionPortEditTarget,
  DeepReadonly,
  MaterialRenderType,
  NodeInstance,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { DataBindingsPanel } from "./DataBindingsPanel";
import { DeviceBindingForm } from "./DeviceBindingForm";
import { NodeRuntimeRulesPanel } from "./NodeRuntimeRulesPanel";
import { PanelSectionTitle } from "../panelShared";
import { ConnectionPortsPanel } from "./ConnectionPortsPanel";

export type NodeBusinessPanelProps = {
  node: DeepReadonly<NodeInstance>;
  renderType: MaterialRenderType | null;
  editable: boolean;
  messages: ReactEditorMessages;
  connectionPortEditTarget: ConnectionPortEditTarget | null;
  onConnectionPortEditTargetChange: (target: ConnectionPortEditTarget | null) => void;
};

export function NodeBusinessPanel({
  node,
  renderType,
  editable,
  messages,
  connectionPortEditTarget,
  onConnectionPortEditTargetChange,
}: NodeBusinessPanelProps) {
  return (
    <section className="ek-editor-react__panel-stack">
      <PanelSectionTitle>{messages.nodeBusiness.title}</PanelSectionTitle>
      <ConnectionPortsPanel
        node={node}
        editable={editable}
        messages={messages}
        editTarget={connectionPortEditTarget}
        onEditTargetChange={onConnectionPortEditTargetChange}
      />
      <DeviceBindingForm node={node} editable={editable} messages={messages} />
      <NodeRuntimeRulesPanel
        node={node}
        renderType={renderType}
        editable={editable}
        messages={messages}
      />
      <DataBindingsPanel node={node} editable={editable} messages={messages} />
    </section>
  );
}
