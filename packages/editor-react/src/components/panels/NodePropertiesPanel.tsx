import {
  fallbackRenderTypeForNodeType,
  requiresMaterialDefinition,
  type DeepReadonly,
  type ConnectionPortCatalog,
  type ConnectionPortEditTarget,
  type MaterialRenderType,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorSnapshot } from "../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../i18n/messages";
import { MultiSelectionPanel } from "./MultiSelectionPanel";
import { NodeAppearancePanel } from "./node/NodeAppearancePanel";
import { NodeBusinessPanel } from "./node/NodeBusinessPanel";
import { NodeGeometryPanel } from "./node/NodeGeometryPanel";
import { NodeIdentityPanel } from "./node/NodeIdentityPanel";
import { PipeStylePanel } from "./node/PipeStylePanel";
import { VisualConnectionPromotionPanel } from "./node/VisualConnectionPromotionPanel";
import { ConnectionRoutePanel } from "./node/ConnectionRoutePanel";
import { HelperText, PanelCard, PanelSectionTitle } from "./panelShared";

export type NodePropertiesPanelProps = {
  editable: boolean;
  messages: ReactEditorMessages;
  connectionPortCatalog?: ConnectionPortCatalog;
  connectionPortEditTarget?: ConnectionPortEditTarget | null;
  onConnectionPortEditTargetChange?: (target: ConnectionPortEditTarget | null) => void;
};

function resolveRenderType(
  node: DeepReadonly<NodeInstance>,
  materials: ReturnType<typeof useEditorSnapshot>["materials"],
): MaterialRenderType | null {
  const material = materials.find((item) => item.type === node.type);
  if (material) return material.defaultVisual.renderType;
  return fallbackRenderTypeForNodeType(node.type);
}

export function NodePropertiesPanel({
  editable,
  messages,
  connectionPortCatalog,
  connectionPortEditTarget = null,
  onConnectionPortEditTargetChange = () => undefined,
}: NodePropertiesPanelProps) {
  const snapshot = useEditorSnapshot();
  const msg = messages.sidebar;

  const selectedNode = snapshot.singleSelectedNode;
  const renderType = selectedNode ? resolveRenderType(selectedNode, snapshot.materials) : null;
  const showMissingMaterial =
    selectedNode &&
    selectedNode.type !== "connection_route" &&
    requiresMaterialDefinition(selectedNode.type) &&
    !snapshot.materials.some((item) => item.type === selectedNode.type);

  return (
    <section className="ek-editor-react__panel-section ek-editor-react__node-properties">
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>
      <div className="ek-editor-react__panel-stack">
        {snapshot.selectedNodeIds.length === 0 ? (
          <HelperText>{msg.emptySelection}</HelperText>
        ) : null}

        {snapshot.selectedNodeIds.length >= 2 ? (
          <MultiSelectionPanel editable={editable} messages={messages} />
        ) : null}

        {snapshot.selectedNodeIds.length === 1 && selectedNode ? (
          <>
            <NodeIdentityPanel node={selectedNode} editable={editable} messages={messages} />

            {showMissingMaterial ? (
              <PanelCard>
                <HelperText warning>{msg.missingMaterialTitle}</HelperText>
                <HelperText>{msg.missingMaterialBody}</HelperText>
                <HelperText warning>
                  {msg.missingMaterialTypePrefix}: {selectedNode.type}
                </HelperText>
                <HelperText>{msg.missingMaterialHint}</HelperText>
              </PanelCard>
            ) : null}

            {renderType === "pipe_path" ? (
              <PipeStylePanel node={selectedNode} editable={editable} messages={messages} />
            ) : null}

            {selectedNode.type === "pipe_path" ? (
              <VisualConnectionPromotionPanel
                key={selectedNode.id}
                node={selectedNode}
                editable={editable}
                messages={messages}
              />
            ) : null}

            {selectedNode.type === "connection_route" ? (
              <ConnectionRoutePanel
                key={selectedNode.id}
                node={selectedNode}
                editable={editable}
                messages={messages}
              />
            ) : null}

            {selectedNode.type !== "connection_route" ? (
              <>
                <NodeAppearancePanel
                  node={selectedNode}
                  renderType={renderType}
                  editable={editable}
                  messages={messages}
                />
                <NodeGeometryPanel
                  node={selectedNode}
                  renderType={renderType}
                  editable={editable}
                  messages={messages}
                />
              </>
            ) : null}
            {renderType !== "pipe_path" && selectedNode.type !== "connection_route" ? (
              <NodeBusinessPanel
                node={selectedNode}
                renderType={renderType}
                editable={editable}
                messages={messages}
                connectionPortCatalog={connectionPortCatalog}
                connectionPortEditTarget={connectionPortEditTarget}
                onConnectionPortEditTargetChange={onConnectionPortEditTargetChange}
              />
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
