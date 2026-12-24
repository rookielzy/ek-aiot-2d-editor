import {
  isPersistentCanvasToolCall,
  parseAgentEditorToolCall,
  parseAgentEditorToolResult,
  parseAgentEditorToolResultV4,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
  type MotionDiagnosticReason,
  type MotionInspectResultData,
  type TopologyModelToolCall,
  type TopologyAgentEditorToolResult,
} from "@ek-aiot/agent-protocol";
import {
  createEditorToolCanvasUnderlayObservation,
  type AgentClientToolExecutionContext,
  type EditorToolCommand,
  type EditorToolCommandResult,
  type EditorToolConnectionPort,
  type EditorToolMaterial,
  type EditorToolNode,
  type EditorToolPort,
  type EditorToolExecutorPort,
  type EditorToolTopologicalConnection,
} from "./tool-port";

export interface CreateEditorToolExecutorOptions<TDocument> {
  port: EditorToolPort<TDocument>;
}

const DEFAULT_NODE_FIELDS = ["id", "name", "type", "bounds", "visible"] as const;
const DEFAULT_CONNECTION_FIELDS = ["id", "source", "target", "routeNodeId"] as const;

interface CompatiblePortPair {
  sourceNode: EditorToolNode;
  sourcePort: EditorToolConnectionPort;
  targetNode: EditorToolNode;
  targetPort: EditorToolConnectionPort;
}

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

function projectConnection(
  connection: EditorToolTopologicalConnection,
  fields: readonly string[],
): Record<string, unknown> {
  const projected: Record<string, unknown> = {};
  for (const field of fields) {
    if (field === "id") projected.id = connection.id;
    else if (field === "source") projected.source = { ...connection.source };
    else if (field === "target") projected.target = { ...connection.target };
    else if (field === "routeNodeId") projected.routeNodeId = connection.routeNodeId;
    else if (field === "routeMode") projected.routeMode = connection.routeMode;
    else if (field === "waypoints") projected.waypoints = structuredClone(connection.waypoints);
  }
  return projected;
}

function routeIntersects(
  connection: EditorToolTopologicalConnection,
  area: { x: number; y: number; width: number; height: number },
): boolean {
  const left = Math.min(area.x, area.x + area.width);
  const right = Math.max(area.x, area.x + area.width);
  const top = Math.min(area.y, area.y + area.height);
  const bottom = Math.max(area.y, area.y + area.height);
  const pointInside = (point: Readonly<{ x: number; y: number }>) =>
    point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
  if (connection.routeWorldPoints.some(pointInside)) return true;

  return connection.routeWorldPoints.slice(1).some((end, index) => {
    const start = connection.routeWorldPoints[index];
    if (!start) return false;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let minimum = 0;
    let maximum = 1;
    for (const [direction, distance] of [
      [-dx, start.x - left],
      [dx, right - start.x],
      [-dy, start.y - top],
      [dy, bottom - start.y],
    ] as const) {
      if (direction === 0) {
        if (distance < 0) return false;
        continue;
      }
      const ratio = distance / direction;
      if (direction < 0) minimum = Math.max(minimum, ratio);
      else maximum = Math.min(maximum, ratio);
      if (minimum > maximum) return false;
    }
    return true;
  });
}

function haveCompatiblePortSemantics(
  source: EditorToolConnectionPort,
  target: EditorToolConnectionPort,
): boolean {
  return (
    (source.role === "outlet" || source.role === "bidirectional") &&
    (target.role === "inlet" || target.role === "bidirectional") &&
    source.category === target.category &&
    (source.medium === undefined || target.medium === undefined || source.medium === target.medium)
  );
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
): EditorToolExecutorPort<TDocument> {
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
    const current = snapshot();
    const nodeCount = current.nodes.length;
    const selectedCount = current.selectedNodeIds.length;
    const underlay = current.canvas.underlay
      ? createEditorToolCanvasUnderlayObservation(current.canvas.underlay)
      : null;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: underlay
        ? `工作区包含 ${nodeCount} 个节点，当前选择 ${selectedCount} 个，含 ${underlay.kind.toUpperCase()} 底图（${underlay.width}×${underlay.height}，第 ${underlay.page} 页，${underlay.visible ? "可见" : "隐藏"}）。`
        : `工作区包含 ${nodeCount} 个节点，当前选择 ${selectedCount} 个。`,
      data: {
        documentRevision: current.documentRevision,
        snapshotRevision: current.snapshotRevision,
        nodeCount,
        selectedCount,
        materialCount: current.materials.length,
        underlay,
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
      "underlay",
    ];
    const current = snapshot();
    const canvas = current.canvas;
    const settings: Record<string, unknown> = {};
    for (const field of fields) {
      if (field === "sizeMode") settings.sizeMode = canvas.sizeMode;
      else if (field === "fixedSize") settings.fixedSize = structuredClone(canvas.fixedSize);
      else if (field === "backgroundColor") settings.backgroundColor = canvas.backgroundColor;
      else if (field === "grid") settings.grid = structuredClone(canvas.grid);
      else if (field === "snapping") {
        settings.snapping = { enabled: current.snapping.enabled };
      } else if (field === "underlay") {
        settings.underlay = canvas.underlay
          ? createEditorToolCanvasUnderlayObservation(canvas.underlay)
          : null;
      }
    }
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `读取 ${fields.length} 个画布设置字段。`,
      data: { documentRevision: current.documentRevision, settings },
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

  function connectionPage(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.find" | "connections.get" }>,
    connections: readonly EditorToolTopologicalConnection[],
  ): TopologyAgentEditorToolResult {
    const offset = pageOffset(toolCall.arguments.cursor);
    if (offset === undefined) {
      return parseAgentEditorToolResultV4({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "分页游标无效。",
        data: {
          documentRevision: snapshot().documentRevision,
          error: {
            code: "invalid_route_input",
            message: "Pagination cursor is invalid.",
            details: {},
          },
        },
      }) as TopologyAgentEditorToolResult;
    }
    const limit = toolCall.arguments.limit ?? 20;
    const items = connections
      .slice(offset, offset + limit)
      .map((connection) =>
        projectConnection(connection, toolCall.arguments.fields ?? DEFAULT_CONNECTION_FIELDS),
      );
    const nextOffset = offset + items.length;
    return parseAgentEditorToolResultV4({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `找到 ${connections.length} 条拓扑连接，返回 ${items.length} 条。`,
      data: {
        documentRevision: snapshot().documentRevision,
        items,
        total: connections.length,
        ...(nextOffset < connections.length ? { nextCursor: String(nextOffset) } : {}),
      },
    }) as TopologyAgentEditorToolResult;
  }

  function connectionEndpointCandidate(
    connection: EditorToolTopologicalConnection,
    query: Extract<TopologyModelToolCall, { name: "connections.find" }>["arguments"]["query"],
  ) {
    const endpoints = [connection.source, connection.target];
    const endpoint =
      endpoints.find(
        (candidate) =>
          (!query?.endpointNodeIds || query.endpointNodeIds.includes(candidate.nodeId)) &&
          (!query?.endpointPortIds || query.endpointPortIds.includes(candidate.portId)),
      ) ?? connection.source;
    const node = snapshot().nodes.find((candidate) => candidate.id === endpoint.nodeId);
    const observedPort = node?.connectionPorts?.find(
      (candidate) => candidate.portId === endpoint.portId,
    );
    if (!observedPort) return undefined;
    const sourceNode = snapshot().nodes.find(
      (candidate) => candidate.id === connection.source.nodeId,
    );
    const targetNode = snapshot().nodes.find(
      (candidate) => candidate.id === connection.target.nodeId,
    );
    const sourcePort = sourceNode?.connectionPorts?.find(
      (candidate) => candidate.portId === connection.source.portId,
    );
    const targetPort = targetNode?.connectionPorts?.find(
      (candidate) => candidate.portId === connection.target.portId,
    );
    if (
      !sourcePort ||
      !targetPort ||
      !sourcePort.occupied ||
      !targetPort.occupied ||
      sourcePort.occupiedByConnectionId !== connection.id ||
      targetPort.occupiedByConnectionId !== connection.id ||
      !haveCompatiblePortSemantics(sourcePort, targetPort)
    ) {
      return undefined;
    }
    return { connection, observedPort, sourceNode, targetNode };
  }

  function compatibleFreePortPairs(
    query: Extract<TopologyModelToolCall, { name: "connections.find" }>["arguments"]["query"],
  ): CompatiblePortPair[] {
    const requestedNodeIds = query?.endpointNodeIds ? new Set(query.endpointNodeIds) : undefined;
    const requestedPortIds = query?.endpointPortIds ? new Set(query.endpointPortIds) : undefined;
    const ports = snapshot().nodes.flatMap((node) =>
      (node.connectionPorts ?? [])
        .filter(
          (port) =>
            !port.occupied &&
            (!requestedNodeIds || requestedNodeIds.has(node.id)) &&
            (!requestedPortIds || requestedPortIds.has(port.portId)),
        )
        .map((port) => ({ node, port })),
    );
    const sources = ports.filter(
      ({ port }) => port.role === "outlet" || port.role === "bidirectional",
    );
    const targets = ports.filter(
      ({ port }) => port.role === "inlet" || port.role === "bidirectional",
    );
    const pairs: CompatiblePortPair[] = [];

    for (const source of sources) {
      for (const target of targets) {
        if (source.node.id === target.node.id) continue;
        if (!haveCompatiblePortSemantics(source.port, target.port)) continue;
        if (
          source.port.role === "bidirectional" &&
          target.port.role === "bidirectional" &&
          `${source.node.id}\0${source.port.portId}` > `${target.node.id}\0${target.port.portId}`
        ) {
          continue;
        }
        pairs.push({
          sourceNode: source.node,
          sourcePort: source.port,
          targetNode: target.node,
          targetPort: target.port,
        });
        if (pairs.length > 50) return pairs;
      }
    }
    return pairs;
  }

  function resolveFreePortPair(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.find" }>,
  ): TopologyAgentEditorToolResult {
    const pairs = compatibleFreePortPairs(toolCall.arguments.query);
    if (pairs.length > 50) {
      return parseAgentEditorToolResultV4({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "rejected",
        summary: "候选端口组合超过 50 个，请收紧查询条件。",
        data: {
          documentRevision: snapshot().documentRevision,
          error: {
            code: "too_many_target_candidates",
            message: "Port clarification is limited to 50 candidates.",
          },
        },
      }) as TopologyAgentEditorToolResult;
    }
    if (pairs.length > 1) {
      const firstPair = pairs[0];
      if (!firstPair) throw new Error("Expected at least two compatible port pairs.");
      const sharedSource = pairs.every(
        ({ sourcePort }) =>
          sourcePort.nodeId === firstPair.sourcePort.nodeId &&
          sourcePort.portId === firstPair.sourcePort.portId,
      );
      const sharedTarget = pairs.every(
        ({ targetPort }) =>
          targetPort.nodeId === firstPair.targetPort.nodeId &&
          targetPort.portId === firstPair.targetPort.portId,
      );
      const candidates = pairs.map((pair, index) => {
        const port = sharedSource || !sharedTarget ? pair.targetPort : pair.sourcePort;
        return {
          candidateId: `candidate-${index + 1}`,
          targetId: port.nodeId,
          portId: port.portId,
          label: `${index + 1}. ${pair.sourceNode.name} / ${pair.sourcePort.name} -> ${pair.targetNode.name} / ${pair.targetPort.name}`,
          role: port.role,
          category: port.category,
          ...(port.medium === undefined ? {} : { medium: port.medium }),
          occupied: port.occupied,
          worldPosition: { ...port.worldPosition },
        };
      });
      options.port.showHighlights({
        toolCallId: toolCall.toolCallId,
        documentRevision: snapshot().documentRevision,
        candidates,
      });
      return parseAgentEditorToolResultV4({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "needs_clarification",
        summary: `找到 ${candidates.length} 个兼容的空闲端口组合，需要选择目标。`,
        data: { documentRevision: snapshot().documentRevision, candidates },
      }) as TopologyAgentEditorToolResult;
    }

    const items = pairs.map(({ sourcePort, targetPort }) => ({
      source: { nodeId: sourcePort.nodeId, portId: sourcePort.portId },
      target: { nodeId: targetPort.nodeId, portId: targetPort.portId },
    }));
    return parseAgentEditorToolResultV4({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: items.length === 1 ? "已解析唯一的兼容空闲端口组合。" : "没有兼容的空闲端口组合。",
      data: {
        documentRevision: snapshot().documentRevision,
        items,
        total: items.length,
      },
    }) as TopologyAgentEditorToolResult;
  }

  function findConnections(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.find" }>,
  ): TopologyAgentEditorToolResult {
    const { query = {}, resolveTarget = false } = toolCall.arguments;
    const resolvesFreePorts =
      resolveTarget &&
      (query.endpointNodeIds !== undefined || query.endpointPortIds !== undefined) &&
      query.connectionIds === undefined &&
      query.routeNodeIds === undefined &&
      query.intersects === undefined;
    if (resolvesFreePorts) return resolveFreePortPair(toolCall);

    const requestedConnectionIds = query.connectionIds ? new Set(query.connectionIds) : undefined;
    const matches = (snapshot().topologicalConnections ?? []).filter((connection) => {
      const endpoints = [connection.source, connection.target];
      if (requestedConnectionIds && !requestedConnectionIds.has(connection.id)) return false;
      if (
        query.endpointNodeIds &&
        !endpoints.some((endpoint) => query.endpointNodeIds?.includes(endpoint.nodeId))
      ) {
        return false;
      }
      if (
        query.endpointPortIds &&
        !endpoints.some((endpoint) => query.endpointPortIds?.includes(endpoint.portId))
      ) {
        return false;
      }
      if (query.routeNodeIds && !query.routeNodeIds.includes(connection.routeNodeId)) return false;
      if (query.intersects && !routeIntersects(connection, query.intersects)) return false;
      return true;
    });

    if (resolveTarget) {
      const resolved = matches.flatMap((connection) => {
        const candidate = connectionEndpointCandidate(connection, query);
        return candidate ? [candidate] : [];
      });
      if (resolved.length > 50) {
        return parseAgentEditorToolResultV4({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "rejected",
          summary: `候选端口有 ${resolved.length} 个，请收紧查询条件。`,
          data: {
            documentRevision: snapshot().documentRevision,
            error: {
              code: "too_many_target_candidates",
              message: "Port clarification is limited to 50 candidates.",
            },
          },
        }) as TopologyAgentEditorToolResult;
      }
      if (resolved.length > 1) {
        const candidates = resolved.map(
          ({ connection, observedPort, sourceNode, targetNode }, index) => ({
            candidateId: `candidate-${index + 1}`,
            targetId: observedPort.nodeId,
            portId: observedPort.portId,
            label: `${index + 1}. ${sourceNode?.name ?? connection.source.nodeId} -> ${targetNode?.name ?? connection.target.nodeId}`,
            role: observedPort.role,
            category: observedPort.category,
            ...(observedPort.medium === undefined ? {} : { medium: observedPort.medium }),
            occupied: observedPort.occupied,
            ...(observedPort.occupiedByConnectionId === undefined
              ? {}
              : { occupiedByConnectionId: observedPort.occupiedByConnectionId }),
            worldPosition: { ...observedPort.worldPosition },
          }),
        );
        options.port.showHighlights({
          toolCallId: toolCall.toolCallId,
          documentRevision: snapshot().documentRevision,
          candidates,
        });
        return parseAgentEditorToolResultV4({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "needs_clarification",
          summary: `找到 ${candidates.length} 个符合条件的连接端口，需要选择目标。`,
          data: { documentRevision: snapshot().documentRevision, candidates },
        }) as TopologyAgentEditorToolResult;
      }
      return connectionPage(
        toolCall,
        resolved.map(({ connection }) => connection),
      );
    }
    return connectionPage(toolCall, matches);
  }

  function getConnections(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.get" }>,
  ): TopologyAgentEditorToolResult {
    const connectionsById = new Map(
      (snapshot().topologicalConnections ?? []).map((connection) => [connection.id, connection]),
    );
    return connectionPage(
      toolCall,
      toolCall.arguments.connectionIds.flatMap((id) => {
        const connection = connectionsById.get(id);
        return connection ? [connection] : [];
      }),
    );
  }

  type SupportedTopologyMutationToolCall = Extract<
    TopologyModelToolCall,
    {
      name:
        | "connections.create"
        | "connections.promote"
        | "connections.reconnect"
        | "connections.reroute"
        | "connections.create_branch";
    }
  >;
  type SupportedTopologyMutationToolResult = Extract<
    TopologyAgentEditorToolResult,
    {
      name:
        | "connections.create"
        | "connections.promote"
        | "connections.reconnect"
        | "connections.reroute"
        | "connections.create_branch";
    }
  >;

  function topologyWaypoints(
    toolCall: Exclude<SupportedTopologyMutationToolCall, { name: "connections.create_branch" }>,
  ) {
    return toolCall.arguments.waypoints?.map((waypoint, index) => ({
      id: `${toolCall.toolCallId}:waypoint:${index + 1}`,
      position: { ...waypoint.worldPosition },
    }));
  }

  function executeTopologyMutation(
    toolCall: SupportedTopologyMutationToolCall,
    context: AgentClientToolExecutionContext,
    createCommand: (batchId: string) => EditorToolCommand,
    summaries: { changed: string; noop: string; failed: string },
  ): SupportedTopologyMutationToolResult {
    const beforeRevision = snapshot().documentRevision;
    if (toolCall.arguments.expectedRevision !== beforeRevision) {
      return parseAgentEditorToolResultV4({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "revision_conflict",
        summary: `目标基于 revision ${toolCall.arguments.expectedRevision}，当前文档为 ${beforeRevision}。`,
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "stale_revision",
            message: "Resolved topology targets are stale.",
            details: {},
          },
        },
      }) as SupportedTopologyMutationToolResult;
    }
    if (!context.batchId) {
      return parseAgentEditorToolResultV4({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "持久拓扑写入缺少执行批次。",
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "missing_execution_batch",
            message: "Execution Batch is required.",
            details: {},
          },
        },
      }) as SupportedTopologyMutationToolResult;
    }

    const execution = options.port.executeCommand(createCommand(context.batchId));
    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      return parseAgentEditorToolResultV4({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: summaries.failed,
        data: {
          documentRevision,
          error: execution.domainError ?? {
            code: "topology_command_failed",
            message: execution.message,
            details: {},
          },
        },
      }) as SupportedTopologyMutationToolResult;
    }
    const output = execution.status === "changed" ? execution.output : undefined;
    const branchData =
      toolCall.name === "connections.create_branch"
        ? {
            fittingNodeId: output?.fittingNodeId ?? "",
            connectionIds: [...(output?.connectionIds ?? [])],
            routeNodeIds: [...(output?.routeNodeIds ?? [])],
          }
        : {};
    return parseAgentEditorToolResultV4({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: execution.status === "changed" ? "changed" : "noop",
      summary: execution.status === "changed" ? summaries.changed : summaries.noop,
      data: {
        previousDocumentRevision: beforeRevision,
        documentRevision,
        affectedNodeIds: [...(output?.affectedNodeIds ?? [])],
        affectedConnectionIds: [...(output?.affectedConnectionIds ?? [])],
        affectedRouteNodeIds: [...(output?.affectedRouteNodeIds ?? [])],
        ...branchData,
      },
    }) as SupportedTopologyMutationToolResult;
  }

  function createTopologyConnection(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.create" }>,
    context: AgentClientToolExecutionContext,
  ): Extract<TopologyAgentEditorToolResult, { name: "connections.create" }> {
    return executeTopologyMutation(
      toolCall,
      context,
      (batchId) => ({
        kind: "connections.create",
        batchId,
        source: { ...toolCall.arguments.source },
        target: { ...toolCall.arguments.target },
        ...(toolCall.arguments.routeMode === undefined
          ? {}
          : { routeMode: toolCall.arguments.routeMode }),
        ...(toolCall.arguments.waypoints === undefined
          ? {}
          : { waypoints: topologyWaypoints(toolCall) }),
      }),
      {
        changed: "拓扑连接已创建。",
        noop: "拓扑连接未发生变化。",
        failed: "拓扑连接创建失败。",
      },
    ) as Extract<TopologyAgentEditorToolResult, { name: "connections.create" }>;
  }

  function promoteVisualConnection(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.promote" }>,
    context: AgentClientToolExecutionContext,
  ): Extract<TopologyAgentEditorToolResult, { name: "connections.promote" }> {
    return executeTopologyMutation(
      toolCall,
      context,
      (batchId) => ({
        kind: "connections.promote",
        batchId,
        visualPipeNodeId: toolCall.arguments.visualPipeNodeId,
        source: { ...toolCall.arguments.source },
        target: { ...toolCall.arguments.target },
        ...(toolCall.arguments.routeMode === undefined
          ? {}
          : { routeMode: toolCall.arguments.routeMode }),
        ...(toolCall.arguments.waypoints === undefined
          ? {}
          : { waypoints: topologyWaypoints(toolCall) }),
      }),
      {
        changed: "视觉连接已升级为拓扑连接。",
        noop: "视觉连接升级未发生变化。",
        failed: "视觉连接升级失败。",
      },
    ) as Extract<TopologyAgentEditorToolResult, { name: "connections.promote" }>;
  }

  function reconnectTopologyConnection(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.reconnect" }>,
    context: AgentClientToolExecutionContext,
  ): Extract<TopologyAgentEditorToolResult, { name: "connections.reconnect" }> {
    return executeTopologyMutation(
      toolCall,
      context,
      (batchId) => ({
        kind: "connections.reconnect",
        batchId,
        connectionId: toolCall.arguments.connectionId,
        endpoint: toolCall.arguments.endpoint,
        replacement: { ...toolCall.arguments.replacement },
        ...(toolCall.arguments.routeMode === undefined
          ? {}
          : { routeMode: toolCall.arguments.routeMode }),
        ...(toolCall.arguments.waypoints === undefined
          ? {}
          : { waypoints: topologyWaypoints(toolCall) }),
      }),
      {
        changed: "拓扑连接端点已重连。",
        noop: "拓扑连接端点未发生变化。",
        failed: "拓扑连接重连失败。",
      },
    ) as Extract<TopologyAgentEditorToolResult, { name: "connections.reconnect" }>;
  }

  function rerouteTopologyConnection(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.reroute" }>,
    context: AgentClientToolExecutionContext,
  ): Extract<TopologyAgentEditorToolResult, { name: "connections.reroute" }> {
    return executeTopologyMutation(
      toolCall,
      context,
      (batchId) => ({
        kind: "connections.reroute",
        batchId,
        connectionId: toolCall.arguments.connectionId,
        ...(toolCall.arguments.routeMode === undefined
          ? {}
          : { routeMode: toolCall.arguments.routeMode }),
        ...(toolCall.arguments.waypoints === undefined
          ? {}
          : { waypoints: topologyWaypoints(toolCall) }),
      }),
      {
        changed: "拓扑连接已重新布线。",
        noop: "拓扑连接路线未发生变化。",
        failed: "拓扑连接重新布线失败。",
      },
    ) as Extract<TopologyAgentEditorToolResult, { name: "connections.reroute" }>;
  }

  function createTopologyBranch(
    toolCall: Extract<TopologyModelToolCall, { name: "connections.create_branch" }>,
    context: AgentClientToolExecutionContext,
  ): Extract<TopologyAgentEditorToolResult, { name: "connections.create_branch" }> {
    return executeTopologyMutation(
      toolCall,
      context,
      (batchId) => ({
        kind: "connections.create_branch",
        batchId,
        fittingMaterialType: toolCall.arguments.fittingMaterialType,
        worldPosition: { ...toolCall.arguments.worldPosition },
        connections: toolCall.arguments.connections.map((connection, connectionIndex) => ({
          source: { ...connection.source },
          target: { ...connection.target },
          ...(connection.routeMode === undefined ? {} : { routeMode: connection.routeMode }),
          ...(connection.waypoints === undefined
            ? {}
            : {
                waypoints: connection.waypoints.map((waypoint, waypointIndex) => ({
                  id: `${toolCall.toolCallId}:connection:${connectionIndex + 1}:waypoint:${waypointIndex + 1}`,
                  position: { ...waypoint.worldPosition },
                })),
              }),
        })),
      }),
      {
        changed: "拓扑分支已创建。",
        noop: "拓扑分支未发生变化。",
        failed: "拓扑分支创建失败。",
      },
    ) as Extract<TopologyAgentEditorToolResult, { name: "connections.create_branch" }>;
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

  function motionError(
    toolCall: Extract<
      AgentEditorToolCall,
      {
        name:
          | "motion.inspect"
          | "motion.rules.find"
          | "motion.fields.list"
          | "motion.templates.list"
          | "motion.batch.preview"
          | "motion.scenario.preview"
          | "motion.audit";
      }
    >,
    status: "failed" | "rejected",
    code: string,
    summary: string,
    message: string,
    details?: Readonly<Record<string, unknown>>,
  ): AgentEditorToolResult {
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status,
      summary,
      data: {
        documentRevision: snapshot().documentRevision,
        error: {
          code,
          message,
          ...(details && Object.keys(details).length > 0 ? { details } : {}),
        },
      },
    });
  }

  function resolveSingleMotionTarget(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.inspect" | "motion.fields.list" }>,
    optionsInput: {
      targetId?: string;
      query?: {
        name?: string;
        nameMatch?: "exact" | "contains";
        types?: readonly string[];
        selected?: boolean;
      };
    },
  ): { node: EditorToolNode } | { result: AgentEditorToolResult } {
    const current = snapshot();
    if (optionsInput.targetId !== undefined) {
      const target = current.nodes.find((node) => node.id === optionsInput.targetId);
      if (!target) {
        return {
          result: motionError(
            toolCall,
            "failed",
            "target_not_found",
            `未找到节点 ${optionsInput.targetId}。`,
            `Node ${optionsInput.targetId} was not found.`,
          ),
        };
      }
      return { node: target };
    }

    const query = optionsInput.query ?? {};
    const selectedIds = new Set(current.selectedNodeIds);
    const nameMatch = query.nameMatch ?? "contains";
    const normalizedName = query.name?.toLocaleLowerCase();
    const matches = current.nodes.filter((node) => {
      if (query.types && !query.types.includes(node.type)) return false;
      if (query.selected !== undefined && selectedIds.has(node.id) !== query.selected) return false;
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

    if (matches.length === 0) {
      return {
        result: motionError(
          toolCall,
          "failed",
          "target_not_found",
          "未找到符合条件的画布对象。",
          "No canvas object matched the query.",
        ),
      };
    }
    if (matches.length > 50) {
      return {
        result: motionError(
          toolCall,
          "rejected",
          "too_many_target_candidates",
          `候选对象有 ${matches.length} 个，请收紧查询条件。`,
          "Target clarification is limited to 50 candidates.",
        ),
      };
    }
    if (matches.length > 1) {
      const nameCounts = new Map<string, number>();
      for (const node of matches) {
        nameCounts.set(node.name, (nameCounts.get(node.name) ?? 0) + 1);
      }
      const candidates = matches.map((node, index) => {
        const suffix = (nameCounts.get(node.name) ?? 0) > 1 ? ` (${node.id})` : "";
        return {
          candidateId: `candidate-${index + 1}`,
          targetId: node.id,
          label: `${index + 1}. ${node.name}${suffix}`,
        };
      });
      options.port.showHighlights({
        toolCallId: toolCall.toolCallId,
        documentRevision: current.documentRevision,
        candidates,
      });
      return {
        result: parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "needs_clarification",
          summary: `找到 ${matches.length} 个符合条件的节点，请先确认目标对象。`,
          data: { documentRevision: current.documentRevision, candidates },
        }),
      };
    }
    return { node: matches[0]! };
  }

  function summarizeMotionInspection(data: MotionInspectResultData): string {
    const target = data.resolvedTarget;
    const reasonLabels: Record<MotionDiagnosticReason["code"], string> = {
      missing_speed: "缺转速",
      rule_overridden: "被覆盖",
      playback_paused: "已暂停",
      static_mode: "静态模式",
      reduced_motion: "减少运动",
      design_mode: "设计态静止",
      rule_disabled: "已禁用",
      missing_part: "缺部件",
      condition_delayed: "条件延迟",
      waiting_for_data: "等待首包",
      feedback_offline: "设备离线",
      feedback_stopped: "设备停机",
      feedback_issue: "反馈异常",
      style_degraded: "样式降级",
      rule_unmatched: "未命中",
      auth_paused: "授权暂停",
      value_redacted: "原值受限",
    };
    const distinctReasons = [
      ...new Set(
        data.diagnostics.reasons.map((reason) => reasonLabels[reason.code] ?? reason.code),
      ),
    ];
    const reasonText =
      distinctReasons.length > 0 ? distinctReasons.join("、") : "当前未发现阻断性异常";
    const summary = `已解析目标 ${target.name} (${target.id})：${reasonText}。`;
    return summary.length <= 500 ? summary : summary.slice(0, 497) + "...";
  }

  function inspectMotion(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.inspect" }>,
  ): AgentEditorToolResult {
    const motionPort = options.port.motion;
    if (!motionPort) {
      return motionError(
        toolCall,
        "failed",
        "motion_inspection_unavailable",
        "当前编辑器未提供动效诊断查询能力。",
        "Motion inspection port is not available.",
      );
    }
    const hasTargetId = toolCall.arguments.targetId !== undefined;
    const hasQuery = toolCall.arguments.query !== undefined;
    if (hasTargetId === hasQuery) {
      return motionError(
        toolCall,
        "failed",
        "invalid_motion_query",
        "motion.inspect 必须且只能提供 targetId 或 query 之一。",
        "Provide either targetId or query, not both or neither.",
      );
    }
    const resolved = resolveSingleMotionTarget(toolCall, toolCall.arguments);
    if ("result" in resolved) return resolved.result;
    const observation = motionPort.inspectNode(resolved.node.id);
    if (!observation) {
      return motionError(
        toolCall,
        "failed",
        "target_not_found",
        `未找到节点 ${resolved.node.id}。`,
        `Node ${resolved.node.id} was not found.`,
      );
    }
    const data: MotionInspectResultData = {
      documentRevision: snapshot().documentRevision,
      ...structuredClone(observation),
    };
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: summarizeMotionInspection(data),
      data,
    });
  }

  function findMotionRules(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.rules.find" }>,
  ): AgentEditorToolResult {
    const motionPort = options.port.motion;
    if (!motionPort) {
      return motionError(
        toolCall,
        "failed",
        "motion_inspection_unavailable",
        "当前编辑器未提供动效规则查询能力。",
        "Motion inspection port is not available.",
      );
    }
    const offset = pageOffset(toolCall.arguments.cursor);
    if (offset === undefined) {
      return motionError(
        toolCall,
        "failed",
        "invalid_cursor",
        "分页游标无效。",
        "Pagination cursor is invalid.",
      );
    }
    const all = motionPort.findRules(toolCall.arguments.query ?? {});
    const limit = toolCall.arguments.limit ?? 20;
    const items = all.slice(offset, offset + limit).map((item) => structuredClone(item));
    const nextOffset = offset + items.length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `找到 ${all.length} 条动效规则，返回 ${items.length} 条。`,
      data: {
        documentRevision: snapshot().documentRevision,
        items,
        total: all.length,
        ...(nextOffset < all.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function listMotionFields(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.fields.list" }>,
  ): AgentEditorToolResult {
    const motionPort = options.port.motion;
    if (!motionPort) {
      return motionError(
        toolCall,
        "failed",
        "motion_inspection_unavailable",
        "当前编辑器未提供动效字段查询能力。",
        "Motion inspection port is not available.",
      );
    }
    const offset = pageOffset(toolCall.arguments.cursor);
    if (offset === undefined) {
      return motionError(
        toolCall,
        "failed",
        "invalid_cursor",
        "分页游标无效。",
        "Pagination cursor is invalid.",
      );
    }
    const hasTargetId = toolCall.arguments.targetId !== undefined;
    const hasQuery = toolCall.arguments.query !== undefined;
    const hasConnectionId = toolCall.arguments.connectionId !== undefined;
    const hasDeviceId = toolCall.arguments.deviceId !== undefined;
    const hasDevicePair = hasConnectionId && hasDeviceId;
    if (
      (hasTargetId && hasQuery) ||
      hasConnectionId !== hasDeviceId ||
      (!hasTargetId && !hasQuery && !hasDevicePair && !toolCall.arguments.includeConnections)
    ) {
      return motionError(
        toolCall,
        "failed",
        "invalid_motion_query",
        "motion.fields.list 参数不合法：targetId 与 query 互斥，connectionId/deviceId 须成对提供。",
        "Invalid motion.fields.list arguments.",
      );
    }
    let resolvedNodeId: string | undefined;
    if (hasTargetId || hasQuery) {
      const resolved = resolveSingleMotionTarget(toolCall, toolCall.arguments);
      if ("result" in resolved) return resolved.result;
      resolvedNodeId = resolved.node.id;
    }
    const observation = motionPort.listFields({
      ...(resolvedNodeId === undefined ? {} : { nodeId: resolvedNodeId }),
      ...(toolCall.arguments.connectionId === undefined
        ? {}
        : { connectionId: toolCall.arguments.connectionId }),
      ...(toolCall.arguments.deviceId === undefined
        ? {}
        : { deviceId: toolCall.arguments.deviceId }),
      ...(toolCall.arguments.includeConnections === undefined
        ? {}
        : { includeConnections: toolCall.arguments.includeConnections }),
    });
    const limit = toolCall.arguments.limit ?? 20;
    const fields = observation.fields
      .slice(offset, offset + limit)
      .map((field) => structuredClone(field));
    const nextOffset = offset + fields.length;
    const redactedCount = observation.fields.filter((field) => !field.valueVisible).length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary:
        redactedCount > 0
          ? `读取 ${fields.length}/${observation.fields.length} 个字段（共 ${redactedCount} 项原值未授权，仅返回获准摘要）。`
          : `读取 ${fields.length}/${observation.fields.length} 个字段。`,
      data: {
        documentRevision: snapshot().documentRevision,
        ...structuredClone({
          ...observation,
          fields,
        }),
        total: observation.fields.length,
        ...(nextOffset < observation.fields.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function listMotionTemplates(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.templates.list" }>,
  ): AgentEditorToolResult {
    const motionPort = options.port.motion;
    if (!motionPort) {
      return motionError(
        toolCall,
        "failed",
        "motion_inspection_unavailable",
        "当前编辑器未提供动效模板查询能力。",
        "Motion inspection port is not available.",
      );
    }
    const offset = pageOffset(toolCall.arguments.cursor);
    if (offset === undefined) {
      return motionError(
        toolCall,
        "failed",
        "invalid_cursor",
        "分页游标无效。",
        "Pagination cursor is invalid.",
      );
    }
    const observation = motionPort.listTemplates({
      ...(toolCall.arguments.kind === undefined ? {} : { kind: toolCall.arguments.kind }),
      ...(toolCall.arguments.name === undefined ? {} : { name: toolCall.arguments.name }),
      ...(toolCall.arguments.templateId === undefined
        ? {}
        : { templateId: toolCall.arguments.templateId }),
      ...(toolCall.arguments.nodeId === undefined ? {} : { nodeId: toolCall.arguments.nodeId }),
    });
    const limit = toolCall.arguments.limit ?? 20;
    const items = observation.items
      .slice(offset, offset + limit)
      .map((item) => structuredClone(item));
    const nextOffset = offset + items.length;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: `找到 ${observation.items.length} 个预设/模板，缺失引用 ${observation.missingReferences.length} 处。`,
      data: {
        documentRevision: snapshot().documentRevision,
        items,
        missingReferences: structuredClone(observation.missingReferences),
        total: observation.items.length,
        ...(nextOffset < observation.items.length ? { nextCursor: String(nextOffset) } : {}),
      },
    });
  }

  function previewMotionBatch(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.batch.preview" }>,
  ): AgentEditorToolResult {
    const motionPort = options.port.motion;
    if (!motionPort?.previewBatch) {
      return motionError(
        toolCall,
        "failed",
        "motion_batch_preview_unavailable",
        "当前编辑器未提供批量动效预检能力。",
        "Motion batch preview port is not available.",
      );
    }
    const current = snapshot();
    const preview = motionPort.previewBatch({
      ...toolCall.arguments,
      selectedNodeIds: current.selectedNodeIds,
    });
    if (!preview.ok) {
      return motionError(
        toolCall,
        preview.status,
        preview.error.code,
        preview.error.message,
        preview.error.message,
        preview.error.details,
      );
    }
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: preview.summary,
      data: {
        documentRevision: current.documentRevision,
        ...structuredClone(preview.data),
      },
    });
  }

  function previewMotionScenario(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.scenario.preview" }>,
  ): AgentEditorToolResult {
    const motionPort = options.port.motion;
    if (!motionPort?.previewScenario) {
      return motionError(
        toolCall,
        "failed",
        "motion_scenario_preview_unavailable",
        "当前编辑器未提供联动演示/模拟场景预检能力。",
        "Motion scenario preview port is not available.",
      );
    }
    const current = snapshot();
    const preview = motionPort.previewScenario(toolCall.arguments.plan);
    if (!preview.ok) {
      return motionError(
        toolCall,
        preview.status,
        preview.error.code,
        preview.error.message,
        preview.error.message,
        preview.error.details,
      );
    }
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: preview.summary,
      data: {
        documentRevision: current.documentRevision,
        ...structuredClone(preview.data),
      },
    });
  }

  function auditMotion(
    toolCall: Extract<AgentEditorToolCall, { name: "motion.audit" }>,
  ): AgentEditorToolResult {
    const motionPort = options.port.motion;
    if (!motionPort?.audit) {
      return motionError(
        toolCall,
        "failed",
        "motion_audit_unavailable",
        "当前编辑器未提供工程风险审计能力。",
        "Motion audit port is not available.",
      );
    }
    const current = snapshot();
    const audit = motionPort.audit(toolCall.arguments);
    if (!audit.ok) {
      return motionError(
        toolCall,
        audit.status,
        audit.error.code,
        audit.error.message,
        audit.error.message,
        audit.error.details,
      );
    }
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: audit.summary,
      data: {
        documentRevision: current.documentRevision,
        ...structuredClone(audit.data),
      },
    });
  }

  function canWrite(): boolean {
    return options.port.canWrite?.() ?? true;
  }

  function finalizeScenarioOutputResult<
    TName extends "motion.sequence.apply" | "motion.scenario.save",
    TOutput extends object,
  >(params: {
    toolCall: { toolCallId: string; name: TName };
    executionStatus: "changed" | "no-op";
    beforeRevision: number;
    documentRevision: number;
    output: TOutput | undefined;
    incompleteCode: string;
    incompleteMessage: string;
    summaries: { changed: string; noop: string; failed: string };
  }): AgentEditorToolResult {
    if (!params.output) {
      return parseAgentEditorToolResult({
        toolCallId: params.toolCall.toolCallId,
        name: params.toolCall.name,
        status: "failed",
        summary: params.summaries.failed,
        data: {
          documentRevision: params.documentRevision,
          error: { code: params.incompleteCode, message: params.incompleteMessage },
        },
      });
    }
    return parseAgentEditorToolResult({
      toolCallId: params.toolCall.toolCallId,
      name: params.toolCall.name,
      status: params.executionStatus === "changed" ? "changed" : "noop",
      summary:
        params.executionStatus === "changed" ? params.summaries.changed : params.summaries.noop,
      data: {
        previousDocumentRevision: params.beforeRevision,
        documentRevision: params.documentRevision,
        ...structuredClone(params.output),
      },
    });
  }

  function buildMotionMutationCommand(
    toolCall: Extract<
      AgentEditorToolCall,
      {
        name:
          | "motion.rotation.set"
          | "motion.style.upsert"
          | "motion.preset.apply"
          | "motion.rule.delete"
          | "motion.preset.save"
          | "motion.batch.apply"
          | "motion.sequence.apply"
          | "motion.scenario.save";
      }
    >,
    batchId: string,
  ): { command: EditorToolCommand; summaries: { changed: string; noop: string; failed: string } } {
    if (toolCall.name === "motion.rotation.set") {
      const { expectedRevision: _r, fencingToken: _t, ...args } = toolCall.arguments;
      void _r;
      void _t;
      return {
        command: { kind: "motion.rotation.set", batchId, ...args },
        summaries: {
          changed: `已${args.operation === "create" ? "创建" : "更新"}对象 ${args.targetId} 的旋转规则。`,
          noop: `对象 ${args.targetId} 的旋转规则无变化。`,
          failed: `无法更新对象 ${args.targetId} 的旋转规则。`,
        },
      };
    }
    if (toolCall.name === "motion.style.upsert") {
      const { expectedRevision: _r, fencingToken: _t, ...args } = toolCall.arguments;
      void _r;
      void _t;
      return {
        command: { kind: "motion.style.upsert", batchId, ...args },
        summaries: {
          changed: `已配置对象 ${args.targetId} 的样式规则「${args.rule.name}」。`,
          noop: `对象 ${args.targetId} 的样式规则「${args.rule.name}」无变化。`,
          failed: `无法配置对象 ${args.targetId} 的样式规则。`,
        },
      };
    }
    if (toolCall.name === "motion.preset.apply") {
      const { expectedRevision: _r, fencingToken: _t, ...args } = toolCall.arguments;
      void _r;
      void _t;
      return {
        command: { kind: "motion.preset.apply", batchId, ...args },
        summaries: {
          changed: `已更新对象 ${args.targetId} 的预设/模板配置。`,
          noop: `对象 ${args.targetId} 的预设/模板配置无变化。`,
          failed: `无法应用动效预设/模板。`,
        },
      };
    }
    if (toolCall.name === "motion.preset.save") {
      const { sourceNodeId, name, kind: entryKind } = toolCall.arguments;
      const kindLabel = entryKind === "template" ? "共享模板" : "独立预设";
      return {
        command: { kind: "motion.preset.save", batchId, sourceNodeId, name, entryKind },
        summaries: {
          changed: `已创建${kindLabel}「${name}」。`,
          noop: `${kindLabel}「${name}」无变化。`,
          failed: `无法创建${kindLabel}「${name}」。`,
        },
      };
    }
    if (toolCall.name === "motion.batch.apply") {
      const { expectedRevision: _r, fencingToken: _t, ...args } = toolCall.arguments;
      void _r;
      void _t;
      return {
        command: { kind: "motion.batch.apply", batchId, ...args },
        summaries: {
          changed: `已将动效批量应用至 ${args.targetIds.length} 个对象。`,
          noop: `批量动效目标无变化。`,
          failed: `无法执行批量动效应用。`,
        },
      };
    }
    if (toolCall.name === "motion.sequence.apply") {
      const { expectedRevision: _r, fencingToken: _t, ...args } = toolCall.arguments;
      void _r;
      void _t;
      return {
        command: { kind: "motion.sequence.apply", batchId, ...args },
        summaries: {
          changed: `已应用 ${args.steps.length} 个模拟演示序列步骤。`,
          noop: `模拟演示序列无变化。`,
          failed: `无法应用模拟演示序列。`,
        },
      };
    }
    if (toolCall.name === "motion.scenario.save") {
      const { expectedRevision: _r, fencingToken: _t, ...args } = toolCall.arguments;
      void _r;
      void _t;
      return {
        command: { kind: "motion.scenario.save", batchId, ...args },
        summaries: {
          changed: `已保存模拟场景「${args.name}」。`,
          noop: `模拟场景「${args.name}」无变化。`,
          failed: `无法保存模拟场景「${args.name}」。`,
        },
      };
    }
    const { expectedRevision: _r, fencingToken: _t, ...args } = toolCall.arguments;
    void _r;
    void _t;
    return {
      command: { kind: "motion.rule.delete", batchId, ...args },
      summaries: {
        changed: `已删除对象 ${args.targetId} 的 ${args.ruleKind} 规则。`,
        noop: `对象 ${args.targetId} 的 ${args.ruleKind} 规则无变化。`,
        failed: `无法删除对象 ${args.targetId} 的动效规则。`,
      },
    };
  }

  function executeMotionMutation(
    toolCall: Extract<
      AgentEditorToolCall,
      {
        name:
          | "motion.rotation.set"
          | "motion.style.upsert"
          | "motion.preset.apply"
          | "motion.rule.delete"
          | "motion.preset.save"
          | "motion.batch.apply"
          | "motion.sequence.apply"
          | "motion.scenario.save";
      }
    >,
    context: AgentClientToolExecutionContext,
  ): AgentEditorToolResult {
    options.port.breakHistoryMerge();
    const { command, summaries } = buildMotionMutationCommand(toolCall, context.batchId ?? "");
    const beforeRevision = snapshot().documentRevision;
    if (toolCall.arguments.expectedRevision !== beforeRevision) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "revision_conflict",
        summary: `目标基于 revision ${toolCall.arguments.expectedRevision}，当前文档为 ${beforeRevision}。`,
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "stale_revision",
            message: "Resolved motion target is stale.",
            details: {
              expectedRevision: toolCall.arguments.expectedRevision,
              documentRevision: beforeRevision,
            },
          },
        },
      });
    }
    if (!context.batchId) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: "持久动效写入缺少执行批次。",
        data: {
          documentRevision: beforeRevision,
          error: {
            code: "missing_execution_batch",
            message: "Execution Batch is required.",
            details: {},
          },
        },
      });
    }
    const execution = options.port.executeCommand(command);
    const documentRevision = snapshot().documentRevision;
    if (execution.status === "failed") {
      const domainError = execution.domainError;
      const details = domainError?.details;
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "failed",
        summary: domainError?.message ?? summaries.failed,
        data: {
          documentRevision,
          error: {
            code: domainError?.code ?? "motion_command_failed",
            message: domainError?.message ?? execution.message,
            ...(details && Object.keys(details).length > 0 ? { details } : {}),
          },
        },
      });
    }
    if (toolCall.name === "motion.preset.save") {
      const savedOutput =
        execution.status === "changed" ? execution.output?.motionPresetSave : undefined;
      if (!savedOutput) {
        return parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "failed",
          summary: summaries.failed,
          data: {
            documentRevision,
            error: {
              code: "motion_preset_save_incomplete",
              message: "Missing preset save output from editor port.",
            },
          },
        });
      }
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: execution.status === "changed" ? "changed" : "noop",
        summary: execution.status === "changed" ? summaries.changed : summaries.noop,
        data: {
          previousDocumentRevision: beforeRevision,
          documentRevision,
          ...structuredClone(savedOutput),
        },
      });
    }
    if (toolCall.name === "motion.batch.apply") {
      const batchOutput =
        execution.status === "changed" ? execution.output?.motionBatchApply : undefined;
      const appliedTargetIds = batchOutput
        ? [...batchOutput.appliedTargetIds]
        : execution.status === "changed"
          ? [...toolCall.arguments.targetIds]
          : [];
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: execution.status === "changed" ? "changed" : "noop",
        summary: execution.status === "changed" ? summaries.changed : summaries.noop,
        data: {
          previousDocumentRevision: beforeRevision,
          documentRevision,
          appliedTargetIds,
          appliedCount: batchOutput?.appliedCount ?? appliedTargetIds.length,
          sourceKind: batchOutput?.sourceKind ?? toolCall.arguments.source.kind,
          ...(batchOutput?.entryId === undefined ? {} : { entryId: batchOutput.entryId }),
          ...(batchOutput?.entryVersion === undefined
            ? {}
            : { entryVersion: batchOutput.entryVersion }),
          referenceChanges: batchOutput?.referenceChanges ?? {
            attached: 0,
            updated: 0,
            detached: 0,
            replaced: 0,
            unchanged: appliedTargetIds.length,
            skippedConflict: 0,
          },
          ...(batchOutput?.skippedTargetIds === undefined
            ? {}
            : { skippedTargetIds: [...batchOutput.skippedTargetIds] }),
        },
      });
    }
    if (toolCall.name === "motion.sequence.apply") {
      return finalizeScenarioOutputResult({
        toolCall,
        executionStatus: execution.status,
        beforeRevision,
        documentRevision,
        output: execution.output?.motionSequenceApply,
        incompleteCode: "motion_sequence_apply_incomplete",
        incompleteMessage: "Missing sequence apply output from editor port.",
        summaries,
      });
    }
    if (toolCall.name === "motion.scenario.save") {
      return finalizeScenarioOutputResult({
        toolCall,
        executionStatus: execution.status,
        beforeRevision,
        documentRevision,
        output: execution.output?.motionScenarioSave,
        incompleteCode: "motion_scenario_save_incomplete",
        incompleteMessage: "Missing scenario save output from editor port.",
        summaries,
      });
    }
    const motionOutput = execution.status === "changed" ? execution.output?.motion : undefined;
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: execution.status === "changed" ? "changed" : "noop",
      summary: execution.status === "changed" ? summaries.changed : summaries.noop,
      data: {
        previousDocumentRevision: beforeRevision,
        documentRevision,
        targetId: motionOutput?.targetId ?? toolCall.arguments.targetId,
        ...(motionOutput?.ruleKind === undefined ? {} : { ruleKind: motionOutput.ruleKind }),
        ...(motionOutput?.ruleId === undefined ? {} : { ruleId: motionOutput.ruleId }),
        ...(motionOutput?.appliedSource === undefined
          ? {}
          : { appliedSource: motionOutput.appliedSource }),
        ...(motionOutput?.templateRef === undefined
          ? {}
          : { templateRef: motionOutput.templateRef }),
      },
    });
  }

  function execute(
    candidate: AgentEditorToolCall,
    context: AgentClientToolExecutionContext = {},
  ): AgentEditorToolResult {
    const toolCall = parseAgentEditorToolCall(candidate);
    if (isPersistentCanvasToolCall(toolCall) && !canWrite()) {
      return parseAgentEditorToolResult({
        toolCallId: toolCall.toolCallId,
        name: toolCall.name,
        status: "rejected",
        summary: "当前处于只读或非编辑模式，禁止执行画布写入。",
        data: {
          documentRevision: snapshot().documentRevision,
          error: {
            code: "read_only_mode",
            message: "Write operations are disabled in read-only or non-edit mode.",
          },
        },
      });
    }
    if (toolCall.name === "motion.inspect") return inspectMotion(toolCall);
    if (toolCall.name === "motion.rules.find") return findMotionRules(toolCall);
    if (toolCall.name === "motion.fields.list") return listMotionFields(toolCall);
    if (toolCall.name === "motion.templates.list") return listMotionTemplates(toolCall);
    if (toolCall.name === "motion.batch.preview") return previewMotionBatch(toolCall);
    if (toolCall.name === "motion.scenario.preview") return previewMotionScenario(toolCall);
    if (toolCall.name === "motion.audit") return auditMotion(toolCall);
    if (
      toolCall.name === "motion.rotation.set" ||
      toolCall.name === "motion.style.upsert" ||
      toolCall.name === "motion.preset.apply" ||
      toolCall.name === "motion.rule.delete" ||
      toolCall.name === "motion.preset.save" ||
      toolCall.name === "motion.batch.apply" ||
      toolCall.name === "motion.sequence.apply" ||
      toolCall.name === "motion.scenario.save"
    ) {
      return executeMotionMutation(toolCall, context);
    }
    if (toolCall.name === "connections.find") return findConnections(toolCall);
    if (toolCall.name === "connections.get") return getConnections(toolCall);
    if (toolCall.name === "connections.create") {
      options.port.breakHistoryMerge();
      return createTopologyConnection(toolCall, context);
    }
    if (toolCall.name === "connections.promote") {
      options.port.breakHistoryMerge();
      return promoteVisualConnection(toolCall, context);
    }
    if (toolCall.name === "connections.reconnect") {
      options.port.breakHistoryMerge();
      return reconnectTopologyConnection(toolCall, context);
    }
    if (toolCall.name === "connections.reroute") {
      options.port.breakHistoryMerge();
      return rerouteTopologyConnection(toolCall, context);
    }
    if (toolCall.name === "connections.create_branch") {
      options.port.breakHistoryMerge();
      return createTopologyBranch(toolCall, context);
    }
    const activeToolCall = toolCall;
    if (isPersistentCanvasToolCall(activeToolCall)) options.port.breakHistoryMerge();
    if (activeToolCall.name === "workspace.get_summary") return workspaceSummary(activeToolCall);
    if (activeToolCall.name === "canvas.get_settings") return canvasSettings(activeToolCall);
    if (activeToolCall.name === "nodes.find") return findNodes(activeToolCall);
    if (activeToolCall.name === "nodes.get") return getNodes(activeToolCall);
    if (activeToolCall.name === "selection.get") return getSelection(activeToolCall);
    if (activeToolCall.name === "materials.list") return listMaterials(activeToolCall);
    if (activeToolCall.name === "history.get_summary") return historySummary(activeToolCall);
    if (activeToolCall.name === "selection.set") return setSelection(activeToolCall);
    if (activeToolCall.name === "nodes.create") return createNode(activeToolCall, context);
    if (activeToolCall.name === "pipes.create") return createPipe(activeToolCall, context);
    if (activeToolCall.name === "nodes.duplicate") return duplicateNodes(activeToolCall, context);
    if (activeToolCall.name === "nodes.delete") return deleteNodes(activeToolCall, context);
    if (
      activeToolCall.name === "nodes.set_name" ||
      activeToolCall.name === "nodes.set_text" ||
      activeToolCall.name === "nodes.set_appearance" ||
      activeToolCall.name === "nodes.set_visibility"
    ) {
      return modifyNodeContent(activeToolCall, context);
    }
    if (activeToolCall.name === "canvas.update_settings") {
      return updateCanvasSettings(activeToolCall, context);
    }
    if (activeToolCall.name === "history.undo" || activeToolCall.name === "history.redo") {
      return navigateHistory(activeToolCall, context);
    }
    return arrangeNodes(activeToolCall, context);
  }

  return {
    execute,
    canWrite,
    getDocumentRevision: () => snapshot().documentRevision,
    getDocumentNodeCount: () => snapshot().nodes.length,
    exportDocument: () => options.port.exportDocument(),
    restoreDocument: (document) => (canWrite() ? options.port.restoreDocument(document) : false),
    rollbackLatestBatchEntry: (batchId) =>
      canWrite() ? options.port.rollbackLatestBatchEntry(batchId) : false,
    canUndoBatch: (batchId) => (canWrite() ? options.port.canUndoBatch(batchId) : false),
    undoBatch: (batchId) => (canWrite() ? options.port.undoBatch(batchId) : false),
    clearHighlights: () => options.port.clearHighlights(),
  };
}
