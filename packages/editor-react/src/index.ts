export { ReactEditorShell } from "./ReactEditorShell";
export type { ReactEditorShellProps } from "./ReactEditorShell";

export { EditorToolbar } from "./components/EditorToolbar";
export type { EditorToolbarProps, PngPixelRatio } from "./components/EditorToolbar";

export { CanvasHost } from "./CanvasHost";
export type { CanvasHostProps } from "./CanvasHost";

export { ApplyDocumentHistoryPolicy, createEditorController } from "./controller/editorController";
export type {
  ApplyDocumentHistoryPolicy as ApplyDocumentHistoryPolicyType,
  CreateEditorControllerOptions,
  EditorController,
  EditorControllerListener,
  EditorControllerSnapshot,
  EditorDocumentChangeMeta,
} from "./controller/editorController";

export { EditorControllerProvider } from "./controller/editorControllerContext";
export type { EditorControllerProviderProps } from "./controller/editorControllerContext";

export { useEditorController, useEditorSnapshot } from "./hooks/useEditorController";
export { useEditorHotkeys } from "./hooks/useEditorHotkeys";
export type { UseEditorHotkeysOptions } from "./hooks/useEditorHotkeys";
export type {
  ReactEditorAgentApprovalResponse,
  ReactEditorAgentAuditCompleteEvent,
  ReactEditorAgentAuditResult,
  ReactEditorAgentCandidateValidation,
  ReactEditorAgentErrorEvent,
  ReactEditorAgentMaterialSummary,
  ReactEditorAgentPendingProposal,
  ReactEditorAgentProposal,
  ReactEditorAgentProposalAppliedEvent,
  ReactEditorAgentProposalApplyState,
  ReactEditorAgentProposalDeniedEvent,
  ReactEditorAgentProposalStatus,
  ReactEditorAgentRequest,
  ReactEditorAgentRequestContext,
  ReactEditorAgentRequestKind,
  ReactEditorAgentResponse,
  ReactEditorAgentRuntime,
  ReactEditorAgentStatus,
  ReactEditorAgentToolCallSummary,
} from "./types/agent";

export {
  MATERIAL_DND_MIME_TYPE,
  getMaterialDragPayload,
  setMaterialDragPayload,
} from "./utils/materialDnd";

export { builtinMaterials, createBuiltinMaterials } from "./materials";
export {
  MaterialMergeStrategy,
  cloneMaterialItem,
  cloneMaterials,
  resolveReactEditorMaterials,
} from "./materials/resolve";
export type { MaterialMergeStrategy as MaterialMergeStrategyType } from "./materials/resolve";

export {
  RuntimeHttpDatasetMappingMode,
  RuntimeHttpDatasetMethod,
  buildRuntimeDatasetFetchRequest,
  createRuntimeHttpDatasetConnector,
  extractRuntimeDatasetPlaceholders,
  findRuntimeDatasetKeyConflicts,
  mapRuntimeDatasetResponse,
  mergeRuntimeDatasetBindingValues,
  resolveRuntimeDatasetStringTemplate,
} from "@ek-aiot/2d-editor-core";
export type {
  BuildRuntimeDatasetFetchRequestResult,
  MapRuntimeDatasetResponseResult,
  ResolveRuntimeDatasetTemplateResult,
  RuntimeDatasetFetchRequest,
  RuntimeDatasetKeyConflict,
  RuntimeDatasetMappedValues,
  RuntimeDatasetMappingError,
  RuntimeDatasetMappingErrorKind,
  RuntimeDatasetPlaceholderError,
  RuntimeDatasetRequestBuildError,
  RuntimeDatasetRequestBuildErrorKind,
  RuntimeDatasetVariableValue,
  RuntimeDatasetVariableValues,
  RuntimeHttpDataset,
  RuntimeHttpDatasetConnector,
  RuntimeHttpDatasetConnectorError,
  RuntimeHttpDatasetConnectorOptions,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetRequest,
} from "@ek-aiot/2d-editor-core";
