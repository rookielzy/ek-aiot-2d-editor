export type BindingRuntimeValue = string | number | boolean | null;

export type FeedbackIssues = Readonly<
  Record<string, "ambiguous" | "interrupted" | "authPaused" | "missingDevice" | "missingField">
>;

export type BindingValues = Record<string, BindingRuntimeValue>;

export interface BindingSource {
  readonly connectionId: string;
  readonly deviceId: string;
  readonly propertyId: string;
}

export interface ScopedBindingValue extends BindingSource {
  readonly value: BindingRuntimeValue;
}

export interface AmbiguousBindingKey {
  readonly key: string;
  readonly connectionIds: readonly string[];
}

/** Optional node-scoped telemetry override keyed by nodeId -> propertyId -> value. */
export type NodeBindingValues = Readonly<
  Record<string, Readonly<Record<string, BindingRuntimeValue>>>
>;

/** Optional node-scoped display label override (e.g. enum descriptions) keyed by nodeId -> propertyId -> label. */
export type NodeBindingEnumLabels = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** Optional pipe-scoped telemetry override for flow direction & speed bindings. */
export interface PipeRuntimeValues {
  readonly flow?: BindingRuntimeValue;
  readonly speed?: BindingRuntimeValue;
}

/** Optional pipe-scoped telemetry override keyed by pipe nodeId -> { flow?, speed? }. */
export type PipeBindingValues = Readonly<Record<string, PipeRuntimeValues>>;
