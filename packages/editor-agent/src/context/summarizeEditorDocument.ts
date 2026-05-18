import {
  collectRequiredBindingKeys,
  fallbackRenderTypeForNodeType,
  requiresMaterialDefinition,
} from "@ek-aiot/2d-editor-core";
import type {
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeVisualRule,
} from "@ek-aiot/2d-editor-core";

import type {
  AgentBindingSummary,
  AgentCanvasSummary,
  AgentDatasetSummary,
  AgentDeviceBindingSummary,
  AgentDocumentSummary,
  AgentMaterialResolution,
  AgentNodeSummary,
  AgentPipeFlowSummary,
  AgentRuntimeRuleSummary,
} from "../types";

const SECRET_KEY_PATTERN = /(authorization|cookie|token|secret|password|apikey|api-key|x-api-key)/i;

function trim(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

export function isProtocolV1BindingKey(key: string): boolean {
  if (key.length === 0) return false;
  if (key !== key.trim()) return false;

  const first = key.indexOf(":");
  const last = key.lastIndexOf(":");

  if (first <= 0 || first >= key.length - 1) return false;
  return first === last;
}

export function buildDevicePropertyKey(params: {
  deviceId?: string;
  propertyId?: string;
}): string | undefined {
  const deviceId = trim(params.deviceId);
  const propertyId = trim(params.propertyId);
  if (deviceId.length === 0 || propertyId.length === 0) return undefined;

  const key = `${deviceId}:${propertyId}`;
  return isProtocolV1BindingKey(key) ? key : undefined;
}

function summarizeDeviceBinding(node: NodeInstance): AgentDeviceBindingSummary {
  const deviceId = trim(node.businessData.deviceInfo.deviceId);
  return {
    isBound: node.businessData.deviceInfo.isBound,
    deviceId: deviceId.length > 0 ? deviceId : undefined,
    deviceName: trim(node.businessData.deviceInfo.deviceName) || undefined,
    hasUsableDeviceId: deviceId.length > 0,
  };
}

function summarizeDataBinding(
  binding: DataBindingItem,
  deviceId: string | undefined,
): AgentBindingSummary {
  return {
    id: binding.id,
    propertyId: binding.propertyId,
    propertyName: trim(binding.propertyName) || undefined,
    runtimeKey: buildDevicePropertyKey({ deviceId, propertyId: binding.propertyId }),
    visible: binding.relativeVisual.visible,
    format: {
      unit: trim(binding.format.unit) || undefined,
      precision: binding.format.precision,
    },
  };
}

function summarizeRuntimeRule(
  rule: RuntimeVisualRule,
  deviceId: string | undefined,
): AgentRuntimeRuleSummary {
  return {
    id: rule.id,
    propertyId: rule.propertyId,
    target: rule.target,
    mode: rule.mode,
    caseCount: rule.cases.length,
    runtimeKey: buildDevicePropertyKey({ deviceId, propertyId: rule.propertyId }),
  };
}

function summarizePipeFlow(node: NodeInstance): AgentPipeFlowSummary | undefined {
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return undefined;

  return {
    enabled: geometry.flowEnabled === true,
    flowBindingKey: trim(geometry.flowBindingKey) || undefined,
    flowSpeedMode: geometry.flowSpeedMode,
    flowSpeedBindingKey: trim(geometry.flowSpeedBindingKey) || undefined,
    activeValueCount: geometry.flowActiveValues?.length ?? 0,
    reverseValueCount: geometry.flowReverseValues?.length ?? 0,
  };
}

function resolveMaterial(params: {
  nodeType: string;
  materials: readonly MaterialItem[] | undefined;
}): Pick<AgentNodeSummary, "materialResolution" | "renderType"> {
  const renderType = fallbackRenderTypeForNodeType(params.nodeType) ?? undefined;
  if (!requiresMaterialDefinition(params.nodeType)) {
    return { materialResolution: "built-in", renderType };
  }

  if (!params.materials) return { materialResolution: "unknown" };

  const material = params.materials.find((item) => item.type === params.nodeType);
  if (!material) return { materialResolution: "missing" };

  return {
    materialResolution: "known",
    renderType: material.defaultVisual.renderType,
  };
}

export function summarizeNode(
  node: NodeInstance,
  materials?: readonly MaterialItem[],
): AgentNodeSummary {
  const deviceId = trim(node.businessData.deviceInfo.deviceId) || undefined;
  const rules = node.runtimeStyle?.visualRules ?? [];
  const material = resolveMaterial({ nodeType: node.type, materials });

  return {
    id: node.id,
    name: node.name,
    type: node.type,
    materialResolution: material.materialResolution,
    renderType: material.renderType,
    visual: {
      x: node.visual.x,
      y: node.visual.y,
      width: node.visual.width,
      height: node.visual.height,
      rotation: node.visual.rotation,
      zIndex: node.visual.zIndex,
      scaleX: node.visual.scaleX,
      scaleY: node.visual.scaleY,
      opacity: node.visual.opacity,
      visible: node.visual.visible,
    },
    deviceBinding: summarizeDeviceBinding(node),
    dataBindings: node.businessData.dataBindings.map((binding) =>
      summarizeDataBinding(binding, deviceId),
    ),
    runtimeRules: rules.map((rule) => summarizeRuntimeRule(rule, deviceId)),
    pipeFlow: summarizePipeFlow(node),
  };
}

export function summarizeRuntimeDataset(dataset: RuntimeHttpDataset): AgentDatasetSummary {
  const query = dataset.request.query;
  const headers = dataset.request.headers;

  return {
    id: dataset.id,
    name: dataset.name,
    enabled: dataset.enabled,
    method: dataset.request.method,
    urlConfigured: trim(dataset.request.url).length > 0,
    includeRequiredKeys: dataset.request.includeRequiredKeys,
    requiredKeysParamNameConfigured: trim(dataset.request.requiredKeysParamName).length > 0,
    mappingMode: dataset.mapping.mode,
    queryParamCount: query.length,
    enabledQueryParamCount: query.filter((entry) => entry.enabled).length,
    headerCount: headers.length,
    enabledHeaderCount: headers.filter((entry) => entry.enabled).length,
    hasBodyJson: trim(dataset.request.bodyJson).length > 0,
  };
}

export function summarizeDocument(
  document: EditorDocument,
  selectedNodeIds: readonly string[] = [],
): AgentDocumentSummary {
  const nodes = document.nodes;
  const nodeCountsByType: Record<string, number> = {};
  let hiddenNodeCount = 0;
  let dataBindingCount = 0;
  let runtimeRuleCount = 0;
  let pipeFlowEnabledCount = 0;

  for (const node of nodes) {
    nodeCountsByType[node.type] = (nodeCountsByType[node.type] ?? 0) + 1;
    if (!node.visual.visible) hiddenNodeCount += 1;
    dataBindingCount += node.businessData.dataBindings.length;
    runtimeRuleCount += node.runtimeStyle?.visualRules?.length ?? 0;
    if (node.geometryData?.kind === "pipe_path" && node.geometryData.flowEnabled === true) {
      pipeFlowEnabledCount += 1;
    }
  }

  const datasets = document.runtimeDatasets ?? [];
  const selectedNodeSet = new Set(nodes.map((node) => node.id));
  const selectedNodeCount = selectedNodeIds.filter((id) => selectedNodeSet.has(id)).length;
  const requiredBindingKeys = collectRequiredBindingKeys(document);

  return {
    schemaVersion: document.schemaVersion,
    canvas: summarizeCanvas(document),
    nodeCount: nodes.length,
    nodeCountsByType,
    hiddenNodeCount,
    dataBindingCount,
    runtimeRuleCount,
    pipeFlowEnabledCount,
    datasetCount: datasets.length,
    enabledDatasetCount: datasets.filter((dataset) => dataset.enabled).length,
    selectedNodeCount,
    requiredBindingKeys: {
      count: requiredBindingKeys.length,
      keys: requiredBindingKeys,
    },
  };
}

export function summarizeCanvas(document: EditorDocument): AgentCanvasSummary {
  return {
    sizeMode: document.canvas.sizeMode,
    fixedSize: {
      width: document.canvas.fixedSize.width,
      height: document.canvas.fixedSize.height,
    },
    backgroundColor: document.canvas.backgroundColor,
    grid: {
      enabled: document.canvas.grid.enabled,
      size: document.canvas.grid.size,
    },
  };
}

function sanitizeDatasetEntryValue(params: { key: string; value: string }): string {
  if (SECRET_KEY_PATTERN.test(params.key)) return "[redacted]";
  if (SECRET_KEY_PATTERN.test(params.value)) return "[redacted]";
  return params.value;
}

function sanitizeDatasetUrl(url: string): string {
  if (SECRET_KEY_PATTERN.test(url)) return "[redacted url]";
  return url;
}

export function sanitizeEditorDocumentForAgent(document: EditorDocument): EditorDocument {
  const clone = structuredClone(document) as EditorDocument;
  for (const dataset of clone.runtimeDatasets ?? []) {
    dataset.request.url = sanitizeDatasetUrl(dataset.request.url);
    dataset.request.query = dataset.request.query.map((entry) => ({
      ...entry,
      value: sanitizeDatasetEntryValue({ key: entry.key, value: entry.value }),
    }));
    dataset.request.headers = dataset.request.headers.map((entry) => ({
      ...entry,
      value: sanitizeDatasetEntryValue({ key: entry.key, value: entry.value }),
    }));
    if (trim(dataset.request.bodyJson).length > 0) dataset.request.bodyJson = "[redacted body]";
  }
  return clone;
}

export function summarizeKnownMaterialTypes(
  materials: readonly MaterialItem[] | undefined,
): string[] {
  if (!materials) return [];
  return [...new Set(materials.map((item) => item.type))].sort();
}

export function summarizeUnresolvedMaterialTypes(nodes: readonly AgentNodeSummary[]): string[] {
  return [
    ...new Set(
      nodes
        .filter((node) => node.materialResolution === ("missing" satisfies AgentMaterialResolution))
        .map((node) => node.type),
    ),
  ].sort();
}
