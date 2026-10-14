import type { DeepReadonly, NodeInstance } from "@ek-aiot/2d-editor-core";

import type { ControlDraftCommitResult } from "../controller/controlDraftCoordinator";
import { useControlDraftSession } from "./useControlDraftSession";

export type DeviceField = "deviceId" | "deviceName";

type ReadonlyNode = DeepReadonly<NodeInstance>;

const NO_OP_RESULT: ControlDraftCommitResult = Object.freeze({ status: "no-op" });

export function useDeviceDraft(params: {
  node: ReadonlyNode | null;
  editable: boolean;
  commit: (payload: {
    readonly nodeId: string;
    readonly deviceId: string;
    readonly deviceName: string;
  }) => ControlDraftCommitResult;
  resolveFreshNode: () => ReadonlyNode | null;
}) {
  const targetKey = `device:${params.node?.id ?? "none"}:type:${params.node?.type ?? "none"}`;
  const enabled = params.editable && params.node !== null;

  function commitField(field: DeviceField, value: string): ControlDraftCommitResult {
    const node = params.resolveFreshNode();
    if (!node) return NO_OP_RESULT;
    const device = node.businessData.deviceInfo;
    return params.commit({
      nodeId: node.id,
      deviceId: field === "deviceId" ? value : (device.deviceId ?? ""),
      deviceName: field === "deviceName" ? value : (device.deviceName ?? ""),
    });
  }

  const deviceIdSession = useControlDraftSession({
    targetKey,
    fieldKey: "device.deviceId",
    enabled,
    canonicalValue: params.node?.businessData.deviceInfo.deviceId ?? "",
    commit: (value) => commitField("deviceId", value),
  });
  const deviceNameSession = useControlDraftSession({
    targetKey,
    fieldKey: "device.deviceName",
    enabled,
    canonicalValue: params.node?.businessData.deviceInfo.deviceName ?? "",
    commit: (value) => commitField("deviceName", value),
  });

  function sessionFor(field: DeviceField) {
    return field === "deviceId" ? deviceIdSession : deviceNameSession;
  }

  return {
    cancel: () => {
      deviceIdSession.cancel();
      deviceNameSession.cancel();
    },
    draft: {
      deviceId: deviceIdSession.value,
      deviceName: deviceNameSession.value,
    },
    onFocus: (field: DeviceField) => sessionFor(field).begin(),
    onInput: (field: DeviceField, raw: string) => sessionFor(field).input(raw),
    onBlur: (field: DeviceField) => sessionFor(field).commit(),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>, field: DeviceField) =>
      sessionFor(field).onKeyDown(event),
  };
}
