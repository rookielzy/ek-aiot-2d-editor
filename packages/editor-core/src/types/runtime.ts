export type BindingRuntimeValue = string | number | boolean | null;

export type BindingValues = Record<string, BindingRuntimeValue>;

/** Optional node-scoped telemetry override keyed by nodeId -> propertyId -> value. */
export type NodeBindingValues = Readonly<
  Record<string, Readonly<Record<string, BindingRuntimeValue>>>
>;

/** Optional node-scoped display label override (e.g. enum descriptions) keyed by nodeId -> propertyId -> label. */
export type NodeBindingEnumLabels = Readonly<Record<string, Readonly<Record<string, string>>>>;
