import type { EditorDocument } from "../types/schema";

function isProtocolV1BindingKey(key: string): boolean {
  if (key.length === 0) return false;
  if (key !== key.trim()) return false;

  const first = key.indexOf(":");
  const last = key.lastIndexOf(":");

  if (first <= 0 || first >= key.length - 1) return false;
  if (first !== last) return false;

  return true;
}

function buildDevicePropertyKey(params: { deviceId?: string; propertyId: string }): string | null {
  const deviceId = typeof params.deviceId === "string" ? params.deviceId.trim() : "";
  const propertyId = params.propertyId.trim();
  if (deviceId.length === 0 || propertyId.length === 0) return null;

  const key = `${deviceId}:${propertyId}`;
  return isProtocolV1BindingKey(key) ? key : null;
}

function trimToProtocolKey(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const key = value.trim();
  if (key.length === 0) return null;
  return isProtocolV1BindingKey(key) ? key : null;
}

export function collectRequiredBindingKeys(doc: EditorDocument): string[] {
  if (!Array.isArray(doc.nodes)) return [];

  const out = new Set<string>();

  for (const node of doc.nodes) {
    const deviceId = node.businessData.deviceInfo.deviceId;

    for (const binding of node.businessData.dataBindings) {
      const key = buildDevicePropertyKey({ deviceId, propertyId: binding.propertyId });
      if (key) out.add(key);
    }

    if (node.type !== "pipe_path") {
      const rules = node.runtimeStyle?.visualRules ?? [];
      for (const rule of rules) {
        const key = buildDevicePropertyKey({ deviceId, propertyId: rule.propertyId });
        if (key) out.add(key);
      }
    }

    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") continue;
    if (geometry.flowEnabled !== true) continue;

    const flowKey = trimToProtocolKey(geometry.flowBindingKey);
    if (flowKey) out.add(flowKey);

    if (geometry.flowSpeedMode === "value") {
      const speedKey = trimToProtocolKey(geometry.flowSpeedBindingKey);
      if (speedKey) out.add(speedKey);
    }
  }

  return [...out];
}
