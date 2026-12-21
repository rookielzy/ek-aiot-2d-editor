import { mechanicalProperties } from "../runtime/mechanical";
import { rotationFeedbackProperty, rotationProperty } from "../types/schema";
import type { DeepReadonly } from "../commands/types";
import type { BindingSource } from "../types/runtime";
import type { EditorDocument } from "../types/schema";
import { isProtocolV1BindingKey } from "./bindingKey";

type BindingDocument = Partial<Pick<DeepReadonly<EditorDocument>, "nodes" | "dataSources">>;

export function collectRequiredBindingSources(doc: BindingDocument): BindingSource[] {
  if (!Array.isArray(doc.nodes)) return [];
  const sources = new Map<string, BindingSource>();
  const bindings = doc.dataSources?.bindings;
  function add(source: BindingSource) {
    const { connectionId } = source;
    const deviceId = source.deviceId.trim();
    const propertyId = source.propertyId.trim();
    if (!connectionId || !deviceId || !propertyId) return;
    sources.set(JSON.stringify([connectionId, deviceId, propertyId]), {
      connectionId,
      deviceId,
      propertyId,
    });
  }

  for (const node of doc.nodes) {
    const device =
      bindings && Object.prototype.hasOwnProperty.call(bindings, node.id)
        ? bindings[node.id]
        : undefined;
    if (device) {
      const mechanical = node.motion?.mechanical;
      if (mechanical?.enabled)
        for (const propertyId of mechanicalProperties(mechanical))
          add({ connectionId: device.connectionId, deviceId: device.deviceId, propertyId });
      const fill = node.motion?.rangeFill;
      if (fill?.enabled)
        add({
          connectionId: device.connectionId,
          deviceId: device.deviceId,
          propertyId: fill.propertyId,
        });
      for (const rule of node.motion?.styles ?? [])
        if (rule.enabled)
          add({
            connectionId: device.connectionId,
            deviceId: device.deviceId,
            propertyId: rule.propertyId,
          });
      const rotation = node.motion?.rotation;
      const parameterId = rotationProperty(rotation);
      if (rotation?.enabled && parameterId)
        add({
          connectionId: device.connectionId,
          deviceId: device.deviceId,
          propertyId: parameterId,
        });
      const secondary = rotationFeedbackProperty(rotation);
      if (rotation?.enabled && secondary)
        add({
          connectionId: device.connectionId,
          deviceId: device.deviceId,
          propertyId: secondary,
        });
      for (const { propertyId } of node.businessData.dataBindings) {
        add({ connectionId: device.connectionId, deviceId: device.deviceId, propertyId });
      }
    }

    const geometry = node.geometryData;
    if (!geometry) continue;
    if (geometry.flowEnabled !== true) continue;

    if (geometry.flowSpeedMode !== "signed" && geometry.flowBinding) add(geometry.flowBinding);
    if (
      (geometry.flowSpeedMode === "value" || geometry.flowSpeedMode === "signed") &&
      geometry.flowSpeedBinding
    )
      add(geometry.flowSpeedBinding);
  }
  return [...sources.values()];
}

export function collectRequiredBindingKeys(doc: BindingDocument): string[] {
  const out = new Set<string>();
  for (const { deviceId, propertyId } of collectRequiredBindingSources(doc)) {
    const key = `${deviceId}:${propertyId}`;
    if (isProtocolV1BindingKey(key)) out.add(key);
  }
  return [...out];
}
