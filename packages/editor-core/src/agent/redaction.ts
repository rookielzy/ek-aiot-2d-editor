export type AgentRedactionAction = "include" | "mask" | "omit";

export type AgentRedactionField =
  | "nodeName"
  | "deviceId"
  | "deviceName"
  | "materialName"
  | "materialCategory"
  | "extraLabel"
  | "customerIdentifier"
  | "siteIdentifier"
  | "assetIdentifier"
  | "areaIdentifier"
  | "extraDescription";

export type AgentContextRedactionPolicy = Partial<Record<AgentRedactionField, AgentRedactionAction>>;

export interface AgentRedactionMetadataEntry {
  field: AgentRedactionField;
  action: AgentRedactionAction;
}

export interface AgentRedactionMetadata {
  entries: AgentRedactionMetadataEntry[];
  maskedFields: AgentRedactionField[];
  omittedFields: AgentRedactionField[];
}

export interface AgentRedactor {
  redact(field: AgentRedactionField, value: string | undefined): string | undefined;
  metadata(): AgentRedactionMetadata;
}

export const defaultAgentContextRedactionPolicy: Required<AgentContextRedactionPolicy> = {
  nodeName: "mask",
  deviceId: "mask",
  deviceName: "mask",
  materialName: "mask",
  materialCategory: "mask",
  extraLabel: "mask",
  customerIdentifier: "mask",
  siteIdentifier: "mask",
  assetIdentifier: "mask",
  areaIdentifier: "mask",
  extraDescription: "mask",
};

const maskPrefixes: Record<AgentRedactionField, string> = {
  nodeName: "node",
  deviceId: "device",
  deviceName: "device",
  materialName: "material",
  materialCategory: "material-category",
  extraLabel: "context",
  customerIdentifier: "customer",
  siteIdentifier: "site",
  assetIdentifier: "asset",
  areaIdentifier: "area",
  extraDescription: "context",
};

export function resolveAgentContextRedactionPolicy(
  policy: AgentContextRedactionPolicy | undefined,
): Required<AgentContextRedactionPolicy> {
  return { ...defaultAgentContextRedactionPolicy, ...policy };
}

export function createAgentRedactor(policy?: AgentContextRedactionPolicy): AgentRedactor {
  const resolvedPolicy = resolveAgentContextRedactionPolicy(policy);
  const masks = new Map<string, string>();
  const fieldCounters = new Map<AgentRedactionField, number>();
  const touched = new Map<AgentRedactionField, AgentRedactionAction>();

  function redact(field: AgentRedactionField, value: string | undefined): string | undefined {
    if (value === undefined) return undefined;
    const action = resolvedPolicy[field];
    touched.set(field, action);
    if (action === "include") return value;
    if (action === "omit") return undefined;

    const key = `${field}:${value}`;
    const existing = masks.get(key);
    if (existing) return existing;

    const nextCount = (fieldCounters.get(field) ?? 0) + 1;
    fieldCounters.set(field, nextCount);
    const masked = `${maskPrefixes[field]}-${nextCount}`;
    masks.set(key, masked);
    return masked;
  }

  function metadata(): AgentRedactionMetadata {
    const entries = Array.from(touched.entries()).map(([field, action]) => ({ field, action }));
    return {
      entries,
      maskedFields: entries.filter((entry) => entry.action === "mask").map((entry) => entry.field),
      omittedFields: entries.filter((entry) => entry.action === "omit").map((entry) => entry.field),
    };
  }

  return { redact, metadata };
}
