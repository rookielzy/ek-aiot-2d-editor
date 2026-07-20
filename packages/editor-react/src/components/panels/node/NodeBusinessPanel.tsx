import type { DeepReadonly, MaterialRenderType, NodeInstance } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { DataBindingsPanel } from "./DataBindingsPanel";
import { DeviceBindingForm } from "./DeviceBindingForm";
import { NodeRuntimeRulesPanel } from "./NodeRuntimeRulesPanel";
import { PanelSectionTitle } from "../panelShared";

export type NodeBusinessPanelProps = {
  node: DeepReadonly<NodeInstance>;
  renderType: MaterialRenderType | null;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function NodeBusinessPanel({
  node,
  renderType,
  editable,
  messages,
}: NodeBusinessPanelProps) {
  return (
    <section className="ek-editor-react__panel-stack">
      <PanelSectionTitle>{messages.nodeBusiness.title}</PanelSectionTitle>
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
