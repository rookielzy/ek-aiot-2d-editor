import type {
  AgentCapabilityPolicy,
  CanvasAgentClient,
  PlanningProjectionPolicy,
  SafeDataPointCatalog,
} from "@ek-aiot/2d-editor-agent";

export type EditorAgentConfig = {
  readonly client: CanvasAgentClient;
  readonly editorVersion: string;
  readonly materialCatalogRevision: string;
  readonly safeDataPointCatalog: SafeDataPointCatalog;
  readonly policy: AgentCapabilityPolicy;
  readonly projectionPolicy?: PlanningProjectionPolicy;
};
