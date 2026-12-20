import type { ReactNode } from "react";
import { MotionNavigation } from "./RotationDrawer";
import { useContext, useEffect, useState } from "react";
import { useEditorSnapshot } from "../hooks/useEditorController";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import type { ReactEditorMessages } from "../i18n/messages";
import type {
  SelectedBindingTarget,
  ConnectionPortCatalog,
  ConnectionPortEditTarget,
} from "@ek-aiot/2d-editor-core";
import {
  CanvasSettingsPanel,
  type CanvasUnderlayPanelControls,
} from "./panels/CanvasSettingsPanel";
import { NodePropertiesPanel } from "./panels/NodePropertiesPanel";

export type RightSidebarProps = {
  selectedBinding?: SelectedBindingTarget;
  extension?: ReactNode;
  editable: boolean;
  messages: ReactEditorMessages;
  connectionPortCatalog?: ConnectionPortCatalog;
  connectionPortEditTarget?: ConnectionPortEditTarget | null;
  onConnectionPortEditTargetChange?: (target: ConnectionPortEditTarget | null) => void;
  underlayControls?: CanvasUnderlayPanelControls | null;
};

export function RightSidebar({
  selectedBinding,
  extension,
  editable,
  messages,
  connectionPortCatalog,
  connectionPortEditTarget,
  onConnectionPortEditTargetChange,
  underlayControls,
}: RightSidebarProps) {
  const snapshot = useEditorSnapshot();
  const selectionKey = JSON.stringify(snapshot.selectedNodeIds);
  const hasSelection = snapshot.selectedNodeIds.length > 0;
  const [activeTab, setActiveTab] = useState(hasSelection ? "selection" : "canvas");
  useEffect(() => {
    setActiveTab(hasSelection ? "selection" : "canvas");
  }, [selectionKey, hasSelection]);
  const request = useContext(MotionNavigation)?.request;
  useEffect(() => {
    if (selectedBinding || request) setActiveTab("selection");
  }, [selectedBinding, request]);
  return (
    <aside className="ek-properties-sidebar" aria-label={messages.sidebar.title}>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="ek-properties-tabs">
        <TabsList aria-label={messages.sidebar.title}>
          <TabsTrigger value="canvas">{messages.canvasSettings.title}</TabsTrigger>
          <TabsTrigger value="selection">{messages.sidebar.title}</TabsTrigger>
        </TabsList>
        <TabsContent value="canvas" className="ek-properties-content">
          <CanvasSettingsPanel
            editable={editable}
            messages={messages}
            underlayControls={underlayControls}
          />
        </TabsContent>
        <TabsContent
          value="selection"
          forceMount={hasSelection || undefined}
          hidden={activeTab !== "selection"}
          className="ek-properties-content"
        >
          <NodePropertiesPanel
            selectedBinding={selectedBinding}
            editable={editable}
            messages={messages}
            connectionPortCatalog={connectionPortCatalog}
            connectionPortEditTarget={connectionPortEditTarget}
            onConnectionPortEditTargetChange={onConnectionPortEditTargetChange}
          />
        </TabsContent>
      </Tabs>
      {extension != null ? (
        <div
          className="ek-shell-properties-extension"
          onKeyDown={(event) => event.stopPropagation()}
        >
          {extension}
        </div>
      ) : null}
    </aside>
  );
}
