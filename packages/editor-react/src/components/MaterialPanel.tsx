import {
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { setMaterialDragPayload } from "../utils/materialDnd";

export type MaterialPanelProps = {
  editable: boolean;
  messages: ReactEditorMessages;
};

export function MaterialPanel({ editable, messages }: MaterialPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const materialMessages = messages.materials;
  const [activeTab, setActiveTab] = useState<"materials" | "layers">("materials");
  const instanceId = useId().replaceAll(":", "");
  const materialsTabId = `ek-materials-tab-${instanceId}`;
  const layersTabId = `ek-layers-tab-${instanceId}`;
  const materialsPanelId = `ek-materials-panel-${instanceId}`;
  const layersPanelId = `ek-layers-panel-${instanceId}`;
  const materialsTabRef = useRef<HTMLButtonElement>(null);
  const layersTabRef = useRef<HTMLButtonElement>(null);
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

  function activateTab(tab: "materials" | "layers", focus: boolean): void {
    setActiveTab(tab);
    if (focus) {
      const target = tab === "materials" ? materialsTabRef.current : layersTabRef.current;
      target?.focus();
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    let nextTab: "materials" | "layers" | null = null;
    if (event.key === "Home") nextTab = "materials";
    else if (event.key === "End") nextTab = "layers";
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextTab = activeTab === "materials" ? "layers" : "materials";
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextTab = activeTab === "materials" ? "layers" : "materials";
    }
    if (!nextTab) return;
    event.preventDefault();
    activateTab(nextTab, true);
  }

  function onMaterialDragStart(materialType: string, event: DragEvent<HTMLDivElement>): void {
    if (!editable) return;
    const dataTransfer = event.dataTransfer;
    if (!dataTransfer) return;
    setMaterialDragPayload({ dataTransfer, materialType });
  }

  return (
    <aside className="ek-editor-react__material-panel" aria-label={materialMessages.title}>
      <div className="ek-editor-react__material-tabs" role="tablist">
        <button
          ref={materialsTabRef}
          id={materialsTabId}
          type="button"
          role="tab"
          className={activeTab === "materials" ? "ek-editor-react__material-tab--active" : ""}
          aria-selected={activeTab === "materials"}
          aria-controls={materialsPanelId}
          tabIndex={activeTab === "materials" ? 0 : -1}
          onClick={() => activateTab("materials", false)}
          onKeyDown={onTabKeyDown}
        >
          {materialMessages.title}
        </button>
        <button
          ref={layersTabRef}
          id={layersTabId}
          type="button"
          role="tab"
          className={activeTab === "layers" ? "ek-editor-react__material-tab--active" : ""}
          aria-selected={activeTab === "layers"}
          aria-controls={layersPanelId}
          tabIndex={activeTab === "layers" ? 0 : -1}
          onClick={() => activateTab("layers", false)}
          onKeyDown={onTabKeyDown}
        >
          {materialMessages.layersTitle ?? "图层"}
        </button>
      </div>

      {activeTab === "materials" ? (
        <div
          id={materialsPanelId}
          className="ek-editor-react__material-list"
          role="tabpanel"
          aria-labelledby={materialsTabId}
        >
          {snapshot.materials.map((material) => (
            <div
              key={material.type}
              className="ek-editor-react__material-card"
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
      ) : (
        <div id={layersPanelId} role="tabpanel" aria-labelledby={layersTabId}>
          <div
            className="ek-editor-react__layer-list"
            role="listbox"
            aria-label={materialMessages.layersTitle ?? "图层"}
            aria-multiselectable="true"
          >
            {layerNodes.length === 0 ? (
              <div className="ek-editor-react__layer-empty">
                {materialMessages.layerEmpty ?? "画布中暂无对象"}
              </div>
            ) : (
              layerNodes.map((node) => {
                const material = snapshot.materials.find((item) => item.type === node.type);
                const selected = snapshot.selectedNodeIds.includes(node.id);
                return (
                  <button
                    key={node.id}
                    type="button"
                    role="option"
                    data-testid="layer-item"
                    data-node-id={node.id}
                    className="ek-editor-react__layer-item"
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
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
