import { computed, type ComputedRef } from "vue";

import type { NodeInstance } from "../../types/schema";
import { useControlDraftSession } from "./useControlDraftSession";

export function useDeviceDraft(params: {
  node: ComputedRef<NodeInstance | null>;
  editable: ComputedRef<boolean>;
  commit: (payload: { deviceId: string; deviceName: string }) => {
    readonly status: "changed" | "no-op" | "failed";
  };
}) {
  const targetKey = computed(() => `node:${params.node.value?.id ?? "missing"}`);
  const deviceId = useControlDraftSession({
    targetKey,
    fieldKey: "device.deviceId",
    enabled: params.editable,
    canonicalValue: computed(() => params.node.value?.businessData.deviceInfo.deviceId ?? ""),
    commit: (nextDeviceId) =>
      params.commit({
        deviceId: nextDeviceId,
        deviceName: params.node.value?.businessData.deviceInfo.deviceName ?? "",
      }),
  });
  const deviceName = useControlDraftSession({
    targetKey,
    fieldKey: "device.deviceName",
    enabled: params.editable,
    canonicalValue: computed(() => params.node.value?.businessData.deviceInfo.deviceName ?? ""),
    commit: (nextDeviceName) =>
      params.commit({
        deviceId: params.node.value?.businessData.deviceInfo.deviceId ?? "",
        deviceName: nextDeviceName,
      }),
  });
  return { deviceId, deviceName };
}
