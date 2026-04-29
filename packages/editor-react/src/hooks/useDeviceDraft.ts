import type { NodeInstance } from "@ek-aiot/2d-editor-core";
import { useCallback, useEffect, useRef, useState } from "react";

export type DeviceField = "deviceId" | "deviceName";

type DeviceDraft = Record<DeviceField, string>;

const EMPTY_DRAFT: DeviceDraft = {
  deviceId: "",
  deviceName: "",
};

function createDraftFromNode(node: NodeInstance | null): DeviceDraft {
  if (!node) return { ...EMPTY_DRAFT };
  return {
    deviceId: node.businessData.deviceInfo.deviceId ?? "",
    deviceName: node.businessData.deviceInfo.deviceName ?? "",
  };
}

export function useDeviceDraft(params: {
  node: NodeInstance | null;
  editable: boolean;
  commit: (payload: { deviceId: string; deviceName: string }) => NodeInstance | null;
}) {
  const [draft, setDraft] = useState<DeviceDraft>(() => createDraftFromNode(params.node));
  const editingFieldRef = useRef<DeviceField | null>(null);

  const nodeRef = useRef(params.node);
  nodeRef.current = params.node;

  const syncDraftFromNode = useCallback((node: NodeInstance | null) => {
    setDraft(createDraftFromNode(node));
  }, []);

  useEffect(() => {
    editingFieldRef.current = null;
    syncDraftFromNode(params.node);
  }, [params.node?.id, syncDraftFromNode]);

  useEffect(() => {
    if (editingFieldRef.current !== null) return;
    syncDraftFromNode(params.node);
  }, [params.node, syncDraftFromNode]);

  useEffect(() => {
    if (params.editable) return;
    editingFieldRef.current = null;
    syncDraftFromNode(params.node);
  }, [params.editable, params.node, syncDraftFromNode]);

  function onFocus(field: DeviceField): void {
    editingFieldRef.current = field;
  }

  function onInput(field: DeviceField, raw: string): void {
    setDraft((prev) => ({ ...prev, [field]: raw }));
  }

  function onBlur(): void {
    editingFieldRef.current = null;
    const node = nodeRef.current;
    if (!node) return;
    if (!params.editable) {
      syncDraftFromNode(node);
      return;
    }

    const next = params.commit(draft);
    syncDraftFromNode(next ?? node);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>, field: DeviceField): void {
    editingFieldRef.current = field;
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      syncDraftFromNode(nodeRef.current);
    }
  }

  return { draft, onFocus, onInput, onBlur, onKeyDown };
}
