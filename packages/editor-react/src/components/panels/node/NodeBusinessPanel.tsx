import {
  getNodeDeviceBinding,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { DataBindingsPanel } from "./DataBindingsPanel";
import { DeviceBindingSection } from "./DeviceBindingSection";

export type NodeBusinessPanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function NodeBusinessPanel({ node, editable, messages }: NodeBusinessPanelProps) {
  const snapshot = useEditorSnapshot();
  const nodeBinding = getNodeDeviceBinding(snapshot.document, node.id);
  const effectiveDeviceId = nodeBinding?.deviceId ?? "";
  return (
    <section className="ek-editor-react__panel-stack">
      <DeviceBindingSection node={node} editable={editable} messages={messages} />
      <DataBindingsPanel
        key={`${node.id}:${effectiveDeviceId}:${nodeBinding?.connectionId ?? ""}`}
        node={node}
        editable={editable}
        messages={messages}
      />
    </section>
  );
}
