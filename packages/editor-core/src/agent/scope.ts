import type { EditorDocument, NodeInstance, PipePoint } from "../types/schema";

import type { AgentValidationIssue, AgentWorldRect } from "./types";

export type AgentCanvasTarget =
  | { kind: "selection"; nodeIds: string[] }
  | { kind: "rect"; rect: AgentWorldRect };

export type AgentTargetSummary =
  | {
      kind: "selection";
      requestedNodeIds: string[];
      missingNodeIds: string[];
    }
  | {
      kind: "rect";
      rect: AgentWorldRect;
    };

export interface AgentWorldBounds extends AgentWorldRect {
  right: number;
  bottom: number;
}

export interface AgentPipeScopeSummary {
  id: string;
  scope: "writable" | "readonly" | "risky_readonly";
  bounds: AgentWorldBounds;
  points: PipePoint[];
  riskCodes: Array<"crosses_target_boundary" | "unknown_endpoint_relation">;
}

export interface AgentScopeSkippedSummary {
  kind: "node" | "pipe" | "target";
  id?: string;
  safeSummary: string;
}

export interface AgentScopeClassification {
  target: AgentTargetSummary;
  writableNodeIds: string[];
  readonlyNodeIds: string[];
  affectedPipes: AgentPipeScopeSummary[];
  warnings: AgentValidationIssue[];
  skipped: AgentScopeSkippedSummary[];
}

function warning(params: {
  code: AgentValidationIssue["code"];
  safeSummary: string;
  path?: string;
  received?: string;
}): AgentValidationIssue {
  return {
    code: params.code,
    severity: "warning",
    safeSummary: params.safeSummary,
    path: params.path,
    received: params.received,
  };
}

export function isAgentPipeNode(node: NodeInstance): boolean {
  return node.type === "pipe_path" && node.geometryData?.kind === "pipe_path";
}

export function getAgentNodeWorldBounds(node: NodeInstance): AgentWorldBounds {
  const width = Math.abs(node.visual.width * node.visual.scaleX);
  const height = Math.abs(node.visual.height * node.visual.scaleY);
  const x = node.visual.scaleX >= 0 ? node.visual.x : node.visual.x - width;
  const y = node.visual.scaleY >= 0 ? node.visual.y : node.visual.y - height;
  return {
    x,
    y,
    width,
    height,
    right: x + width,
    bottom: y + height,
  };
}

export function getAgentPipeWorldPoints(node: NodeInstance): PipePoint[] {
  if (!isAgentPipeNode(node)) return [];
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return [];
  return geometry.points.map((point) => ({
    x: node.visual.x + point.x,
    y: node.visual.y + point.y,
  }));
}

export function getAgentPipeWorldBounds(node: NodeInstance): AgentWorldBounds {
  const points = getAgentPipeWorldPoints(node);
  if (points.length === 0) return getAgentNodeWorldBounds(node);

  const first = points[0];
  if (!first) return getAgentNodeWorldBounds(node);

  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;

  for (const point of points.slice(1)) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    right: maxX,
    bottom: maxY,
  };
}

function rectToBounds(rect: AgentWorldRect): AgentWorldBounds {
  const minX = Math.min(rect.x, rect.x + rect.width);
  const maxX = Math.max(rect.x, rect.x + rect.width);
  const minY = Math.min(rect.y, rect.y + rect.height);
  const maxY = Math.max(rect.y, rect.y + rect.height);
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    right: maxX,
    bottom: maxY,
  };
}

function boundsInside(inner: AgentWorldBounds, outer: AgentWorldBounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.right <= outer.right &&
    inner.bottom <= outer.bottom
  );
}

function boundsIntersect(a: AgentWorldBounds, b: AgentWorldBounds): boolean {
  return a.x <= b.right && a.right >= b.x && a.y <= b.bottom && a.bottom >= b.y;
}

function invalidRect(rect: AgentWorldRect): boolean {
  return (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width === 0 ||
    rect.height === 0
  );
}

function classifySelectionTarget(
  document: EditorDocument,
  nodeIds: string[],
): AgentScopeClassification {
  const requestedNodeIds = Array.from(new Set(nodeIds));
  const nodeMap = new Map(document.nodes.map((node) => [node.id, node]));
  const missingNodeIds = requestedNodeIds.filter((id) => !nodeMap.has(id));
  const selectedIds = new Set(requestedNodeIds.filter((id) => nodeMap.has(id)));
  const warnings: AgentValidationIssue[] = [];

  if (requestedNodeIds.length === 0) {
    warnings.push(
      warning({
        code: "empty_target",
        path: "target.nodeIds",
        safeSummary: "Agent target selection is empty; no writable canvas nodes were inferred.",
      }),
    );
  }
  for (const id of missingNodeIds) {
    warnings.push(
      warning({
        code: "node_not_found",
        path: "target.nodeIds",
        received: id,
        safeSummary: `Agent target references missing node "${id}".`,
      }),
    );
  }

  const writableNodeIds: string[] = [];
  const readonlyNodeIds: string[] = [];
  const affectedPipes: AgentPipeScopeSummary[] = [];

  for (const node of document.nodes) {
    if (isAgentPipeNode(node)) {
      const selected = selectedIds.has(node.id);
      affectedPipes.push({
        id: node.id,
        scope: selected ? "writable" : "readonly",
        bounds: getAgentPipeWorldBounds(node),
        points: getAgentPipeWorldPoints(node),
        riskCodes: ["unknown_endpoint_relation"],
      });
      continue;
    }

    if (selectedIds.has(node.id)) writableNodeIds.push(node.id);
    else readonlyNodeIds.push(node.id);
  }

  return {
    target: { kind: "selection", requestedNodeIds, missingNodeIds },
    writableNodeIds,
    readonlyNodeIds,
    affectedPipes,
    warnings,
    skipped: [],
  };
}

function classifyRectTarget(
  document: EditorDocument,
  rect: AgentWorldRect,
): AgentScopeClassification {
  const warnings: AgentValidationIssue[] = [];
  const skipped: AgentScopeSkippedSummary[] = [];
  if (invalidRect(rect)) {
    warnings.push(
      warning({
        code: "invalid_canvas_target",
        path: "target.rect",
        safeSummary: "Agent target rect must contain finite non-zero dimensions.",
      }),
    );
  }

  const targetBounds = rectToBounds(rect);
  const writableNodeIds: string[] = [];
  const readonlyNodeIds: string[] = [];
  const affectedPipes: AgentPipeScopeSummary[] = [];

  for (const node of document.nodes) {
    const isPipe = isAgentPipeNode(node);
    const bounds = isPipe ? getAgentPipeWorldBounds(node) : getAgentNodeWorldBounds(node);
    const intersects = boundsIntersect(bounds, targetBounds);
    const inside = boundsInside(bounds, targetBounds);

    if (isPipe) {
      if (!intersects) continue;
      const riskCodes: AgentPipeScopeSummary["riskCodes"] = ["unknown_endpoint_relation"];
      if (!inside) riskCodes.unshift("crosses_target_boundary");
      affectedPipes.push({
        id: node.id,
        scope: inside ? "readonly" : "risky_readonly",
        bounds,
        points: getAgentPipeWorldPoints(node),
        riskCodes,
      });
      continue;
    }

    if (inside) writableNodeIds.push(node.id);
    else if (intersects) {
      readonlyNodeIds.push(node.id);
      skipped.push({
        kind: "node",
        id: node.id,
        safeSummary: `Node "${node.id}" only partially intersects the target rect and is readonly.`,
      });
    } else {
      readonlyNodeIds.push(node.id);
    }
  }

  if (writableNodeIds.length === 0) {
    warnings.push(
      warning({
        code: "empty_target",
        path: "target.rect",
        safeSummary: "Agent target rect does not fully contain any writable non-pipe nodes.",
      }),
    );
  }

  return {
    target: { kind: "rect", rect: targetBounds },
    writableNodeIds,
    readonlyNodeIds,
    affectedPipes,
    warnings,
    skipped,
  };
}

export function classifyAgentCanvasScope(
  document: EditorDocument,
  target: AgentCanvasTarget,
): AgentScopeClassification {
  if (target.kind === "selection") return classifySelectionTarget(document, target.nodeIds);
  return classifyRectTarget(document, target.rect);
}
