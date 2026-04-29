import type { ReactEditorMessages } from "../i18n/messages";
import { CanvasSettingsPanel } from "./panels/CanvasSettingsPanel";
import { NodePropertiesPanel } from "./panels/NodePropertiesPanel";

export type RightSidebarProps = {
  editable: boolean;
  messages: ReactEditorMessages;
};

export function RightSidebar({ editable, messages }: RightSidebarProps) {
  return (
    <aside className="ek-editor-react__right-sidebar" aria-label={messages.sidebar.title}>
      <CanvasSettingsPanel editable={editable} messages={messages} />
      <NodePropertiesPanel editable={editable} messages={messages} />
    </aside>
  );
}
