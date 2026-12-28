import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GitBranch, Layers, Package, Puzzle } from "lucide-react";
import {
  getMaterialAssetTabs,
  type BitmapLayer,
  type DeepReadonly,
  type DocumentCommand,
  type FrameAsset,
  type MaterialAssetTabId,
  type MaterialItem,
  type MaterialPublisher,
  type NodeInstance,
  type SvgPartChange,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorLocale, ReactEditorMessages } from "../../../i18n/messages";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import { ShellPortalProvider } from "../../ui/portal";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ui/tabs";
import { BitmapAndFrameEditorTab } from "./BitmapAndFrameEditorTab";
import { MaterialVersionEditorTab } from "./MaterialVersionEditorTab";
import { SvgPartEditorTab } from "./SvgPartEditorTab";

export interface MotionAssetResourceDialogProps {
  open: boolean;
  node: DeepReadonly<NodeInstance> | undefined;
  nodes: readonly DeepReadonly<NodeInstance>[];
  materials: readonly DeepReadonly<MaterialItem>[];
  publisher?: MaterialPublisher;
  editable: boolean;
  locale: ReactEditorLocale;
  messages: ReactEditorMessages;
  initialTab?: MaterialAssetTabId;
  onOpenChange: (open: boolean) => void;
  onSaveSvgPart: (nodeId: string, part: SvgPartChange) => void;
  onSaveBitmapLayers: (nodeId: string, layers: BitmapLayer[] | null) => void;
  onSaveFrameAsset: (nodeId: string, asset: FrameAsset | null) => void;
  onExecuteCommand: (command: DocumentCommand) => void;
}

export function MotionAssetResourceDialog({
  open,
  node,
  nodes,
  materials,
  publisher,
  editable,
  locale,
  messages,
  initialTab,
  onOpenChange,
  onSaveSvgPart,
  onSaveBitmapLayers,
  onSaveFrameAsset,
  onExecuteCommand,
}: MotionAssetResourceDialogProps) {
  const ma = messages.motionAssets;
  const [dialogPortalEl, setDialogPortalEl] = useState<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<MaterialAssetTabId>("version");
  const [expiredToastVisible, setExpiredToastVisible] = useState(false);

  const svgPartDirtyRef = useRef(false);
  const wasOpenRef = useRef(false);
  const prevNodeIdRef = useRef<string | undefined>(node?.id);
  const prevEditableRef = useRef(editable);
  const expiredTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const availableTabs = useMemo<MaterialAssetTabId[]>(
    () => (node ? getMaterialAssetTabs(node, materials) : []),
    [node, materials],
  );

  const sourceMaterial = useMemo(
    () => (node ? materials.find((item) => item.type === node.type) : undefined),
    [node, materials],
  );

  const showExpiredToast = useCallback(() => {
    setExpiredToastVisible(true);
    if (expiredTimerRef.current) clearTimeout(expiredTimerRef.current);
    expiredTimerRef.current = setTimeout(() => {
      setExpiredToastVisible(false);
    }, 4000);
  }, []);

  useEffect(
    () => () => {
      if (expiredTimerRef.current) clearTimeout(expiredTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open) {
      svgPartDirtyRef.current = false;
      return;
    }
    if (availableTabs.length === 0) {
      onOpenChange(false);
      return;
    }
    if (!wasOpen) {
      setActiveTab(
        initialTab && availableTabs.includes(initialTab) ? initialTab : availableTabs[0]!,
      );
    } else if (!availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]!);
    }
  }, [open, initialTab, availableTabs, activeTab, onOpenChange]);

  useEffect(() => {
    const prevNodeId = prevNodeIdRef.current;
    const prevEditable = prevEditableRef.current;
    prevNodeIdRef.current = node?.id;
    prevEditableRef.current = editable;
    if (!open) return;
    if (!node?.id || !editable || (prevNodeId && prevNodeId !== node.id)) {
      if (svgPartDirtyRef.current && (prevEditable || prevNodeId)) {
        showExpiredToast();
      }
      svgPartDirtyRef.current = false;
      onOpenChange(false);
    }
  }, [open, node?.id, editable, onOpenChange, showExpiredToast]);

  const handleSvgPartDirtyChange = useCallback((dirty: boolean) => {
    svgPartDirtyRef.current = dirty;
  }, []);

  return (
    <>
      <Dialog open={open && Boolean(node)} onOpenChange={onOpenChange}>
        <DialogContent
          className="ek-asset-dialog"
          data-testid="motion-material-assets-dialog"
          closeLabel={ma.importCancel}
          onKeyDown={(event) => {
            if (event.key !== "Escape") event.stopPropagation();
          }}
        >
          <ShellPortalProvider container={dialogPortalEl}>
            <div className="ek-asset-dialog-header">
              <DialogHeader className="p-0">
                <DialogTitle className="flex items-center gap-2">
                  <Package className="size-4" aria-hidden="true" />
                  <span>{ma.dialogTitle}</span>
                  {node?.name ? (
                    <span className="text-xs font-normal opacity-75 truncate">· {node.name}</span>
                  ) : null}
                </DialogTitle>
                <DialogDescription>{ma.dialogDescription}</DialogDescription>
              </DialogHeader>
            </div>

            {node && availableTabs.length > 0 ? (
              <Tabs
                value={activeTab}
                className="ek-asset-tabs"
                onValueChange={(value) => setActiveTab(value as MaterialAssetTabId)}
              >
                <div className="ek-asset-tablist-wrap">
                  <TabsList aria-label={ma.dialogTitle}>
                    {availableTabs.includes("svg-part") ? (
                      <TabsTrigger
                        value="svg-part"
                        data-testid="asset-tab-svg-part"
                        onClick={() => setActiveTab("svg-part")}
                      >
                        <Puzzle className="size-3.5 mr-1" aria-hidden="true" />
                        <span>{ma.tabSvgPart}</span>
                      </TabsTrigger>
                    ) : null}
                    {availableTabs.includes("bitmap-frame") ? (
                      <TabsTrigger
                        value="bitmap-frame"
                        data-testid="asset-tab-bitmap-frame"
                        onClick={() => setActiveTab("bitmap-frame")}
                      >
                        <Layers className="size-3.5 mr-1" aria-hidden="true" />
                        <span>{ma.tabBitmapFrame}</span>
                      </TabsTrigger>
                    ) : null}
                    {availableTabs.includes("version") ? (
                      <TabsTrigger
                        value="version"
                        data-testid="asset-tab-version"
                        onClick={() => setActiveTab("version")}
                      >
                        <GitBranch className="size-3.5 mr-1" aria-hidden="true" />
                        <span>{ma.tabVersion}</span>
                      </TabsTrigger>
                    ) : null}
                  </TabsList>
                </div>

                {availableTabs.includes("svg-part") ? (
                  <TabsContent value="svg-part" className="ek-asset-tab-content">
                    <SvgPartEditorTab
                      node={node}
                      material={sourceMaterial}
                      editable={editable}
                      messages={messages}
                      onDirtyChange={handleSvgPartDirtyChange}
                      onSave={(part) => onSaveSvgPart(node.id, part)}
                      onClose={() => onOpenChange(false)}
                    />
                  </TabsContent>
                ) : null}

                {availableTabs.includes("bitmap-frame") ? (
                  <TabsContent value="bitmap-frame" className="ek-asset-tab-content">
                    <BitmapAndFrameEditorTab
                      node={node}
                      materials={materials}
                      editable={editable}
                      locale={locale}
                      messages={messages}
                      onSaveLayers={(layers) => onSaveBitmapLayers(node.id, layers)}
                      onSaveFrames={(asset) => onSaveFrameAsset(node.id, asset)}
                    />
                  </TabsContent>
                ) : null}

                {availableTabs.includes("version") ? (
                  <TabsContent value="version" className="ek-asset-tab-content">
                    <MaterialVersionEditorTab
                      node={node}
                      nodes={nodes}
                      materials={materials}
                      publisher={publisher}
                      editable={editable}
                      messages={messages}
                      onExecuteCommand={onExecuteCommand}
                    />
                  </TabsContent>
                ) : null}
              </Tabs>
            ) : null}
          </ShellPortalProvider>
          <div ref={setDialogPortalEl} />
        </DialogContent>
      </Dialog>

      {expiredToastVisible ? (
        <div
          role="alert"
          className="ek-asset-expired-toast"
          data-testid="asset-draft-expired-toast"
        >
          {ma.expiredNotice}
        </div>
      ) : null}
    </>
  );
}
