import {
  isPersistentCanvasToolCall,
  parseAgentEditorToolCall,
  parseAgentEditorToolResult,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
} from "@ek-aiot/agent-protocol";
import type {
  AgentClientToolExecutionContext,
  AgentClientToolPort,
  EditorToolCommandResult,
  EditorToolMaterial,
  EditorToolNode,
  EditorToolPort,
} from "./tool-port";

export interface CreateEditorToolExecutorOptions<TDocument> {
  port: EditorToolPort<TDocument>;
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

function hasDrawablePipePath(points: readonly { x: number; y: number }[]): boolean {
  let previous: { x: number; y: number } | undefined;
  let distinctPointCount = 0;
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    if (previous?.x === point.x && previous.y === point.y) continue;
    previous = point;
    distinctPointCount += 1;
    if (distinctPointCount === 2) return true;
  }
  return false;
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
    else if (field === "connectionPorts" && node.connectionPorts)
      projected.connectionPorts = structuredClone(node.connectionPorts);
  }
  return projected;
}

function projectMaterial(
  material: EditorToolMaterial,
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

function isTextNodeType(type: string): boolean {
  return type === "text_single" || type === "text_multi";
}

function areHistoryTargetsEqual(
  current: { kind: "entry" | "batch"; id: string; commandType: string } | null,
  expected: { kind: "entry" | "batch"; id: string; commandType: string },
): boolean {
  return (
    current?.kind === expected.kind &&
    current.id === expected.id &&
    current.commandType === expected.commandType
  );
}

export function createEditorToolExecutor<TDocument>(
  options: CreateEditorToolExecutorOptions<TDocument>,
): AgentClientToolPort<TDocument> {
  const snapshot = () => options.port.getSnapshot();
  function findNodes(
    toolCall: Extract<AgentEditorToolCall, { name: "nodes.find" }>,
  ): AgentEditorToolResult {
    const { query = {}, resolveTarget = false } = toolCall.arguments;
    const selectedIds = new Set(snapshot().selectedNodeIds);
    const requestedIds = query.ids ? new Set(query.ids) : undefined;
    const nameMatch = query.nameMatch ?? "contains";
    const normalizedName = query.name?.toLocaleLowerCase();
    const matches = snapshot().nodes.filter((node) => {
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
          documentRevision: snapshot().documentRevision,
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
          documentRevision: snapshot().documentRevision,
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
      options.port.showHighlights({
        toolCallId: toolCall.toolCallId,
        documentRevision: snapshot().documentRevision,
        candidates,
      });
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "needs_clarification",
        summary: `找到 ${matches.length} 个符合条件的节点，需要选择目标。`,
        data: { documentRevision: snapshot().documentRevision, candidates },
      });
    }
    if (resolveTarget && matches.length === 1) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "rejected",
        summary: "模糊查询不能直接形成稳定目标，请使用精确名称或节点 ID。",
        data: {
          documentRevision: snapshot().documentRevision,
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
        data: { documentRevision: snapshot().documentRevision, targetIds: [] },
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
        documentRevision: snapshot().documentRevision,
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
      data: { documentRevision: snapshot().documentRevision, targetIds: [] },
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
        documentRevision: snapshot().documentRevision,
        items,
        total: nodes.length,
        ...(nextOffset < nodes.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function workspaceSummary(
    toolCall: Extract<AgentEditorToolCall, { name: "workspace.get_summary" }>,
  ): AgentEditorToolResult {
    const nodeCount = snapshot().nodes.length;
    const selectedCount = snapshot().selectedNodeIds.length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `工作区包含 ${nodeCount} 个节点，当前选择 ${selectedCount} 个。`,
      data: {
        documentRevision: snapshot().documentRevision,
        snapshotRevision: snapshot().snapshotRevision,
        nodeCount,
        selectedCount,
        materialCount: snapshot().materials.length,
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
      "snapping",
    ];
    const canvas = snapshot().canvas;
    const settings: Record<string, unknown> = {};
    for (const field of fields) {
      if (field === "sizeMode") settings.sizeMode = canvas.sizeMode;
      else if (field === "fixedSize") settings.fixedSize = structuredClone(canvas.fixedSize);
      else if (field === "backgroundColor") settings.backgroundColor = canvas.backgroundColor;
      else if (field === "grid") settings.grid = structuredClone(canvas.grid);
      else if (field === "snapping") {
        settings.snapping = { enabled: snapshot().snapping.enabled };
      }
    }
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `读取 ${fields.length} 个画布设置字段。`,
      data: { documentRevision: snapshot().documentRevision, settings },
    });
  }

  function getNodes(
    toolCall: Extract<AgentEditorToolCall, { name: "nodes.get" }>,
  ): AgentEditorToolResult {
    const nodesById = new Map(snapshot().nodes.map((node) => [node.id, node]));
    const nodes = toolCall.arguments.targetIds.flatMap((id) => {
      const node = nodesById.get(id);
      return node ? [node] : [];
    });
    return nodePage(toolCall, nodes, toolCall.arguments.fields ?? DEFAULT_NODE_FIELDS);
  }

  function getSelection(
    toolCall: Extract<AgentEditorToolCall, { name: "selection.get" }>,
  ): AgentEditorToolResult {
    const nodesById = new Map(snapshot().nodes.map((node) => [node.id, node]));
    const nodes = snapshot().selectedNodeIds.flatMap((id) => {
      const node = nodesById.get(id);
      return node ? [node] : [];
    });
    return nodePage(toolCall, nodes, toolCall.arguments.fields ?? DEFAULT_NODE_FIELDS);
  }

  function listMaterials(
    toolCall: Extract<AgentEditorToolCall, { name: "materials.list" }>,
  ): AgentEditorToolResult {
    const filtered = toolCall.arguments.category
      ? snapshot().materials.filter((material) => material.category === toolCall.arguments.category)
      : snapshot().materials;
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
        documentRevision: snapshot().documentRevision,
        items,
        total: filtered.length,
        ...(nextOffset < filtered.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function historySummary(
    toolCall: Extract<AgentEditorToolCall, { name: "history.get_summary" }>,
  ): AgentEditorToolResult {
    const targets = snapshot().history;
    const available = [
      snapshot().history.canUndo && "可撤销",
      snapshot().history.canRedo && "可重做",
    ].filter(Boolean);
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary:
        available.length === 0
          ? "当前没有可撤销或重做的文档操作。"
          : `当前${available.join("，")}文档操作。`,
      data: {
        documentRevision: snapshot().documentRevision,
        canUndo: snapshot().history.canUndo,
        canRedo: snapshot().history.canRedo,
        ...(targets.undoTarget ? { undoTarget: targets.undoTarget } : {}),
        ...(targets.redoTarget ? { redoTarget: targets.redoTarget } : {}),
      },
    });
  }

  function setSelection(
    toolCall: Extract<AgentEditorToolCall, { name: "selection.set" }>,
  ): AgentEditorToolResult {
    const currentTargetIds = snapshot().selectedNodeIds.slice(0, 50);
    if (toolCall.arguments.expectedRevision !== snapshot().documentRevision) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "revision_conflict",
        summary: `目标基于 revision ${toolCall.arguments.expectedRevision}，当前文档为 ${snapshot().documentRevision}。`,
        data: {
          documentRevision: snapshot().documentRevision,
          targetIds: currentTargetIds,
        },
      });
    }
    const knownIds = new Set(snapshot().nodes.map((node) => node.id));
    const missingId = toolCall.arguments.targetIds.find((id) => !knownIds.has(id));
    if (missingId) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: `目标节点不存在：${missingId}。`,
        data: {
          documentRevision: snapshot().documentRevision,
          targetIds: currentTargetIds,
        },
      });
    }
    const execution = options.port.executeCommand({
      kind: "selection.set",
      targetIds: toolCall.arguments.targetIds,
    });
    const changed = execution.status === "changed";
    options.port.clearHighlights();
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
        documentRevision: snapshot().documentRevision,
        targetIds: [...toolCall.arguments.targetIds],
      },
    });
  }

  function createNode(
    toolCall: Extract<AgentEditorToolCall, { name: "nodes.create" }>,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const beforeRevision = snapshot().documentRevision;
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

    const execution = options.port.executeCommand({
      kind: "nodes.create",
      batchId: context.batchId,
      materialType: toolCall.arguments.materialType,
      worldPosition: { ...toolCall.arguments.worldPosition },
      initialText: toolCall.arguments.initial?.text,
    });
    const documentRevision = snapshot().documentRevision;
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

  function createPipe(
    toolCall: Extract<AgentEditorToolCall, { name: "pipes.create" }>,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const beforeRevision = snapshot().documentRevision;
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
    if (!hasDrawablePipePath(toolCall.arguments.points)) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "管道几何无效。",
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "invalid_pipe_geometry",
            message: "Pipe path requires at least two distinct points.",
          },
        },
      });
    }

    const execution = options.port.executeCommand({
      kind: "pipes.create",
      batchId: context.batchId,
      points: toolCall.arguments.points.map((point) => ({ ...point })),
      name: toolCall.arguments.name,
    });
    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "管道创建失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const targetIds =
      execution.status === "changed" && execution.output?.pipeId ? [execution.output.pipeId] : [];
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: execution.status === "changed" ? "changed" : "noop",
      summary: execution.status === "changed" ? "已创建管道。" : "管道未发生变化。",
      data: {
        documentRevision,
        previousDocumentRevision: beforeRevision,
        targetIds,
      },
    });
  }

  type TargetedPersistentToolCall = Extract<
    AgentEditorToolCall,
    {
      name:
        | "nodes.duplicate"
        | "nodes.delete"
        | "nodes.move"
        | "nodes.transform"
        | "nodes.set_name"
        | "nodes.set_text"
        | "nodes.set_appearance"
        | "nodes.set_visibility"
        | "nodes.reorder"
        | "nodes.align"
        | "nodes.distribute";
    }
  >;
  type ArrangementToolCall = Extract<
    TargetedPersistentToolCall,
    {
      name: "nodes.move" | "nodes.transform" | "nodes.reorder" | "nodes.align" | "nodes.distribute";
    }
  >;
  type ContentToolCall = Extract<
    TargetedPersistentToolCall,
    {
      name: "nodes.set_name" | "nodes.set_text" | "nodes.set_appearance" | "nodes.set_visibility";
    }
  >;

  function prepareTargetedWrite(
    toolCall: TargetedPersistentToolCall,
    context: AgentClientToolExecutionContext,
  ): { beforeRevision: number; batchId: string } | { error: AgentEditorToolResult } {
    const beforeRevision = snapshot().documentRevision;
    if (toolCall.arguments.expectedRevision !== beforeRevision) {
      return {
        error: parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "revision_conflict",
          summary: `目标基于 revision ${toolCall.arguments.expectedRevision}，当前文档为 ${beforeRevision}。`,
          data: { documentRevision: beforeRevision, targetIds: [] },
        }),
      };
    }
    if (!context.batchId) {
      return {
        error: parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "failed",
          summary: "持久画布写入缺少执行批次。",
          data: {
            documentRevision: beforeRevision,
            error: { code: "missing_execution_batch", message: "Execution Batch is required." },
          },
        }),
      };
    }
    const knownIds = new Set(snapshot().nodes.map((node) => node.id));
    const missingId = toolCall.arguments.targetIds.find((id) => !knownIds.has(id));
    if (missingId) {
      return {
        error: parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "failed",
          summary: `目标节点不存在：${missingId}。`,
          data: {
            documentRevision: beforeRevision,
            error: { code: "target_not_found", message: `Node ${missingId} was not found.` },
          },
        }),
      };
    }
    return { beforeRevision, batchId: context.batchId };
  }

  function duplicateNodes(
    toolCall: Extract<TargetedPersistentToolCall, { name: "nodes.duplicate" }>,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const preparation = prepareTargetedWrite(toolCall, context);
    if ("error" in preparation) return preparation.error;
    const execution = options.port.executeCommand({
      kind: "nodes.duplicate",
      batchId: preparation.batchId,
      targetIds: toolCall.arguments.targetIds,
    });
    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "节点复制失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const targetIds = execution.status === "changed" ? (execution.output?.nodeIds ?? []) : [];
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: execution.status === "changed" ? "changed" : "noop",
      summary:
        execution.status === "changed" ? `已复制 ${targetIds.length} 个节点。` : "节点未发生变化。",
      data: {
        documentRevision,
        previousDocumentRevision: preparation.beforeRevision,
        targetIds,
        ...(execution.status === "changed"
          ? { selectionHint: { kind: "replace" as const, targetIds } }
          : {}),
      },
    });
  }

  function deleteNodes(
    toolCall: Extract<TargetedPersistentToolCall, { name: "nodes.delete" }>,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const preparation = prepareTargetedWrite(toolCall, context);
    if ("error" in preparation) return preparation.error;
    const execution = options.port.executeCommand({
      kind: "nodes.delete",
      batchId: preparation.batchId,
      targetIds: toolCall.arguments.targetIds,
    });
    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "节点删除失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const changed = execution.status === "changed";
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: changed ? "changed" : "noop",
      summary: changed
        ? `已删除 ${toolCall.arguments.targetIds.length} 个节点。`
        : "节点未发生变化。",
      data: {
        documentRevision,
        previousDocumentRevision: preparation.beforeRevision,
        targetIds: [...toolCall.arguments.targetIds],
      },
    });
  }

  function modifyNodeContent(
    toolCall: ContentToolCall,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const preparation = prepareTargetedWrite(toolCall, context);
    if ("error" in preparation) return preparation.error;
    if (toolCall.name === "nodes.set_text") {
      const targetSet = new Set(toolCall.arguments.targetIds);
      const invalidTarget = snapshot().nodes.find(
        (node) => targetSet.has(node.id) && !isTextNodeType(node.type),
      );
      if (invalidTarget) {
        return parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "failed",
          summary: `目标节点不是文本节点：${invalidTarget.id}。`,
          data: {
            documentRevision: preparation.beforeRevision,
            error: {
              code: "target_not_text",
              message: `Node ${invalidTarget.id} is not a text node.`,
            },
          },
        });
      }
    }

    let execution: EditorToolCommandResult;
    if (toolCall.name === "nodes.set_text") {
      execution = options.port.executeCommand({
        kind: "nodes.set_text",
        batchId: preparation.batchId,
        targetIds: toolCall.arguments.targetIds,
        text: toolCall.arguments.text,
      });
    } else if (toolCall.name === "nodes.set_name") {
      execution = options.port.executeCommand({
        kind: "nodes.set_name",
        batchId: preparation.batchId,
        targetIds: toolCall.arguments.targetIds,
        name: toolCall.arguments.name,
      });
    } else if (toolCall.name === "nodes.set_appearance") {
      execution = options.port.executeCommand({
        kind: "nodes.set_appearance",
        batchId: preparation.batchId,
        targetIds: toolCall.arguments.targetIds,
        appearance: { ...toolCall.arguments.appearance },
      });
    } else {
      execution = options.port.executeCommand({
        kind: "nodes.set_visibility",
        batchId: preparation.batchId,
        targetIds: toolCall.arguments.targetIds,
        visible: toolCall.arguments.visible,
      });
    }

    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "节点名称、内容或外观修改失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const changed = execution.status === "changed";
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: changed ? "changed" : "noop",
      summary: changed ? "节点名称、内容或外观已更新。" : "节点名称、内容或外观未发生变化。",
      data: {
        documentRevision,
        previousDocumentRevision: preparation.beforeRevision,
        targetIds: [...toolCall.arguments.targetIds],
      },
    });
  }

  function arrangeNodes(
    toolCall: ArrangementToolCall,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const preparation = prepareTargetedWrite(toolCall, context);
    if ("error" in preparation) return preparation.error;
    let execution: EditorToolCommandResult;
    if (toolCall.name === "nodes.move") {
      const targetIds = new Set(toolCall.arguments.targetIds);
      execution = options.port.executeCommand({
        kind: "nodes.move",
        batchId: preparation.batchId,
        patches: snapshot()
          .nodes.filter((node) => targetIds.has(node.id))
          .map((node) => ({
            id: node.id,
            patch: {
              x: node.visual.x + toolCall.arguments.delta.x,
              y: node.visual.y + toolCall.arguments.delta.y,
            },
          })),
      });
    } else if (toolCall.name === "nodes.transform") {
      const { scaleX, scaleY, width, height, ...directTransform } = toolCall.arguments.transform;
      const nodeById = new Map(snapshot().nodes.map((node) => [node.id, node]));
      execution = options.port.executeCommand({
        kind: "nodes.transform",
        batchId: preparation.batchId,
        patches: toolCall.arguments.targetIds.map((id) => {
          const node = nodeById.get(id) as EditorToolNode;
          return {
            id,
            patch: {
              ...directTransform,
              ...(width !== undefined || scaleX !== undefined
                ? { width: (width ?? node.visual.width) * (scaleX ?? 1) }
                : {}),
              ...(height !== undefined || scaleY !== undefined
                ? { height: (height ?? node.visual.height) * (scaleY ?? 1) }
                : {}),
              ...(scaleX !== undefined ? { scaleX } : {}),
              ...(scaleY !== undefined ? { scaleY } : {}),
            },
          };
        }),
      });
    } else if (toolCall.name === "nodes.reorder") {
      execution = options.port.executeCommand({
        kind: "nodes.reorder",
        batchId: preparation.batchId,
        targetIds: toolCall.arguments.targetIds,
        order: toolCall.arguments.kind,
      });
    } else if (toolCall.name === "nodes.align") {
      execution = options.port.executeCommand({
        kind: "nodes.align",
        batchId: preparation.batchId,
        targetIds: toolCall.arguments.targetIds,
        alignment: toolCall.arguments.kind,
      });
    } else {
      execution = options.port.executeCommand({
        kind: "nodes.distribute",
        batchId: preparation.batchId,
        targetIds: toolCall.arguments.targetIds,
        distribution: toolCall.arguments.kind,
      });
    }

    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "节点排列操作失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const changed = execution.status === "changed";
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: changed ? "changed" : "noop",
      summary: changed ? "节点排列已更新。" : "节点排列未发生变化。",
      data: {
        documentRevision,
        previousDocumentRevision: preparation.beforeRevision,
        targetIds: [...toolCall.arguments.targetIds],
      },
    });
  }

  type UntargetedPersistentToolCall = Extract<
    AgentEditorToolCall,
    { name: "canvas.update_settings" | "history.undo" | "history.redo" }
  >;

  function prepareUntargetedWrite(
    toolCall: UntargetedPersistentToolCall,
    context: AgentClientToolExecutionContext,
  ): { beforeRevision: number; batchId: string } | { error: AgentEditorToolResult } {
    const beforeRevision = snapshot().documentRevision;
    if (toolCall.arguments.expectedRevision !== beforeRevision) {
      return {
        error: parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "revision_conflict",
          summary: `目标基于 revision ${toolCall.arguments.expectedRevision}，当前文档为 ${beforeRevision}。`,
          data: { documentRevision: beforeRevision, targetIds: [] },
        }),
      };
    }
    if (!context.batchId) {
      return {
        error: parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "failed",
          summary: "持久画布写入缺少执行批次。",
          data: {
            documentRevision: beforeRevision,
            error: { code: "missing_execution_batch", message: "Execution Batch is required." },
          },
        }),
      };
    }
    return { beforeRevision, batchId: context.batchId };
  }

  function updateCanvasSettings(
    toolCall: Extract<UntargetedPersistentToolCall, { name: "canvas.update_settings" }>,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const preparation = prepareUntargetedWrite(toolCall, context);
    if ("error" in preparation) return preparation.error;
    const execution = options.port.executeCommand({
      kind: "canvas.update_settings",
      batchId: preparation.batchId,
      settings: structuredClone(toolCall.arguments.settings),
    });
    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "画布设置更新失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const changed = execution.status === "changed";
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: changed ? "changed" : "noop",
      summary: changed ? "画布设置已更新。" : "画布设置未发生变化。",
      data: {
        documentRevision,
        previousDocumentRevision: preparation.beforeRevision,
        targetIds: [],
      },
    });
  }

  function navigateHistory(
    toolCall: Extract<UntargetedPersistentToolCall, { name: "history.undo" | "history.redo" }>,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    const preparation = prepareUntargetedWrite(toolCall, context);
    if ("error" in preparation) return preparation.error;
    const targets = snapshot().history;
    const currentTarget =
      toolCall.name === "history.undo" ? targets.undoTarget : targets.redoTarget;
    if (!areHistoryTargetsEqual(currentTarget, toolCall.arguments.target)) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "rejected",
        summary: "已解析历史目标不再位于合法位置。",
        data: {
          documentRevision: preparation.beforeRevision,
          error: {
            code: "stale_history_target",
            message: "Resolved History Target is no longer current.",
          },
        },
      });
    }

    const execution = options.port.executeCommand({
      kind: toolCall.name,
      batchId: preparation.batchId,
      target: toolCall.arguments.target,
    });
    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "历史操作执行失败。",
        data: {
          documentRevision,
          error: { code: execution.reason, message: execution.message },
        },
      });
    }
    const changed = execution.status === "changed";
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: changed ? "changed" : "rejected",
      summary: changed ? "历史操作已执行。" : "已解析历史目标不再位于合法位置。",
      data: changed
        ? {
            documentRevision,
            previousDocumentRevision: preparation.beforeRevision,
            targetIds: [],
          }
        : {
            documentRevision,
            error: {
              code: "stale_history_target",
              message: "Resolved History Target is no longer current.",
            },
          },
    });
  }

  function execute(
    candidate: AgentEditorToolCall,
    context: AgentClientToolExecutionContext = {},
  ): AgentEditorToolResult {
    const toolCall = parseAgentEditorToolCall(candidate);
    if (isPersistentCanvasToolCall(toolCall)) options.port.breakHistoryMerge();
    if (toolCall.name === "workspace.get_summary") return workspaceSummary(toolCall);
    if (toolCall.name === "canvas.get_settings") return canvasSettings(toolCall);
    if (toolCall.name === "nodes.find") return findNodes(toolCall);
    if (toolCall.name === "nodes.get") return getNodes(toolCall);
    if (toolCall.name === "selection.get") return getSelection(toolCall);
    if (toolCall.name === "materials.list") return listMaterials(toolCall);
    if (toolCall.name === "history.get_summary") return historySummary(toolCall);
    if (toolCall.name === "selection.set") return setSelection(toolCall);
    if (toolCall.name === "nodes.create") return createNode(toolCall, context);
    if (toolCall.name === "pipes.create") return createPipe(toolCall, context);
    if (toolCall.name === "nodes.duplicate") return duplicateNodes(toolCall, context);
    if (toolCall.name === "nodes.delete") return deleteNodes(toolCall, context);
    if (
      toolCall.name === "nodes.set_name" ||
      toolCall.name === "nodes.set_text" ||
      toolCall.name === "nodes.set_appearance" ||
      toolCall.name === "nodes.set_visibility"
    ) {
      return modifyNodeContent(toolCall, context);
    }
    if (toolCall.name === "canvas.update_settings") {
      return updateCanvasSettings(toolCall, context);
    }
    if (toolCall.name === "history.undo" || toolCall.name === "history.redo") {
      return navigateHistory(toolCall, context);
    }
    return arrangeNodes(toolCall, context);
  }

  return {
    execute,
    getDocumentRevision: () => snapshot().documentRevision,
    getDocumentNodeCount: () => snapshot().nodes.length,
    exportDocument: () => options.port.exportDocument(),
    restoreDocument: (document) => options.port.restoreDocument(document),
    rollbackLatestBatchEntry: (batchId) => options.port.rollbackLatestBatchEntry(batchId),
    canUndoBatch: (batchId) => options.port.canUndoBatch(batchId),
    undoBatch: (batchId) => options.port.undoBatch(batchId),
    clearHighlights: () => options.port.clearHighlights(),
  };
}
