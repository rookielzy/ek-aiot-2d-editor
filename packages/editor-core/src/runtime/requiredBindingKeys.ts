import type { DeepReadonly } from "../commands/types";
import type { EditorDocument } from "../types/schema";
import { isProtocolV1BindingKey } from "./bindingKey";

function buildDevicePropertyKey(params: { deviceId?: string; propertyId: string }): string | null {
  const deviceId = typeof params.deviceId === "string" ? params.deviceId.trim() : "";
  const propertyId = params.propertyId.trim();
  if (deviceId.length === 0 || propertyId.length === 0) return null;

  const key = `${deviceId}:${propertyId}`;
  return isProtocolV1BindingKey(key) ? key : null;
}

export function collectRequiredBindingKeys(
  doc: Pick<DeepReadonly<EditorDocument>, "nodes"> &
    Partial<Pick<DeepReadonly<EditorDocument>, "dataSources">>,
): string[] {
  if (!Array.isArray(doc.nodes)) return [];

  const out = new Set<string>();
  const bindings = doc.dataSources?.bindings;

  for (const node of doc.nodes) {
    const deviceId =
      bindings && Object.prototype.hasOwnProperty.call(bindings, node.id)
        ? bindings[node.id]?.deviceId
        : undefined;

    for (const binding of node.businessData.dataBindings) {
      const key = buildDevicePropertyKey({ deviceId, propertyId: binding.propertyId });
      if (key) out.add(key);
    }

    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") continue;
    if (geometry.flowEnabled !== true) continue;

    if (geometry.flowBinding) {
      const flowKey = buildDevicePropertyKey({
        deviceId: geometry.flowBinding.deviceId,
        propertyId: geometry.flowBinding.propertyId,
      });
      if (flowKey) out.add(flowKey);
    }

    if (geometry.flowSpeedMode === "value" && geometry.flowSpeedBinding) {
      const speedKey = buildDevicePropertyKey({
        deviceId: geometry.flowSpeedBinding.deviceId,
        propertyId: geometry.flowSpeedBinding.propertyId,
      });
      if (speedKey) out.add(speedKey);
    }
  }

  return [...out];
}
