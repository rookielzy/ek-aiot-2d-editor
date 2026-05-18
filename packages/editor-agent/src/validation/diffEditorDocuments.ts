import type {
  DataBindingItem,
  EditorDocument,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeVisualRule,
} from "@ek-aiot/2d-editor-core";

import type {
  AgentAffectedRef,
  AgentDocumentDiffKind,
  AgentDocumentDiffRecord,
  AgentDocumentDiffResult,
  AgentToolRisk,
  DiffEditorDocumentsOptions,
} from "../types";

interface MutableDiffState {
  records: AgentDocumentDiffRecord[];
  nextId: number;
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function nodeRef(node: NodeInstance): AgentAffectedRef {
  return { kind: "node", id: node.id, label: node.name };
}

function pushRecord(state: MutableDiffState, params: Omit<AgentDocumentDiffRecord, "id">): void {
  state.nextId += 1;
  state.records.push({
    id: `${params.kind}-${state.nextId}`,
    ...params,
  });
}

function createMapById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

function findDuplicateIds(items: readonly { id: string }[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) duplicates.add(item.id);
    seen.add(item.id);
  }
  return [...duplicates].sort();
}

function summarizeValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null || value === undefined) return String(value);
  return JSON.stringify(value);
}

function summarizeNode(node: NodeInstance): string {
  return `${node.name || node.id} (${node.type})`;
}

function summarizeBinding(binding: DataBindingItem): string {
  const label = binding.propertyName || binding.id;
  return `${label}:${binding.propertyId || "(blank)"}`;
}

function summarizeRule(rule: RuntimeVisualRule): string {
  return `${rule.target}/${rule.mode}:${rule.propertyId || "(blank)"} cases=${rule.cases.length}`;
}

function summarizeDataset(dataset: RuntimeHttpDataset): string {
  return `${dataset.name || dataset.id} enabled=${dataset.enabled} mode=${dataset.mapping.mode}`;
}

function summarizePipeFlow(node: NodeInstance): string {
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return "none";
  return `enabled=${geometry.flowEnabled === true} key=${geometry.flowBindingKey ?? ""} speedMode=${
    geometry.flowSpeedMode ?? ""
  } speedKey=${geometry.flowSpeedBindingKey ?? ""}`;
}

function compareCanvas(
  state: MutableDiffState,
  current: EditorDocument,
  candidate: EditorDocument,
): void {
  const pairs: Array<{
    path: string;
    before: unknown;
    after: unknown;
    label: string;
  }> = [
    {
      path: "canvas.sizeMode",
      before: current.canvas.sizeMode,
      after: candidate.canvas.sizeMode,
      label: "画布尺寸模式",
    },
    {
      path: "canvas.fixedSize",
      before: current.canvas.fixedSize,
      after: candidate.canvas.fixedSize,
      label: "固定画布尺寸",
    },
    {
      path: "canvas.backgroundColor",
      before: current.canvas.backgroundColor,
      after: candidate.canvas.backgroundColor,
      label: "画布背景色",
    },
    {
      path: "canvas.grid",
      before: current.canvas.grid,
      after: candidate.canvas.grid,
      label: "画布网格",
    },
  ];

  for (const pair of pairs) {
    if (sameValue(pair.before, pair.after)) continue;
    pushRecord(state, {
      kind: "canvas",
      path: pair.path,
      affected: [{ kind: "canvas", label: pair.label }],
      beforeSummary: summarizeValue(pair.before),
      afterSummary: summarizeValue(pair.after),
      risk: "low",
      requiresReview: false,
    });
  }
}

function compareNodeVisual(
  state: MutableDiffState,
  current: NodeInstance,
  candidate: NodeInstance,
): void {
  const currentVisual = {
    x: current.visual.x,
    y: current.visual.y,
    width: current.visual.width,
    height: current.visual.height,
    rotation: current.visual.rotation,
    scaleX: current.visual.scaleX,
    scaleY: current.visual.scaleY,
    opacity: current.visual.opacity,
    visible: current.visual.visible,
    fill: current.visual.fill,
    stroke: current.visual.stroke,
    strokeWidth: current.visual.strokeWidth,
  };
  const candidateVisual = {
    x: candidate.visual.x,
    y: candidate.visual.y,
    width: candidate.visual.width,
    height: candidate.visual.height,
    rotation: candidate.visual.rotation,
    scaleX: candidate.visual.scaleX,
    scaleY: candidate.visual.scaleY,
    opacity: candidate.visual.opacity,
    visible: candidate.visual.visible,
    fill: candidate.visual.fill,
    stroke: candidate.visual.stroke,
    strokeWidth: candidate.visual.strokeWidth,
  };

  if (sameValue(currentVisual, candidateVisual)) return;

  const visibleChanged = current.visual.visible !== candidate.visual.visible;
  pushRecord(state, {
    kind: "nodeVisual",
    path: `nodes.${current.id}.visual`,
    affected: [nodeRef(candidate)],
    beforeSummary: summarizeValue(currentVisual),
    afterSummary: summarizeValue(candidateVisual),
    risk: visibleChanged ? "medium" : "low",
    requiresReview: visibleChanged,
  });
}

function compareDeviceBinding(
  state: MutableDiffState,
  current: NodeInstance,
  candidate: NodeInstance,
): void {
  if (sameValue(current.businessData.deviceInfo, candidate.businessData.deviceInfo)) return;

  const deviceIdChanged =
    current.businessData.deviceInfo.deviceId !== candidate.businessData.deviceInfo.deviceId;
  pushRecord(state, {
    kind: "deviceBinding",
    path: `nodes.${current.id}.businessData.deviceInfo`,
    affected: [nodeRef(candidate)],
    beforeSummary: summarizeValue(current.businessData.deviceInfo),
    afterSummary: summarizeValue(candidate.businessData.deviceInfo),
    risk: deviceIdChanged ? "high" : "medium",
    requiresReview: true,
  });
}

function compareNestedArray<T extends { id: string }>(params: {
  state: MutableDiffState;
  current: readonly T[];
  candidate: readonly T[];
  path: string;
  affectedParent: AgentAffectedRef;
  kind: AgentDocumentDiffKind;
  affectedKind: AgentAffectedRef["kind"];
  summarize: (item: T) => string;
  risk: AgentToolRisk;
}): void {
  const currentById = createMapById(params.current);
  const candidateById = createMapById(params.candidate);

  for (const item of params.current) {
    if (candidateById.has(item.id)) continue;
    pushRecord(params.state, {
      kind: params.kind,
      path: `${params.path}.${item.id}`,
      affected: [params.affectedParent, { kind: params.affectedKind, id: item.id }],
      beforeSummary: params.summarize(item),
      afterSummary: "removed",
      risk: "high",
      requiresReview: true,
    });
  }

  for (const item of params.candidate) {
    const previous = currentById.get(item.id);
    if (!previous) {
      pushRecord(params.state, {
        kind: params.kind,
        path: `${params.path}.${item.id}`,
        affected: [params.affectedParent, { kind: params.affectedKind, id: item.id }],
        beforeSummary: "added",
        afterSummary: params.summarize(item),
        risk: params.risk,
        requiresReview: params.risk !== "low",
      });
      continue;
    }

    if (!sameValue(previous, item)) {
      pushRecord(params.state, {
        kind: params.kind,
        path: `${params.path}.${item.id}`,
        affected: [params.affectedParent, { kind: params.affectedKind, id: item.id }],
        beforeSummary: params.summarize(previous),
        afterSummary: params.summarize(item),
        risk: params.risk,
        requiresReview: params.risk !== "low",
      });
    }
  }
}

function comparePipeFlow(
  state: MutableDiffState,
  current: NodeInstance,
  candidate: NodeInstance,
): void {
  const currentPipe = current.geometryData?.kind === "pipe_path" ? current.geometryData : undefined;
  const candidatePipe =
    candidate.geometryData?.kind === "pipe_path" ? candidate.geometryData : undefined;
  if (sameValue(currentPipe, candidatePipe)) return;

  pushRecord(state, {
    kind: "pipeFlow",
    path: `nodes.${current.id}.geometryData`,
    affected: [nodeRef(candidate), { kind: "pipeFlow", parentId: candidate.id }],
    beforeSummary: summarizePipeFlow(current),
    afterSummary: summarizePipeFlow(candidate),
    risk: "medium",
    requiresReview: true,
  });
}

function compareNodes(
  state: MutableDiffState,
  current: EditorDocument,
  candidate: EditorDocument,
): void {
  const currentById = createMapById(current.nodes);
  const candidateById = createMapById(candidate.nodes);

  for (const node of current.nodes) {
    if (candidateById.has(node.id)) continue;
    pushRecord(state, {
      kind: "nodeRemove",
      path: `nodes.${node.id}`,
      affected: [nodeRef(node)],
      beforeSummary: summarizeNode(node),
      afterSummary: "removed",
      risk: "high",
      requiresReview: true,
    });
  }

  for (const node of candidate.nodes) {
    const previous = currentById.get(node.id);
    if (!previous) {
      pushRecord(state, {
        kind: "nodeAdd",
        path: `nodes.${node.id}`,
        affected: [nodeRef(node)],
        beforeSummary: "added",
        afterSummary: summarizeNode(node),
        risk: "low",
        requiresReview: false,
      });
      continue;
    }

    const previousIndex = current.nodes.findIndex((item) => item.id === node.id);
    const nextIndex = candidate.nodes.findIndex((item) => item.id === node.id);
    if (previousIndex !== nextIndex || previous.visual.zIndex !== node.visual.zIndex) {
      pushRecord(state, {
        kind: "nodeReorder",
        path: `nodes.${node.id}.order`,
        affected: [nodeRef(node)],
        beforeSummary: `index=${previousIndex} zIndex=${previous.visual.zIndex}`,
        afterSummary: `index=${nextIndex} zIndex=${node.visual.zIndex}`,
        risk: "low",
        requiresReview: false,
      });
    }

    if (previous.name !== node.name) {
      pushRecord(state, {
        kind: "nodeName",
        path: `nodes.${node.id}.name`,
        affected: [nodeRef(node)],
        beforeSummary: previous.name,
        afterSummary: node.name,
        risk: "low",
        requiresReview: false,
      });
    }

    if (previous.type !== node.type) {
      pushRecord(state, {
        kind: "nodeType",
        path: `nodes.${node.id}.type`,
        affected: [nodeRef(node)],
        beforeSummary: previous.type,
        afterSummary: node.type,
        risk: "high",
        requiresReview: true,
      });
    }

    compareNodeVisual(state, previous, node);
    compareDeviceBinding(state, previous, node);
    compareNestedArray({
      state,
      current: previous.businessData.dataBindings,
      candidate: node.businessData.dataBindings,
      path: `nodes.${node.id}.businessData.dataBindings`,
      affectedParent: nodeRef(node),
      kind: "dataBinding",
      affectedKind: "binding",
      summarize: summarizeBinding,
      risk: "medium",
    });
    compareNestedArray({
      state,
      current: previous.runtimeStyle?.visualRules ?? [],
      candidate: node.runtimeStyle?.visualRules ?? [],
      path: `nodes.${node.id}.runtimeStyle.visualRules`,
      affectedParent: nodeRef(node),
      kind: "runtimeRule",
      affectedKind: "runtimeRule",
      summarize: summarizeRule,
      risk: "medium",
    });
    comparePipeFlow(state, previous, node);
  }
}

function compareDatasets(
  state: MutableDiffState,
  current: EditorDocument,
  candidate: EditorDocument,
): void {
  compareNestedArray({
    state,
    current: current.runtimeDatasets ?? [],
    candidate: candidate.runtimeDatasets ?? [],
    path: "runtimeDatasets",
    affectedParent: { kind: "document" },
    kind: "runtimeDataset",
    affectedKind: "dataset",
    summarize: summarizeDataset,
    risk: "medium",
  });
}

function finalizeDiff(
  records: readonly AgentDocumentDiffRecord[],
  maxRecords: number,
): AgentDocumentDiffResult {
  const sliced = records.slice(0, maxRecords);
  const omittedCount = Math.max(0, records.length - sliced.length);

  return {
    records: sliced,
    summary: {
      total: records.length,
      highRiskCount: records.filter((record) => record.risk === "high").length,
      destructiveCount: records.filter(
        (record) =>
          record.kind === "nodeRemove" ||
          (record.kind === "runtimeDataset" && record.afterSummary === "removed"),
      ).length,
      truncated: omittedCount > 0,
      omittedCount,
    },
  };
}

export function diffEditorDocuments(options: DiffEditorDocumentsOptions): AgentDocumentDiffResult {
  const maxRecords = Math.max(1, options.maxRecords ?? 200);
  const state: MutableDiffState = { records: [], nextId: 0 };

  const currentDuplicateNodeIds = findDuplicateIds(options.currentDocument.nodes);
  const candidateDuplicateNodeIds = findDuplicateIds(options.candidateDocument.nodes);
  if (currentDuplicateNodeIds.length > 0 || candidateDuplicateNodeIds.length > 0) {
    pushRecord(state, {
      kind: "invalidInput",
      path: "nodes",
      affected: [{ kind: "document" }],
      beforeSummary: `current duplicates: ${currentDuplicateNodeIds.join(",") || "none"}`,
      afterSummary: `candidate duplicates: ${candidateDuplicateNodeIds.join(",") || "none"}`,
      risk: "high",
      requiresReview: true,
    });
    return finalizeDiff(state.records, maxRecords);
  }

  compareCanvas(state, options.currentDocument, options.candidateDocument);
  compareNodes(state, options.currentDocument, options.candidateDocument);
  compareDatasets(state, options.currentDocument, options.candidateDocument);

  return finalizeDiff(state.records, maxRecords);
}
