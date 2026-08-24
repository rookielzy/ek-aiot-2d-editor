import type { ReactEditorMessages } from "../i18n/messages";
import type { ConnectionPortCatalog, ConnectionPortEditTarget } from "@ek-aiot/2d-editor-core";
import { CanvasSettingsPanel } from "./panels/CanvasSettingsPanel";
import { NodePropertiesPanel } from "./panels/NodePropertiesPanel";

export type RightSidebarProps = {
  editable: boolean;
  messages: ReactEditorMessages;
  connectionPortCatalog?: ConnectionPortCatalog;
  connectionPortEditTarget?: ConnectionPortEditTarget | null;
  onConnectionPortEditTargetChange?: (target: ConnectionPortEditTarget | null) => void;
};

export function RightSidebar({
  editable,
  messages,
  connectionPortCatalog,
  connectionPortEditTarget,
  onConnectionPortEditTargetChange,
}: RightSidebarProps) {
  return (
    <aside className="ek-editor-react__right-sidebar" aria-label={messages.sidebar.title}>
      <CanvasSettingsPanel editable={editable} messages={messages} />
      <NodePropertiesPanel
        editable={editable}
        messages={messages}
        connectionPortCatalog={connectionPortCatalog}
        connectionPortEditTarget={connectionPortEditTarget}
        onConnectionPortEditTargetChange={onConnectionPortEditTargetChange}
      />
    </aside>
  );
}
