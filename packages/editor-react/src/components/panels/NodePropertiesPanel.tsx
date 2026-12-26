import { RangeFillPanel } from "./node/RangeFillPanel";
import { MechanicalPanel } from "./node/MechanicalPanel";
import { mechanicalKinds, fillKinds, supportsTrace } from "@ek-aiot/2d-editor-core";
import { EmphasisPanel } from "./node/EmphasisPanel";
import { PathEffectPanel } from "./node/PathEffectPanel";
import { MotionPicker } from "./MotionPicker";
import { supportsBodyTransform } from "@ek-aiot/2d-editor-core";
import {
  getNodeDeviceBinding,
  type SelectedBindingTarget,
  fallbackRenderTypeForNodeType,
  requiresMaterialDefinition,
  type DeepReadonly,
  type ConnectionPortCatalog,
  type ConnectionPortEditTarget,
  type MaterialRenderType,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { MotionNavigation } from "../RotationDrawer";
import { useRef, useContext, useState, useEffect } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../ui/tabs";
import { ConnectionPortsPanel } from "./node/ConnectionPortsPanel";
import { mountCustomEffectForm } from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../i18n/messages";
import { RotationPanel } from "./node/RotationPanel";
import { MultiSelectionPanel } from "./MultiSelectionPanel";
import { NodeAppearancePanel } from "./node/NodeAppearancePanel";
import { NodeBusinessPanel } from "./node/NodeBusinessPanel";
import { NodeGeometryPanel } from "./node/NodeGeometryPanel";
import { NodeIdentityPanel } from "./node/NodeIdentityPanel";
import { PipeDataPanel } from "./node/PipeDataPanel";
import { PipeDataSummaryCard } from "./node/PipeDataSummaryCard";
import { PipeStylePanel } from "./node/PipeStylePanel";
import { VisualConnectionPromotionPanel } from "./node/VisualConnectionPromotionPanel";
import { ConnectionRoutePanel } from "./node/ConnectionRoutePanel";
import { HelperText, PanelCard, PanelSectionTitle } from "./panelShared";
import { hasConfiguredPipeFlow } from "../../utils/canvasPurpose";

export type NodePropertiesPanelProps = {
  selectedBinding?: SelectedBindingTarget;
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

function NodeTabs({
  node,
  renderType,
  selectedBinding,
  editable,
  messages,
  connectionPortCatalog,
  connectionPortEditTarget = null,
  onConnectionPortEditTargetChange = () => undefined,
}: NodePropertiesPanelProps & {
  node: DeepReadonly<NodeInstance>;
  renderType: MaterialRenderType | null;
}) {
  const snapshot = useEditorSnapshot();
  const isRoute = node.type === "connection_route";
  const [activeTab, setActiveTab] = useState(() => {
    if (selectedBinding?.nodeId === node.id) return "data";
    if (isRoute || node.type === "pipe_path" || renderType === "pipe_path") {
      return hasConfiguredPipeFlow(node.geometryData) ? "motion" : "style";
    }
    const material = snapshot.materials.find((item) => item.type === node.type);
    const basic = material
      ? material.category === "basic_shape"
      : ["rect", "circle", "polygon", "text_single", "text_multi"].includes(node.type);
    return !basic || getNodeDeviceBinding(snapshot.document, node.id) ? "data" : "style";
  });
  useEffect(() => {
    if (selectedBinding?.nodeId === node.id) setActiveTab("data");
  }, [selectedBinding, node.id]);
  useEffect(() => {
    if (activeTab !== "style" && connectionPortEditTarget?.nodeId === node.id)
      onConnectionPortEditTargetChange(null);
  }, [activeTab, connectionPortEditTarget, node.id, onConnectionPortEditTargetChange]);
  const bindingRef = useRef<HTMLDivElement>(null);
  const nav = useContext(MotionNavigation);
  const request = nav?.request?.nodeId === node.id ? nav.request : undefined;
  const [shortcut, setShortcut] = useState<typeof request>();
  useEffect(() => {
    if (activeTab !== "motion") setShortcut(undefined);
  }, [activeTab]);
  useEffect(() => {
    if (request) {
      setActiveTab("motion");
      setShortcut(request.locate ? undefined : request);
    }
  }, [request]);
  const supportsFlow = isRoute || renderType === "pipe_path";
  const showMotionTab = supportsFlow || (renderType && supportsBodyTransform(node.type));
  const common = { node, editable, messages };
  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="ek-node-tabs">
      <TabsList aria-label={messages.sidebar.title}>
        <TabsTrigger value="data" onClick={() => setActiveTab("data")}>
          {messages.sidebar.dataTab}
        </TabsTrigger>
        <TabsTrigger value="style" onClick={() => setActiveTab("style")}>
          {messages.sidebar.styleTab}
        </TabsTrigger>
        {showMotionTab && (
          <TabsTrigger value="motion" onClick={() => setActiveTab("motion")}>
            {messages.sidebar.motionTab}
          </TabsTrigger>
        )}
      </TabsList>
      {showMotionTab && (
        <TabsContent value="motion" className="ek-property-stack">
          {node.motion?.rotation || node.motion?.styles?.length ? (
            <button
              type="button"
              className="text-blue-700"
              name="inspectRule"
              onClick={() => nav?.inspect?.(node.id)}
            >
              {messages.sidebar.rotationFeedback.inspectRules}
            </button>
          ) : null}
          {editable && (
            <MotionPicker
              {...common}
              request={shortcut}
              onBind={() => {
                setActiveTab("data");
                queueMicrotask(() => bindingRef.current?.focus());
              }}
            />
          )}
          {supportsFlow ? (
            <PipeDataPanel {...common} />
          ) : (
            <RotationPanel key={JSON.stringify([editable, node.motion?.rotation])} {...common} />
          )}
          <CustomEffectPanel {...common} />
          {mechanicalKinds(node.type).length > 0 && (
            <MechanicalPanel
              key={JSON.stringify([
                "mechanical",
                node.id,
                node.type,
                node.motion?.mechanical,
                editable,
              ])}
              {...common}
            />
          )}
          {fillKinds(node.type).length > 0 && (
            <RangeFillPanel
              key={JSON.stringify([node.id, node.type, node.motion?.rangeFill, editable])}
              {...common}
            />
          )}
          {supportsBodyTransform(node.type) && <EmphasisPanel {...common} />}
          {supportsTrace(node.type) && <PathEffectPanel {...common} trace />}
        </TabsContent>
      )}
      <TabsContent value="data" className="ek-property-stack">
        {supportsFlow ? (
          <PipeDataSummaryCard
            node={node}
            messages={messages}
            onOpenMotion={() => setActiveTab("motion")}
          />
        ) : (
          <div ref={bindingRef} tabIndex={-1}>
            <NodeBusinessPanel {...common} selectedBinding={selectedBinding ?? null} />
          </div>
        )}
      </TabsContent>
      <TabsContent value="style" className="ek-property-stack">
        {isRoute ? (
          <ConnectionRoutePanel {...common} />
        ) : (
          <>
            {renderType === "pipe_path" ? <PipeStylePanel {...common} /> : null}
            {node.type === "pipe_path" ? <VisualConnectionPromotionPanel {...common} /> : null}
            <NodeAppearancePanel {...common} renderType={renderType} />
            <NodeGeometryPanel {...common} renderType={renderType} />
            {renderType !== "pipe_path" ? (
              <ConnectionPortsPanel
                {...common}
                connectionPortCatalog={connectionPortCatalog}
                editTarget={connectionPortEditTarget}
                onEditTargetChange={onConnectionPortEditTargetChange}
              />
            ) : null}
          </>
        )}
      </TabsContent>
    </Tabs>
  );
}

function CustomEffectPanel({
  node,
  editable,
  messages,
}: import("./node/NodeIdentityPanel").NodeIdentityPanelProps) {
  const root = useRef<HTMLDivElement>(null);
  const { actions } = useEditorController();
  useEffect(
    () =>
      mountCustomEffectForm(
        root.current!,
        node.type,
        node.motion?.custom,
        messages.sidebar.rotationFeedback,
        editable,
        (rule) => actions.setCustomEffect(node.id, rule),
      ),
    [node.id, node.type, node.motion?.custom, editable, messages, actions],
  );
  return <div ref={root} />;
}
export function NodePropertiesPanel(props: NodePropertiesPanelProps) {
  const { editable, messages } = props;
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

            <NodeTabs
              key={selectedNode.id}
              {...props}
              node={selectedNode}
              renderType={renderType}
            />
          </>
        ) : null}
      </div>
    </section>
  );
}
