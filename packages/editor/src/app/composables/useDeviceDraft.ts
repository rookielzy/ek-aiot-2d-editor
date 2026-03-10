import { reactive, ref, watch, type ComputedRef } from "vue";

import type { NodeInstance } from "../../types/schema";

type DeviceField = "deviceId" | "deviceName";

export function useDeviceDraft(params: {
  node: ComputedRef<NodeInstance | null>;
  editable: ComputedRef<boolean>;
  commit: (payload: { deviceId: string; deviceName: string }) => NodeInstance | null;
}) {
  const draft = reactive<Record<DeviceField, string>>({
    deviceId: "",
    deviceName: "",
  });

  const editingField = ref<DeviceField | null>(null);

  function clearDraft(): void {
    draft.deviceId = "";
    draft.deviceName = "";
  }

  function syncDraftFromNode(node: NodeInstance): void {
    draft.deviceId = node.businessData.deviceInfo.deviceId ?? "";
    draft.deviceName = node.businessData.deviceInfo.deviceName ?? "";
  }

  function commitNow(): void {
    const node = params.node.value;
    if (!node) return;

    const next = params.commit({ deviceId: draft.deviceId, deviceName: draft.deviceName });
    if (next) syncDraftFromNode(next);
  }

  function onFocus(field: DeviceField): void {
    editingField.value = field;
  }

  function onInput(field: DeviceField, raw: string): void {
    draft[field] = raw;
  }

  function onBlur(): void {
    editingField.value = null;
    const node = params.node.value;
    if (!node) return;
    if (!params.editable.value) {
      syncDraftFromNode(node);
      return;
    }
    commitNow();
  }

  function onKeydown(_field: DeviceField, event: KeyboardEvent): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (target instanceof HTMLInputElement) target.blur();
      return;
    }

    if (event.key === "Escape") {
      if (event.cancelable) event.preventDefault();
      const node = params.node.value;
      if (node) syncDraftFromNode(node);
      else clearDraft();
    }
  }

  watch(
    () => params.node.value?.id ?? null,
    (id) => {
      editingField.value = null;
      if (!id) {
        clearDraft();
        return;
      }

      const node = params.node.value;
      if (!node) {
        clearDraft();
        return;
      }

      syncDraftFromNode(node);
    },
    { immediate: true },
  );

  watch(params.node, (next) => {
    if (!next) return;
    if (editingField.value !== null) return;
    syncDraftFromNode(next);
  });

  watch(params.editable, (editable) => {
    if (editable) return;
    editingField.value = null;
    const node = params.node.value;
    if (node) syncDraftFromNode(node);
    else clearDraft();
  });

  return { draft, onFocus, onInput, onBlur, onKeydown };
}
