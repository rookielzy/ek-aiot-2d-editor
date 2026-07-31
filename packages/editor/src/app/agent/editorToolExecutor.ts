import {
  parseAgentEditorToolCall,
  parseAgentEditorToolResult,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
} from "@ek-aiot/agent-protocol";

import type { EditorStore } from "../../stores/editor.store";
import type { EditorDocument } from "../../types/schema";

export interface AgentHighlightCandidate {
  candidateId: string;
  targetId: string;
  label: string;
}

export interface AgentHighlightRequest {
  toolCallId: string;
  documentRevision: number;
  candidates: readonly AgentHighlightCandidate[];
}

export interface AgentHighlightPort {
  show(request: AgentHighlightRequest): void;
  clear(): void;
}

export interface EditorToolExecutor {
  execute(
    candidate: AgentEditorToolCall,
    context?: EditorToolExecutionContext,
  ): AgentEditorToolResult;
  getDocumentRevision?(): number;
  exportDocument?(): EditorDocument;
  restoreDocument?(document: EditorDocument): boolean;
  clearHighlights(): void;
}

export interface EditorToolExecutionContext {
  batchId?: string;
}

type EditorToolStore = Pick<
  EditorStore,
  | "document"
  | "documentRevision"
  | "revision"
  | "materials"
  | "selectedNodeIds"
  | "canUndo"
  | "canRedo"
  | "setSelectedNodeIds"
  | "addNodeFromMaterial"
  | "exportDocument"
  | "resetDocument"
>;

type EditorToolNode = EditorToolStore["document"]["nodes"][number];

export interface CreateEditorToolExecutorOptions {
  store: EditorToolStore;
  highlight: AgentHighlightPort;
}

const DEFAULT_NODE_FIELDS = ["id", "name", "type", "bounds", "visible"] as const;

function nodeBounds(node: EditorToolNode): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const width = Math.abs(node.visual.width * node.visual.scaleX);
  const height = Math.abs(node.visual.height * node.visual.scaleY);
  return { x: node.visual.x, y: node.visual.y, width, height };
}

function intersects(
  node: EditorToolNode,
  area: { x: number; y: number; width: number; height: number },
): boolean {
  const bounds = nodeBounds(node);
  return (
    bounds.x <= area.x + area.width &&
    bounds.x + bounds.width >= area.x &&
    bounds.y <= area.y + area.height &&
    bounds.y + bounds.height >= area.y
  );
}

function projectNode(node: EditorToolNode, fields: readonly string[]): Record<string, unknown> {
  const projected: Record<string, unknown> = {};
  for (const field of fields) {
    if (field === "id") projected.id = node.id;
    else if (field === "name") projected.name = node.name;
    else if (field === "type") projected.type = node.type;
    else if (field === "bounds") projected.bounds = nodeBounds(node);
    else if (field === "visible") projected.visible = node.visual.visible;
    else if (field === "visual") projected.visual = structuredClone(node.visual);
    else if (field === "geometryData" && node.geometryData)
      projected.geometryData = structuredClone(node.geometryData);
    else if (field === "runtimeStyle" && node.runtimeStyle)
      projected.runtimeStyle = structuredClone(node.runtimeStyle);
    else if (field === "businessData") projected.businessData = structuredClone(node.businessData);
  }
  return projected;
}

function projectMaterial(
  material: EditorToolStore["materials"][number],
  fields: readonly string[],
): Record<string, unknown> {
  const projected: Record<string, unknown> = {};
  for (const field of fields) {
    if (field === "type") projected.type = material.type;
    else if (field === "name") projected.name = material.name;
    else if (field === "category") projected.category = material.category;
    else if (field === "thumbnail") projected.thumbnail = material.thumbnail;
    else if (field === "defaultVisual")
      projected.defaultVisual = structuredClone(material.defaultVisual);
  }
  return projected;
}

function pageOffset(cursor: string | undefined): number | undefined {
  if (cursor === undefined) return 0;
  if (!/^(0|[1-9]\d*)$/.test(cursor)) return undefined;
  const offset = Number(cursor);
  return Number.isSafeInteger(offset) ? offset : undefined;
}

export function createEditorToolExecutor(
  options: CreateEditorToolExecutorOptions,
): EditorToolExecutor {
  function findNodes(
    toolCall: Extract<AgentEditorToolCall, { name: "nodes.find" }>,
  ): AgentEditorToolResult {
    const { query = {}, resolveTarget = false } = toolCall.arguments;
    const selectedIds = new Set(options.store.selectedNodeIds);
    const requestedIds = query.ids ? new Set(query.ids) : undefined;
    const nameMatch = query.nameMatch ?? "contains";
    const normalizedName = query.name?.toLocaleLowerCase();
    const matches = options.store.document.nodes.filter((node) => {
      if (requestedIds && !requestedIds.has(node.id)) return false;
      if (query.types && !query.types.includes(node.type)) return false;
      if (query.selected !== undefined && selectedIds.has(node.id) !== query.selected) return false;
      if (query.intersects && !intersects(node, query.intersects)) return false;
      if (normalizedName !== undefined) {
        const nodeName = node.name.toLocaleLowerCase();
        if (
          nameMatch === "exact" ? nodeName !== normalizedName : !nodeName.includes(normalizedName)
        ) {
          return false;
        }
      }
      return true;
    });
    const explicitlyResolved = requestedIds !== undefined || query.selected === true;
    const uniqueExactMatch =
      normalizedName !== undefined && nameMatch === "exact" && matches.length === 1;
    if (resolveTarget && matches.length > 0 && (explicitlyResolved || uniqueExactMatch)) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "noop",
        summary: `已解析 ${matches.length} 个稳定目标。`,
        data: {
          documentRevision: options.store.documentRevision,
          targetIds: matches.map((node) => node.id).slice(0, 50),
        },
      });
    }
    if (resolveTarget && matches.length > 50) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "rejected",
        summary: `候选节点有 ${matches.length} 个，请收紧查询条件。`,
        data: {
          documentRevision: options.store.documentRevision,
          error: {
            code: "too_many_target_candidates",
            message: "Target clarification is limited to 50 candidates.",
          },
        },
      });
    }
    if (resolveTarget && matches.length > 1) {
      const candidates = matches.map((node, index) => ({
        candidateId: `candidate-${index + 1}`,
        targetId: node.id,
        label: `${index + 1}. ${node.name}`,
      }));
      options.highlight.show({
        toolCallId: toolCall.toolCallId,
        documentRevision: options.store.documentRevision,
        candidates,
      });
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "needs_clarification",
        summary: `找到 ${matches.length} 个符合条件的节点，需要选择目标。`,
        data: { documentRevision: options.store.documentRevision, candidates },
      });
    }
    if (resolveTarget && matches.length === 1) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "rejected",
        summary: "模糊查询不能直接形成稳定目标，请使用精确名称或节点 ID。",
        data: {
          documentRevision: options.store.documentRevision,
          error: {
            code: "unstable_target_query",
            message: "A fuzzy name query cannot resolve a stable target.",
          },
        },
      });
    }

    const offset = pageOffset(toolCall.arguments.cursor);
    if (offset === undefined) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "分页游标无效。",
        data: { documentRevision: options.store.documentRevision, targetIds: [] },
      });
    }
    const limit = toolCall.arguments.limit ?? 20;
    const items = matches
      .slice(offset, offset + limit)
      .map((node) => projectNode(node, toolCall.arguments.fields ?? DEFAULT_NODE_FIELDS));
    const nextOffset = offset + items.length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `找到 ${matches.length} 个节点，返回 ${items.length} 个。`,
      data: {
        documentRevision: options.store.documentRevision,
        items,
        total: matches.length,
        ...(nextOffset < matches.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function failedPage(toolCall: AgentEditorToolCall, summary: string): AgentEditorToolResult {
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "failed",
      summary,
      data: { documentRevision: options.store.documentRevision, targetIds: [] },
    });
  }

  function nodePage(
    toolCall: Extract<AgentEditorToolCall, { name: "nodes.get" | "selection.get" }>,
    nodes: readonly EditorToolNode[],
    fields: readonly string[],
  ): AgentEditorToolResult {
    const offset = pageOffset(toolCall.arguments.cursor);
    if (offset === undefined) return failedPage(toolCall, "分页游标无效。");
    const limit = toolCall.arguments.limit ?? 20;
    const items = nodes.slice(offset, offset + limit).map((node) => projectNode(node, fields));
    const nextOffset = offset + items.length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `读取 ${items.length} 个节点，共 ${nodes.length} 个。`,
      data: {
        documentRevision: options.store.documentRevision,
        items,
        total: nodes.length,
        ...(nextOffset < nodes.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function workspaceSummary(
    toolCall: Extract<AgentEditorToolCall, { name: "workspace.get_summary" }>,
  ): AgentEditorToolResult {
    const nodeCount = options.store.document.nodes.length;
    const selectedCount = options.store.selectedNodeIds.length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `工作区包含 ${nodeCount} 个节点，当前选择 ${selectedCount} 个。`,
      data: {
        documentRevision: options.store.documentRevision,
        snapshotRevision: options.store.revision,
        nodeCount,
        selectedCount,
        materialCount: options.store.materials.length,
      },
    });
  }

  function canvasSettings(
    toolCall: Extract<AgentEditorToolCall, { name: "canvas.get_settings" }>,
  ): AgentEditorToolResult {
    const fields = toolCall.arguments.fields ?? [
      "sizeMode",
      "fixedSize",
      "backgroundColor",
      "grid",
    ];
    const canvas = options.store.document.canvas;
    const settings: Record<string, unknown> = {};
    for (const field of fields) {
      if (field === "sizeMode") settings.sizeMode = canvas.sizeMode;
      else if (field === "fixedSize") settings.fixedSize = structuredClone(canvas.fixedSize);
      else if (field === "backgroundColor") settings.backgroundColor = canvas.backgroundColor;
      else if (field === "grid") settings.grid = structuredClone(canvas.grid);
    }
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `读取 ${fields.length} 个画布设置字段。`,
      data: { documentRevision: options.store.documentRevision, settings },
    });
  }

  function getNodes(
    toolCall: Extract<AgentEditorToolCall, { name: "nodes.get" }>,
  ): AgentEditorToolResult {
    const nodesById = new Map(options.store.document.nodes.map((node) => [node.id, node]));
    const nodes = toolCall.arguments.targetIds.flatMap((id) => {
      const node = nodesById.get(id);
      return node ? [node] : [];
    });
    return nodePage(toolCall, nodes, toolCall.arguments.fields ?? DEFAULT_NODE_FIELDS);
  }

  function getSelection(
    toolCall: Extract<AgentEditorToolCall, { name: "selection.get" }>,
  ): AgentEditorToolResult {
    const nodesById = new Map(options.store.document.nodes.map((node) => [node.id, node]));
    const nodes = options.store.selectedNodeIds.flatMap((id) => {
      const node = nodesById.get(id);
      return node ? [node] : [];
    });
    return nodePage(toolCall, nodes, toolCall.arguments.fields ?? DEFAULT_NODE_FIELDS);
  }

  function listMaterials(
    toolCall: Extract<AgentEditorToolCall, { name: "materials.list" }>,
  ): AgentEditorToolResult {
    const filtered = toolCall.arguments.category
      ? options.store.materials.filter(
          (material) => material.category === toolCall.arguments.category,
        )
      : options.store.materials;
    const offset = pageOffset(toolCall.arguments.cursor);
    if (offset === undefined) return failedPage(toolCall, "分页游标无效。");
    const limit = toolCall.arguments.limit ?? 20;
    const fields = toolCall.arguments.fields ?? [
      "type",
      "name",
      "category",
      "thumbnail",
      "defaultVisual",
    ];
    const items = filtered
      .slice(offset, offset + limit)
      .map((material) => projectMaterial(material, fields));
    const nextOffset = offset + items.length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `找到 ${filtered.length} 个素材，返回 ${items.length} 个。`,
      data: {
        documentRevision: options.store.documentRevision,
        items,
        total: filtered.length,
        ...(nextOffset < filtered.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function historySummary(
    toolCall: Extract<AgentEditorToolCall, { name: "history.get_summary" }>,
  ): AgentEditorToolResult {
    const available = [options.store.canUndo && "可撤销", options.store.canRedo && "可重做"].filter(
      Boolean,
    );
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary:
        available.length === 0
          ? "当前没有可撤销或重做的文档操作。"
          : `当前${available.join("，")}文档操作。`,
      data: {
        documentRevision: options.store.documentRevision,
        canUndo: options.store.canUndo,
        canRedo: options.store.canRedo,
      },
    });
  }

  function setSelection(
    toolCall: Extract<AgentEditorToolCall, { name: "selection.set" }>,
  ): AgentEditorToolResult {
    const currentTargetIds = options.store.selectedNodeIds.slice(0, 50);
    if (toolCall.arguments.expectedRevision !== options.store.documentRevision) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "revision_conflict",
        summary: `目标基于 revision ${toolCall.arguments.expectedRevision}，当前文档为 ${options.store.documentRevision}。`,
        data: {
          documentRevision: options.store.documentRevision,
          targetIds: currentTargetIds,
        },
      });
    }
    const knownIds = new Set(options.store.document.nodes.map((node) => node.id));
    const missingId = toolCall.arguments.targetIds.find((id) => !knownIds.has(id));
    if (missingId) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: `目标节点不存在：${missingId}。`,
        data: {
          documentRevision: options.store.documentRevision,
          targetIds: currentTargetIds,
        },
      });
    }
    const changed = options.store.setSelectedNodeIds(toolCall.arguments.targetIds);
    options.highlight.clear();
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: changed ? "changed" : "noop",
      summary: changed
        ? toolCall.arguments.targetIds.length === 0
          ? "已清除选择。"
          : `已选择 ${toolCall.arguments.targetIds.length} 个节点。`
        : "选择未变化。",
      data: {
        documentRevision: options.store.documentRevision,
        targetIds: [...toolCall.arguments.targetIds],
      },
    });
  }

  function createNode(
    toolCall: Extract<AgentEditorToolCall, { name: "nodes.create" }>,
    context: EditorToolExecutionContext,
  ): AgentEditorToolResult {
    const beforeRevision = options.store.documentRevision;
    if (toolCall.arguments.expectedRevision !== beforeRevision) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "revision_conflict",
        summary: `目标基于 revision ${toolCall.arguments.expectedRevision}，当前文档为 ${beforeRevision}。`,
        data: { documentRevision: beforeRevision, targetIds: [] },
      });
    }
    if (!context.batchId) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "持久画布写入缺少执行批次。",
        data: {
          documentRevision: beforeRevision,
          error: { code: "missing_execution_batch", message: "Execution Batch is required." },
        },
      });
    }

    const execution = options.store.addNodeFromMaterial({
      materialType: toolCall.arguments.materialType,
      dropWorld: { ...toolCall.arguments.worldPosition },
      textMultiFallback: toolCall.arguments.initial?.text,
      history: { batchId: context.batchId, source: "agent" },
    });
    const documentRevision = options.store.documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "素材节点创建失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const targetIds =
      execution.status === "changed" && execution.output?.nodeId ? [execution.output.nodeId] : [];
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: execution.status === "changed" ? "changed" : "noop",
      summary: execution.status === "changed" ? "已创建素材节点。" : "素材节点未发生变化。",
      data: {
        documentRevision,
        previousDocumentRevision: beforeRevision,
        targetIds,
      },
    });
  }

  function execute(
    candidate: AgentEditorToolCall,
    context: EditorToolExecutionContext = {},
  ): AgentEditorToolResult {
    const toolCall = parseAgentEditorToolCall(candidate);
    if (toolCall.name === "workspace.get_summary") return workspaceSummary(toolCall);
    if (toolCall.name === "canvas.get_settings") return canvasSettings(toolCall);
    if (toolCall.name === "nodes.find") return findNodes(toolCall);
    if (toolCall.name === "nodes.get") return getNodes(toolCall);
    if (toolCall.name === "selection.get") return getSelection(toolCall);
    if (toolCall.name === "materials.list") return listMaterials(toolCall);
    if (toolCall.name === "history.get_summary") return historySummary(toolCall);
    if (toolCall.name === "selection.set") return setSelection(toolCall);
    return createNode(toolCall, context);
  }

  return {
    execute,
    getDocumentRevision: () => options.store.documentRevision,
    exportDocument: () => options.store.exportDocument(),
    restoreDocument: (document) =>
      options.store.resetDocument(document, "Agent document commit failed").status === "applied",
    clearHighlights: () => options.highlight.clear(),
  };
}
