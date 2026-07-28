export const CANVAS_PLAN_SCHEMA_VERSION = 1 as const;

export const CANVAS_PLAN_OPERATION_KINDS = [
  "create_devices",
  "update_devices",
  "delete_devices",
  "layout_devices",
  "connect_ports",
  "disconnect_ports",
  "upsert_bindings",
  "delete_bindings",
] as const;

export type CanvasPlanOperationKind = (typeof CANVAS_PLAN_OPERATION_KINDS)[number];
export type PlanLayoutDirection = "row" | "column";
export type PlanLayoutSpacing = "compact" | "normal" | "relaxed";
export type PlanLayoutRegion = "canvas" | "top" | "center" | "bottom" | "left" | "right";

export type ExistingNodeRef = { readonly nodeId: string };
export type NewNodeRef = { readonly planRef: string };
export type CanvasNodeRef = ExistingNodeRef | NewNodeRef;

export type PlanPlacement = {
  readonly direction: PlanLayoutDirection;
  readonly spacing: PlanLayoutSpacing;
  readonly region: PlanLayoutRegion;
};

type CanvasPlanOperationBase = {
  readonly operationId: string;
  readonly dependsOn: readonly string[];
};

export type CreateDevicesOperation = CanvasPlanOperationBase & {
  readonly kind: "create_devices";
  readonly devices: readonly {
    readonly planRef: string;
    readonly materialType: string;
  }[];
  readonly placement: PlanPlacement | null;
};

export type UpdateDevicesOperation = CanvasPlanOperationBase & {
  readonly kind: "update_devices";
  readonly updates: readonly {
    readonly target: CanvasNodeRef;
    readonly name: string;
  }[];
};

export type DeleteDevicesOperation = CanvasPlanOperationBase & {
  readonly kind: "delete_devices";
  readonly targets: readonly CanvasNodeRef[];
};

export type LayoutDevicesOperation = CanvasPlanOperationBase & {
  readonly kind: "layout_devices";
  readonly targets: readonly CanvasNodeRef[];
  readonly direction: PlanLayoutDirection;
  readonly spacing: PlanLayoutSpacing;
  readonly region: PlanLayoutRegion;
};

export type PlanPortEndpoint = {
  readonly node: CanvasNodeRef;
  readonly portId: string;
};

export type ConnectPortsOperation = CanvasPlanOperationBase & {
  readonly kind: "connect_ports";
  readonly connections: readonly {
    readonly source: PlanPortEndpoint;
    readonly target: PlanPortEndpoint;
    readonly spacing: PlanLayoutSpacing;
  }[];
};

export type DisconnectPortsOperation = CanvasPlanOperationBase & {
  readonly kind: "disconnect_ports";
  readonly connections: readonly {
    readonly source: PlanPortEndpoint;
    readonly target: PlanPortEndpoint;
  }[];
};

export type PlanBindingRef = { readonly bindingId: string } | { readonly bindingRef: string };

export type UpsertBindingsOperation = CanvasPlanOperationBase & {
  readonly kind: "upsert_bindings";
  readonly bindings: readonly {
    readonly target: CanvasNodeRef;
    readonly binding: PlanBindingRef;
    readonly dataPointId: string;
  }[];
};

export type DeleteBindingsOperation = CanvasPlanOperationBase & {
  readonly kind: "delete_bindings";
  readonly bindings: readonly {
    readonly target: CanvasNodeRef;
    readonly bindingId: string;
  }[];
};

export type CanvasPlanOperation =
  | CreateDevicesOperation
  | UpdateDevicesOperation
  | DeleteDevicesOperation
  | LayoutDevicesOperation
  | ConnectPortsOperation
  | DisconnectPortsOperation
  | UpsertBindingsOperation
  | DeleteBindingsOperation;

export type PendingBindingIntent = {
  readonly pendingBindingRef: string;
  readonly target: CanvasNodeRef;
  readonly propertyName: string;
  readonly propertyIdHint?: string;
  readonly reason: "no-match" | "ambiguous-match";
};

export type CanvasChangePlanV1 = {
  readonly schemaVersion: typeof CANVAS_PLAN_SCHEMA_VERSION;
  readonly planId: string;
  readonly planningSessionId: string;
  readonly baseDocumentRevision: number;
  readonly baseMaterialCatalogRevision: string;
  readonly intentSummary: string;
  readonly operations: readonly CanvasPlanOperation[];
  readonly unresolvedBindings: readonly PendingBindingIntent[];
};

export type PlanValidationIssueCode =
  | "INVALID_TYPE"
  | "INVALID_VALUE"
  | "MISSING_FIELD"
  | "UNKNOWN_FIELD"
  | "DUPLICATE_ID"
  | "SELECTOR_NOT_ALLOWED"
  | "PLAN_SCHEMA_INCOMPATIBLE";

export type PlanValidationIssue = {
  readonly code: PlanValidationIssueCode;
  readonly path: string;
  readonly message: string;
};

export type ParseCanvasChangePlanResult =
  | { readonly status: "valid"; readonly plan: CanvasChangePlanV1 }
  | { readonly status: "invalid"; readonly issues: readonly PlanValidationIssue[] };

export type PlanningCapabilities = {
  readonly supportedPlanSchemaVersions: readonly number[];
  readonly supportedOperations: readonly CanvasPlanOperationKind[];
  readonly documentSchemaVersion: 2;
  readonly editorVersion: string;
  readonly materialCatalogRevision: string;
  readonly promptLocale: string;
};

export type ServerPlanningCapabilities = {
  readonly supportedPlanSchemaVersions: readonly number[];
  readonly supportedOperations: readonly CanvasPlanOperationKind[];
};

export type PlanningCapabilityNegotiationResult =
  | {
      readonly status: "compatible";
      readonly planSchemaVersion: typeof CANVAS_PLAN_SCHEMA_VERSION;
      readonly operations: readonly CanvasPlanOperationKind[];
    }
  | { readonly status: "incompatible"; readonly code: "PLAN_SCHEMA_INCOMPATIBLE" };
