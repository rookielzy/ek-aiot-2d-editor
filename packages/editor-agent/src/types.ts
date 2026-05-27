import type {
  EditorDocument,
  EditorModeType,
  MaterialItem,
  MaterialRenderType,
  NodeInstance,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetMethodType,
  RuntimeVisualRuleModeType,
  RuntimeVisualRuleTargetType,
} from "@ek-aiot/2d-editor-core";

export type AgentMode = EditorModeType | "unknown";

export type AgentIssueSeverity = "info" | "warning" | "error";

export type AgentIssueCategory =
  | "document"
  | "binding"
  | "runtime-rule"
  | "pipe-flow"
  | "runtime-dataset"
  | "layout"
  | "material"
  | "security"
  | "diff";

export type AgentToolMode = "read" | "proposal" | "write";

export type AgentToolRisk = "none" | "low" | "medium" | "high";

export type AgentMaterialResolution = "known" | "missing" | "built-in" | "unknown";

export type AgentCreationMode = "material_drag" | "point_path";

export interface AgentAffectedRef {
  kind: "document" | "canvas" | "node" | "binding" | "runtimeRule" | "pipeFlow" | "dataset";
  id?: string;
  parentId?: string;
  label?: string;
}

export interface AgentIssue {
  id: string;
  code: string;
  severity: AgentIssueSeverity;
  category: AgentIssueCategory;
  message: string;
  affected: AgentAffectedRef[];
  evidence?: Record<string, string | number | boolean>;
  suggestion?: string;
  risk?: AgentToolRisk;
}

export interface AgentValidationResult {
  ok: boolean;
  issues: AgentIssue[];
  counts: Record<AgentIssueSeverity, number>;
}

export interface AgentHostPropertySummary {
  id: string;
  name?: string;
  valueType?: "string" | "number" | "boolean" | "unknown";
  unit?: string;
}

export interface AgentHostDeviceSummary {
  id: string;
  name?: string;
  properties?: readonly AgentHostPropertySummary[];
}

export interface AgentHostCatalogSummary {
  devices?: readonly AgentHostDeviceSummary[];
  notes?: readonly string[];
}

export interface AgentDatasetMappedValuePreview {
  datasetId: string;
  datasetName?: string;
  keys: readonly string[];
}

export interface AgentCreationCatalogEntry {
  type: string;
  label: string;
  creationMode: AgentCreationMode;
  renderType: MaterialRenderType;
  category?: MaterialItem["category"];
  defaultSize?: {
    width: number;
    height: number;
  };
  tools?: readonly string[];
  minPointCount?: number;
  requiredNodeFields?: readonly string[];
  geometryKind?: "pipe_path";
  proposalHint: string;
}

export interface AgentCreationCatalogSummary {
  total: number;
  items: readonly AgentCreationCatalogEntry[];
}

export interface AgentContextInput {
  document: EditorDocument;
  selectedNodeIds?: readonly string[];
  materials?: readonly MaterialItem[];
  mode?: AgentMode;
  runtimeDatasetVariableNames?: readonly string[];
  datasetMappedValuePreviews?: readonly AgentDatasetMappedValuePreview[];
  hostCatalog?: AgentHostCatalogSummary;
}

export type BuildEditorAgentContextOptions = AgentContextInput;

export interface AgentCanvasSummary {
  sizeMode: EditorDocument["canvas"]["sizeMode"];
  fixedSize: { width: number; height: number };
  backgroundColor: string;
  grid: {
    enabled: boolean;
    size: number;
  };
}

export interface AgentRequiredBindingKeysSummary {
  count: number;
  keys: string[];
}

export interface AgentDeviceBindingSummary {
  isBound: boolean;
  deviceId?: string;
  deviceName?: string;
  hasUsableDeviceId: boolean;
}

export interface AgentBindingSummary {
  id: string;
  propertyId: string;
  propertyName?: string;
  runtimeKey?: string;
  visible: boolean;
  format?: {
    unit?: string;
    precision: number;
  };
}

export interface AgentRuntimeRuleSummary {
  id: string;
  propertyId: string;
  target: RuntimeVisualRuleTargetType;
  mode: RuntimeVisualRuleModeType;
  caseCount: number;
  runtimeKey?: string;
}

export interface AgentPipeFlowSummary {
  enabled: boolean;
  flowBindingKey?: string;
  flowSpeedMode?: "fixed" | "value";
  flowSpeedBindingKey?: string;
  activeValueCount: number;
  reverseValueCount: number;
}

export interface AgentNodeSummary {
  id: string;
  name: string;
  type: string;
  materialResolution: AgentMaterialResolution;
  renderType?: MaterialRenderType;
  visual: Pick<
    NodeInstance["visual"],
    | "x"
    | "y"
    | "width"
    | "height"
    | "rotation"
    | "zIndex"
    | "scaleX"
    | "scaleY"
    | "opacity"
    | "visible"
  >;
  deviceBinding: AgentDeviceBindingSummary;
  dataBindings: AgentBindingSummary[];
  runtimeRules: AgentRuntimeRuleSummary[];
  pipeFlow?: AgentPipeFlowSummary;
}

export interface AgentDatasetSummary {
  id: string;
  name: string;
  enabled: boolean;
  method: RuntimeHttpDatasetMethodType;
  urlConfigured: boolean;
  includeRequiredKeys: boolean;
  requiredKeysParamNameConfigured: boolean;
  mappingMode: RuntimeHttpDatasetMapping["mode"];
  queryParamCount: number;
  enabledQueryParamCount: number;
  headerCount: number;
  enabledHeaderCount: number;
  hasBodyJson: boolean;
}

export interface AgentRuntimeDatasetVariablesSummary {
  count: number;
  names: string[];
}

export interface AgentDocumentSummary {
  schemaVersion: EditorDocument["schemaVersion"];
  canvas: AgentCanvasSummary;
  nodeCount: number;
  nodeCountsByType: Record<string, number>;
  hiddenNodeCount: number;
  dataBindingCount: number;
  runtimeRuleCount: number;
  pipeFlowEnabledCount: number;
  datasetCount: number;
  enabledDatasetCount: number;
  selectedNodeCount: number;
  requiredBindingKeys: AgentRequiredBindingKeysSummary;
}

export interface AgentCapabilityMap {
  readContext: boolean;
  readDocument: boolean;
  listNodes: boolean;
  validateDocument: boolean;
  collectRequiredBindingKeys: boolean;
  diffDocuments: boolean;
  describeChangeProposal: boolean;
  creationCatalog: boolean;
  liveApply: false;
  modelRuntime: false;
  mcpTransport: false;
}

export interface AgentContextSummary {
  mode: AgentMode;
  document: AgentDocumentSummary;
  nodes: AgentNodeSummary[];
  selectedNodes: AgentNodeSummary[];
  missingSelectedNodeIds: string[];
  datasets: AgentDatasetSummary[];
  runtimeDatasetVariables: AgentRuntimeDatasetVariablesSummary;
  materials: {
    supplied: boolean;
    total: number;
    knownTypes: string[];
    unresolvedTypes: string[];
  };
  creationCatalog: AgentCreationCatalogSummary;
  hostCatalog?: AgentHostCatalogSummary;
  capabilities: AgentCapabilityMap;
}

export type AgentDocumentDiffKind =
  | "invalidInput"
  | "canvas"
  | "nodeAdd"
  | "nodeRemove"
  | "nodeReorder"
  | "nodeName"
  | "nodeType"
  | "nodeVisual"
  | "deviceBinding"
  | "dataBinding"
  | "runtimeRule"
  | "pipeFlow"
  | "runtimeDataset";

export interface AgentDocumentDiffRecord {
  id: string;
  kind: AgentDocumentDiffKind;
  path: string;
  affected: AgentAffectedRef[];
  beforeSummary?: string;
  afterSummary?: string;
  risk: AgentToolRisk;
  requiresReview: boolean;
}

export interface AgentDocumentDiffResult {
  records: AgentDocumentDiffRecord[];
  summary: {
    total: number;
    highRiskCount: number;
    destructiveCount: number;
    truncated: boolean;
    omittedCount: number;
  };
}

export interface DiffEditorDocumentsOptions {
  currentDocument: EditorDocument;
  candidateDocument: EditorDocument;
  maxRecords?: number;
}

export interface AgentProposalSummary {
  title?: string;
  rationale?: string;
  diff: AgentDocumentDiffResult;
  requiresApproval: true;
  canApplyLive: false;
}

export interface ValidateEditorDocumentForAgentOptions {
  document: EditorDocument;
  materials?: readonly MaterialItem[];
  datasetMappedValuePreviews?: readonly AgentDatasetMappedValuePreview[];
}

export interface AgentToolInputDescriptor {
  kind: "object";
  required?: readonly string[];
  fields?: readonly {
    name: string;
    type: "boolean" | "number" | "string" | "array" | "object";
    description: string;
  }[];
}

export interface AgentToolDefinition<TInput extends object = object, TOutput = unknown> {
  name: string;
  mcpCompatibleName: string;
  description: string;
  mode: AgentToolMode;
  risk: AgentToolRisk;
  requiresApproval: boolean;
  returnsSensitiveData: false;
  input: AgentToolInputDescriptor;
  execute: (input: TInput) => TOutput | Promise<TOutput>;
}

export interface AgentToolCatalog {
  tools: readonly AgentToolDefinition[];
  getTool: (name: string) => AgentToolDefinition | undefined;
}

export interface CreateEditorAgentToolsOptions {
  getDocument: () => EditorDocument;
  getSelectedNodeIds?: () => readonly string[] | undefined;
  getMaterials?: () => readonly MaterialItem[] | undefined;
  getMode?: () => AgentMode | undefined;
  getRuntimeDatasetVariableNames?: () => readonly string[] | undefined;
  getDatasetMappedValuePreviews?: () => readonly AgentDatasetMappedValuePreview[] | undefined;
  getHostCatalog?: () => AgentHostCatalogSummary | undefined;
  allowReadEditorDocument?: boolean;
}
