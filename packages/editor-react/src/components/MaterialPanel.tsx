import {
  editableSvg,
  hasMaterialMotionAssets,
  inspectSvgPartRepairStatus,
  motionAvailable,
  type MaterialAssetTabId,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { FileUp, Package, Puzzle } from "lucide-react";
import {
  useEffect,
  useRef,
  useId,
  useMemo,
  useState,
  type DragEvent,
  type MouseEvent,
} from "react";

import { Button } from "./ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { useMotionNavigation } from "../motionNavigation";
import { setMaterialDragPayload } from "../utils/materialDnd";
import { MotionAssetResourceDialog } from "./motion/assets/MotionAssetResourceDialog";
import { SvgImportDialog } from "./motion/assets/SvgImportDialog";

export type MaterialPanelProps = {
  english?: boolean;
  onMaterialImport?: (item: MaterialItem) => void;
  onMotion?: (id: string) => void;
  nodeDeviceLabels?: Readonly<Record<string, string>>;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function MaterialPanel({
  onMotion,
  onMaterialImport,
  editable,
  messages,
  nodeDeviceLabels,
}: MaterialPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const nav = useMotionNavigation();
  const materialMessages = messages.materials;
  const ma = messages.motionAssets;
  const [activeTab, setActiveTab] = useState<"materials" | "layers">("materials");
  const [layerSearch, setLayerSearch] = useState("");
  const layerListRef = useRef<HTMLDivElement>(null);
  const [materialSearch, setMaterialSearch] = useState("");
  const [svgImportOpen, setSvgImportOpen] = useState(false);
  const [assetsDialogOpen, setAssetsDialogOpen] = useState(false);
  const [assetsInitialTab, setAssetsInitialTab] = useState<MaterialAssetTabId | undefined>(
    undefined,
  );

  const selected = snapshot.singleSelectedNode;
  const selectedMaterial = useMemo(
    () => (selected ? snapshot.materials.find((item) => item.type === selected.type) : undefined),
    [selected, snapshot.materials],
  );
  const selectedHasAssets = useMemo(
    () => Boolean(selected && hasMaterialMotionAssets(selected, snapshot.materials)),
    [selected, snapshot.materials],
  );
  const selectedEditableSvg = useMemo(
    () => Boolean(editableSvg(selectedMaterial)),
    [selectedMaterial],
  );
  const selectedSvgRepairStatus = useMemo(
    () =>
      selected && selectedEditableSvg
        ? inspectSvgPartRepairStatus(selected, selectedMaterial)
        : null,
    [selected, selectedEditableSvg, selectedMaterial],
  );

  const assetTriggerLabel = selected
    ? (() => {
        const prefix = selectedSvgRepairStatus?.repairNeeded
          ? ma.repairSvgPartTrigger
          : selectedEditableSvg
            ? ma.editSvgPartTrigger
            : ma.openAssetsTrigger;
        return selected.name ? `${prefix} · ${selected.name}` : prefix;
      })()
    : "";

  function openMaterialAssets(): void {
    if (!editable || !selected) return;
    setAssetsInitialTab(selectedEditableSvg ? "svg-part" : undefined);
    setAssetsDialogOpen(true);
  }

  function handleSvgImported(item: MaterialItem): void {
    if (!editable) return;
    setMaterialSearch("");
    controller.setMaterials([item, ...controller.getSnapshot().materials]);
    onMaterialImport?.(item);
  }

  function handleSvgPlace(input: {
    materialType: string;
    dropWorld: { x: number; y: number };
  }): void {
    if (!editable) return;
    controller.actions.addNodeFromMaterial(input);
  }
  const filteredMaterials = snapshot.materials.filter((material) =>
    material.name.toLocaleLowerCase().includes(materialSearch.trim().toLocaleLowerCase()),
  );
  const instanceId = useId().replaceAll(":", "");
  const materialsTabId = `ek-materials-tab-${instanceId}`;
  const layersTabId = `ek-layers-tab-${instanceId}`;
  const materialsPanelId = `ek-materials-panel-${instanceId}`;
  const layersPanelId = `ek-layers-panel-${instanceId}`;
  const layerNodes = useMemo(
    () =>
      snapshot.document.nodes
        .map((node, index) => ({ node, index }))
        .sort(
          (left, right) =>
            right.node.visual.zIndex - left.node.visual.zIndex || left.index - right.index,
        )
        .map(({ node }) => node),
    [snapshot.document.nodes],
  );

  const filteredLayerNodes = layerNodes.filter((node) =>
    node.name.toLocaleLowerCase().includes(layerSearch.trim().toLocaleLowerCase()),
  );
  useEffect(() => {
    if (activeTab !== "layers" || snapshot.selectedNodeIds.length !== 1) return;
    const selected = [
      ...(layerListRef.current?.querySelectorAll<HTMLElement>("[data-node-id]") ?? []),
    ].find((element) => element.dataset.nodeId === snapshot.selectedNodeIds[0]);
    selected?.scrollIntoView?.({ block: "nearest" });
  }, [activeTab, snapshot.selectedNodeIds, layerSearch]);

  function resolveNodeTypeName(nodeType: string): string {
    const material = snapshot.materials.find((item) => item.type === nodeType);
    if (material) return material.name;
    if (nodeType === "pipe_path") return materialMessages.pipe ?? "管道";
    if (nodeType === "connection_route") {
      return materialMessages.connectionRoute ?? "连接路径";
    }
    return materialMessages.unknownType ?? "未知类型";
  }

  function resolveNodeName(name: string): string {
    return name.trim() || materialMessages.unnamedObject || "未命名对象";
  }

  function onLayerClick(nodeId: string, event: MouseEvent<HTMLButtonElement>): void {
    if (!editable) return;
    if (!event.shiftKey) {
      controller.actions.setSelectedNodeIds([nodeId]);
      return;
    }
    const selectedIds = [...snapshot.selectedNodeIds];
    const selectedIndex = selectedIds.indexOf(nodeId);
    if (selectedIndex >= 0) selectedIds.splice(selectedIndex, 1);
    else selectedIds.push(nodeId);
    controller.actions.setSelectedNodeIds(selectedIds);
  }

  function onMaterialDragStart(materialType: string, event: DragEvent<HTMLDivElement>): void {
    if (!editable) return;
    const dataTransfer = event.dataTransfer;
    if (!dataTransfer) return;
    setMaterialDragPayload({ dataTransfer, materialType });
  }

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setActiveTab(value as "materials" | "layers")}
      asChild
    >
      <aside
        className="ek-editor-react__material-panel ek-resource-panel"
        aria-label={materialMessages.title}
      >
        <TabsList aria-label={materialMessages.title}>
          <TabsTrigger
            value="materials"
            tabIndex={activeTab === "materials" ? 0 : -1}
            onClick={() => setActiveTab("materials")}
            id={materialsTabId}
            aria-controls={materialsPanelId}
          >
            {materialMessages.title}
          </TabsTrigger>
          <TabsTrigger
            value="layers"
            tabIndex={activeTab === "layers" ? 0 : -1}
            onClick={() => setActiveTab("layers")}
            id={layersTabId}
            aria-controls={layersPanelId}
          >
            {materialMessages.layersTitle}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="materials" forceMount asChild>
          <div
            hidden={activeTab !== "materials"}
            id={materialsPanelId}
            className="ek-resource-content"
            role="tabpanel"
            aria-labelledby={materialsTabId}
          >
            <div className="ek-resource-search">
              <input
                type="search"
                aria-label={materialMessages.materialSearchPlaceholder ?? "搜索物料"}
                placeholder={materialMessages.materialSearchPlaceholder ?? "搜索物料"}
                value={materialSearch}
                onChange={(event) => setMaterialSearch(event.target.value)}
              />
            </div>
            <div className="ek-editor-react__material-list ek-resource-list">
              {editable ? (
                <div className="ek-resource-asset-actions">
                  {activeTab === "materials" && selectedHasAssets ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="ek-resource-asset-btn"
                      name={selectedEditableSvg ? "editSvgPart" : undefined}
                      data-testid="material-panel-assets-trigger"
                      onClick={openMaterialAssets}
                    >
                      {selectedEditableSvg ? (
                        <Puzzle className="size-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Package className="size-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{assetTriggerLabel}</span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ek-resource-asset-btn"
                    name="svgImport"
                    data-testid="svg-import-trigger"
                    onClick={() => setSvgImportOpen(true)}
                  >
                    <FileUp className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{ma.importSvgTrigger}</span>
                  </Button>
                </div>
              ) : null}
              <SvgImportDialog
                open={svgImportOpen}
                editable={editable}
                messages={messages}
                onOpenChange={setSvgImportOpen}
                onImported={handleSvgImported}
                onPlace={handleSvgPlace}
              />
              <MotionAssetResourceDialog
                open={assetsDialogOpen}
                node={selected ?? undefined}
                nodes={snapshot.document.nodes}
                materials={snapshot.materials}
                publisher={nav?.publisher}
                editable={editable}
                messages={messages}
                initialTab={assetsInitialTab}
                onOpenChange={setAssetsDialogOpen}
                onSaveSvgPart={(id, part) => editable && controller.actions.setSvgPart(id, part)}
                onSaveBitmapLayers={(id, layers) =>
                  editable && controller.actions.setBitmapLayers(id, layers)
                }
                onSaveFrameAsset={(id, asset) =>
                  editable && controller.actions.setFrameAsset(id, asset)
                }
                onExecuteCommand={(command) => editable && controller.actions.execute(command)}
              />
              {filteredMaterials.length === 0 ? (
                <div role="status" className="ek-editor-react__layer-empty">
                  {snapshot.materials.length === 0
                    ? (materialMessages.materialEmpty ?? "暂无可用物料")
                    : (materialMessages.materialNoResults ?? "没有匹配的物料")}
                </div>
              ) : null}
              {filteredMaterials.map((material) => (
                <div
                  key={material.type}
                  className="ek-editor-react__material-card ek-resource-material"
                  draggable={editable}
                  aria-disabled={!editable}
                  aria-label={material.name}
                  onDragStart={(event) => onMaterialDragStart(material.type, event)}
                >
                  {material.thumbnail ? (
                    <img
                      className="ek-editor-react__material-thumb"
                      src={material.thumbnail}
                      alt={material.name}
                      draggable={false}
                    />
                  ) : null}
                  <span className="ek-editor-react__material-name">{material.name}</span>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>
        <TabsContent value="layers" asChild>
          <div
            className="ek-resource-content"
            id={layersPanelId}
            role="tabpanel"
            aria-labelledby={layersTabId}
          >
            <div className="ek-resource-search">
              <input
                type="search"
                aria-label={materialMessages.layerSearchPlaceholder ?? "搜索画布对象"}
                placeholder={materialMessages.layerSearchPlaceholder ?? "搜索画布对象"}
                value={layerSearch}
                onChange={(event) => setLayerSearch(event.target.value)}
              />
            </div>
            <div
              ref={layerListRef}
              className="ek-editor-react__layer-list ek-resource-list"
              role="listbox"
              aria-label={materialMessages.layersTitle ?? "图层"}
              aria-multiselectable="true"
            >
              {editable && activeTab === "layers" && selectedHasAssets ? (
                <div className="ek-resource-asset-actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ek-resource-asset-btn"
                    name={selectedEditableSvg ? "editSvgPart" : undefined}
                    data-testid="material-panel-assets-trigger"
                    onClick={openMaterialAssets}
                  >
                    {selectedEditableSvg ? (
                      <Puzzle className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Package className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{assetTriggerLabel}</span>
                  </Button>
                </div>
              ) : null}
              {filteredLayerNodes.length === 0 ? (
                <div className="ek-editor-react__layer-empty">
                  {layerNodes.length === 0
                    ? (materialMessages.layerEmpty ?? "画布中暂无对象")
                    : (materialMessages.layerNoResults ?? "没有匹配的画布对象")}
                </div>
              ) : (
                filteredLayerNodes.map((node) => {
                  const material = snapshot.materials.find((item) => item.type === node.type);
                  const deviceLabel =
                    nodeDeviceLabels &&
                    Object.prototype.hasOwnProperty.call(nodeDeviceLabels, node.id)
                      ? nodeDeviceLabels[node.id]
                      : undefined;
                  const selected = snapshot.selectedNodeIds.includes(node.id);
                  return (
                    <div key={node.id} className="ek-motion-layer">
                      <button
                        type="button"
                        role="option"
                        data-testid="layer-item"
                        data-node-id={node.id}
                        className="ek-editor-react__layer-item ek-resource-layer"
                        aria-selected={selected}
                        disabled={!editable}
                        onClick={(event) => onLayerClick(node.id, event)}
                      >
                        {material?.thumbnail ? (
                          <img
                            className="ek-editor-react__layer-thumb"
                            src={material.thumbnail}
                            alt={resolveNodeTypeName(node.type)}
                            draggable={false}
                          />
                        ) : (
                          <span className="ek-editor-react__layer-glyph" aria-hidden="true">
                            ◇
                          </span>
                        )}
                        <span className="ek-editor-react__layer-labels">
                          <span className="ek-editor-react__layer-name">
                            {resolveNodeName(node.name)}
                          </span>
                          <span className="ek-editor-react__layer-type">
                            {resolveNodeTypeName(node.type)}
                          </span>
                          {deviceLabel ? (
                            <span className="ek-layer-device" title={deviceLabel}>
                              <svg
                                aria-hidden="true"
                                width="13"
                                height="13"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                              >
                                <path d="M9 17H7a5 5 0 1 1 0-10h2m6 0h2a5 5 0 1 1 0 10h-2M8 12h8" />
                              </svg>
                              <span className="ek-shell-sr-only">
                                {messages.deviceBinding.bound}{" "}
                              </span>
                              <span>{deviceLabel}</span>
                            </span>
                          ) : null}
                        </span>
                        {!node.visual.visible ? (
                          <span
                            className="ek-editor-react__layer-hidden"
                            aria-label={materialMessages.hiddenObject ?? "已隐藏"}
                          >
                            ◌
                          </span>
                        ) : null}
                      </button>
                      {onMotion && motionAvailable(node.type, snapshot.materials) && (
                        <button
                          type="button"
                          name={"layerMotion-" + node.id}
                          aria-label={messages.sidebar.motionTab + " · " + node.name}
                          onClick={() => onMotion(node.id)}
                        >
                          {messages.sidebar.motionTab}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </TabsContent>
      </aside>
    </Tabs>
  );
}
