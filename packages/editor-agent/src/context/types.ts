import type { MaterialCategory, MaterialPortDirection } from "@ek-aiot/2d-editor-core";

export type SafeDataPointType = "string" | "number" | "boolean";

export type SafeDataPointCatalogEntry = {
  readonly id: string;
  readonly nodeId?: string;
  readonly propertyId: string;
  readonly displayName: string;
  readonly dataType: SafeDataPointType;
  readonly deviceSemantic?: string;
};

export type SafeDataPointCatalog = {
  readonly revision: string;
  readonly entries: readonly SafeDataPointCatalogEntry[];
};

export type PlanningProjectionPolicy =
  | { readonly mode: "full" }
  | {
      readonly mode: "relevant";
      readonly seedNodeIds: readonly string[];
      readonly maxNodes: number;
    };

export type PlanningProjectionPort = {
  readonly id: string;
  readonly direction: MaterialPortDirection;
  readonly medium: string;
  readonly role: string;
  readonly anchor: { readonly x: number; readonly y: number };
};

export type PlanningProjectionNode = {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly bounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly rotation: number;
    readonly scaleX: number;
    readonly scaleY: number;
  };
  readonly visible: boolean;
  readonly ports: readonly PlanningProjectionPort[];
  readonly bindings: readonly (
    | {
        readonly id: string;
        readonly status: "legacy" | "resolved";
        readonly propertyId: string;
        readonly propertyName: string;
      }
    | {
        readonly id: string;
        readonly status: "pending";
        readonly propertyName: string;
        readonly propertyIdHint?: string;
        readonly reason: "no-match" | "ambiguous-match";
      }
  )[];
};

export type PlanningProjectionMaterial = {
  readonly type: string;
  readonly name: string;
  readonly category: MaterialCategory;
  readonly defaultSize: { readonly width: number; readonly height: number };
  readonly ports: readonly PlanningProjectionPort[];
};

export type CanvasPlanningProjection = {
  readonly projectionVersion: 1;
  readonly documentRevision: number;
  readonly documentSchemaVersion: 2;
  readonly materialCatalogRevision: string;
  readonly safeDataPointCatalogRevision: string;
  readonly canvas: {
    readonly sizeMode: "fit" | "fixed";
    readonly width: number;
    readonly height: number;
  };
  readonly context: {
    readonly mode: "full" | "relevant";
    readonly truncated: boolean;
    readonly seedNodeIds: readonly string[];
  };
  readonly nodes: readonly PlanningProjectionNode[];
  readonly materials: readonly PlanningProjectionMaterial[];
  readonly connections: readonly {
    readonly pipeId: string;
    readonly source: { readonly nodeId: string; readonly portId: string };
    readonly target: { readonly nodeId: string; readonly portId: string };
  }[];
  readonly selection: readonly string[];
  readonly safeDataPoints: readonly SafeDataPointCatalogEntry[];
};

export type PlanningContextPolicyDecision = {
  readonly mode: "full" | "relevant";
  readonly availableInputTokens: number;
};
