import type { ReactNode } from "react";
import { CanvasSettingsNavigationContext } from "./canvasSettingsNavigation";
import { MotionNavigation } from "../motionNavigation";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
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
  const [pendingFocusPurposeNonce, setPendingFocusPurposeNonce] = useState(0);
  useEffect(() => {
    setActiveTab(hasSelection ? "selection" : "canvas");
  }, [selectionKey, hasSelection]);
  const nav = useContext(MotionNavigation);
  const canvasNav = useContext(CanvasSettingsNavigationContext);
  const request = nav?.request;
  const canvasSettingsRequest = canvasNav?.request ?? 0;

  const focusCanvasPurpose = useCallback(() => {
    setActiveTab("canvas");
    setPendingFocusPurposeNonce((nonce) => nonce + 1);
  }, []);

  const clearPendingFocusPurpose = useCallback(() => {
    setPendingFocusPurposeNonce(0);
  }, []);

  useEffect(() => {
    if (selectedBinding || request) setActiveTab("selection");
  }, [selectedBinding, request]);
  useEffect(() => {
    if (canvasSettingsRequest > 0) {
      focusCanvasPurpose();
    }
  }, [canvasSettingsRequest, focusCanvasPurpose]);

  const fallbackCanvasNav = useMemo(
    () =>
      canvasNav
        ? null
        : {
            request: pendingFocusPurposeNonce,
            openCanvasSettings: focusCanvasPurpose,
          },
    [canvasNav, pendingFocusPurposeNonce, focusCanvasPurpose],
  );

  const body = (
    <aside className="ek-properties-sidebar" aria-label={messages.sidebar.title}>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="ek-properties-tabs">
        <TabsList aria-label={messages.sidebar.title}>
          <TabsTrigger value="canvas" onClick={() => setActiveTab("canvas")}>
            {messages.canvasSettings.title}
          </TabsTrigger>
          <TabsTrigger value="selection" onClick={() => setActiveTab("selection")}>
            {messages.sidebar.title}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="canvas" className="ek-properties-content">
          <CanvasSettingsPanel
            editable={editable}
            messages={messages}
            underlayControls={underlayControls}
            focusPurposeNonce={pendingFocusPurposeNonce}
            onFocusPurposeHandled={clearPendingFocusPurpose}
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

  return fallbackCanvasNav ? (
    <CanvasSettingsNavigationContext.Provider value={fallbackCanvasNav}>
      {body}
    </CanvasSettingsNavigationContext.Provider>
  ) : (
    body
  );
}
