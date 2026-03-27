import Konva from "konva";

import type { NodeInstance } from "../../../types/schema";
import { isTextNodeType } from "../../../utils/nodeTypes";

import type { NodeRendererHandle } from "../nodeRenderer";
import type { TextEditOverlayHandle } from "../textEditOverlay";
import type { NodeRenderRef } from "../types";

import { buildOrderedNodeItems, type OrderedNodeItem } from "./helpers";
import type { NodeRenderUpdateHandle } from "./nodeRenderUpdate";

export interface NodeTreeHandle {
  setNodes: (nodes: NodeInstance[]) => void;
  rebuildAllNodes: (nodes: NodeInstance[]) => void;
  destroyNodeRender: (nodeId: string) => void;
  reconcileActiveTextEdit: () => void;
}

export function createNodeTree(params: {
  nodesGroup: Konva.Group;
  nodeRenderer: NodeRendererHandle;
  textEditOverlay: TextEditOverlayHandle;
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  detachTransformer: () => void;
  renderUpdate: NodeRenderUpdateHandle;
}): NodeTreeHandle {
  function createRenderForNode(node: NodeInstance): NodeRenderRef | null {
    const render = params.nodeRenderer.createNodeRenderForNode(node);
    if (!render) return null;
    render.group.id(node.id);
    return render;
  }

  function mountNodeRender(node: NodeInstance, index: number): void {
    const render = createRenderForNode(node);
    if (!render) return;
    params.nodesGroup.add(render.group);
    render.group.zIndex(index);
    params.nodeIdToRender.set(node.id, render);
    params.nodeIdToNode.set(node.id, node);
  }

  function destroyNodeRender(nodeId: string): void {
    if (params.textEditOverlay.getActiveNodeId() === nodeId) {
      params.textEditOverlay.finish({ commit: false });
    }

    const render = params.nodeIdToRender.get(nodeId);
    render?.group.destroy();
    params.nodeIdToRender.delete(nodeId);
    params.nodeIdToNode.delete(nodeId);
  }

  function recreateNodeRender(node: NodeInstance, index: number): void {
    destroyNodeRender(node.id);
    mountNodeRender(node, index);
  }

  function rebuildAllNodes(nodes: NodeInstance[]): void {
    params.textEditOverlay.finish({ commit: false });
    params.detachTransformer();
    params.nodesGroup.destroyChildren();
    params.nodeIdToRender.clear();
    params.nodeIdToNode.clear();

    const orderedItems = buildOrderedNodeItems(nodes);
    for (const [index, { node }] of orderedItems.entries()) {
      mountNodeRender(node, index);
    }
  }

  function reconcileRemovedNodes(nextNodeById: Map<string, NodeInstance>): void {
    const nodeIds = [...params.nodeIdToNode.keys()];
    for (const nodeId of nodeIds) {
      if (nextNodeById.has(nodeId)) continue;
      destroyNodeRender(nodeId);
    }
  }

  function reconcileCreatedNodes(
    prevNodeById: Map<string, NodeInstance>,
    nextOrderedItems: OrderedNodeItem[],
  ): void {
    for (const [index, { node }] of nextOrderedItems.entries()) {
      if (prevNodeById.has(node.id)) continue;
      mountNodeRender(node, index);
    }
  }

  function reconcileUpdatedNodes(
    prevNodeById: Map<string, NodeInstance>,
    nextOrderedItems: OrderedNodeItem[],
  ): void {
    for (const [index, { node }] of nextOrderedItems.entries()) {
      const prevNode = prevNodeById.get(node.id);
      if (!prevNode) continue;

      const render = params.nodeIdToRender.get(node.id);
      if (!render) {
        mountNodeRender(node, index);
        continue;
      }

      if (params.renderUpdate.shouldRecreateNodeRender(prevNode, node)) {
        recreateNodeRender(node, index);
        continue;
      }

      params.renderUpdate.updateGroupVisual(render, node);
      params.renderUpdate.updateSelectionOutline(render, node);
      const updatedPrimaryShape = params.renderUpdate.updatePrimaryShape(render, node);
      const updatedBindings = params.renderUpdate.updateBindingTextRefs(render, node);
      if (!updatedPrimaryShape || !updatedBindings) {
        recreateNodeRender(node, index);
        continue;
      }

      params.nodeIdToNode.set(node.id, node);
    }
  }

  function reconcileNodeOrder(nextOrderedItems: OrderedNodeItem[]): void {
    for (const [index, { node }] of nextOrderedItems.entries()) {
      const render = params.nodeIdToRender.get(node.id);
      if (!render) continue;
      if (render.group.zIndex() === index) continue;
      render.group.zIndex(index);
    }
  }

  function setNodes(nodes: NodeInstance[]): void {
    if (params.nodeIdToRender.size === 0 && params.nodeIdToNode.size === 0) {
      rebuildAllNodes(nodes);
      return;
    }

    const prevNodeById = new Map(params.nodeIdToNode);
    const nextOrderedItems = buildOrderedNodeItems(nodes);
    const nextNodeById = new Map(nextOrderedItems.map(({ node }) => [node.id, node]));

    reconcileRemovedNodes(nextNodeById);
    reconcileCreatedNodes(prevNodeById, nextOrderedItems);
    reconcileUpdatedNodes(prevNodeById, nextOrderedItems);
    reconcileNodeOrder(nextOrderedItems);
  }

  function reconcileActiveTextEdit(): void {
    const activeNodeId = params.textEditOverlay.getActiveNodeId();
    if (!activeNodeId) return;

    const node = params.nodeIdToNode.get(activeNodeId);
    const render = params.nodeIdToRender.get(activeNodeId);
    if (!node || !render) {
      params.textEditOverlay.finish({ commit: false });
      return;
    }

    if (!isTextNodeType(node.type)) {
      params.textEditOverlay.finish({ commit: false });
      return;
    }

    if (!(render.primaryShape instanceof Konva.Text)) {
      params.textEditOverlay.finish({ commit: false });
      return;
    }

    if (!node.visual.visible) {
      params.textEditOverlay.finish({ commit: false });
      return;
    }

    params.textEditOverlay.refreshPosition();
  }

  return { setNodes, rebuildAllNodes, destroyNodeRender, reconcileActiveTextEdit };
}

