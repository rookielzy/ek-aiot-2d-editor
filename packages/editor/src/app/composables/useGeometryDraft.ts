import { computed, onScopeDispose, reactive, ref, watch, type ComputedRef } from "vue";

import type { ControlDraftToken } from "../../stores/editor/controlDraftCoordinator";
import { useEditorScopedOwner, useEditorScopedStore } from "../../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../../stores/editorStoreRuntime";
import type { MaterialRenderType, NodeInstance } from "../../types/schema";
import { formatNumberForInput, parseFiniteNumber } from "../../utils/numberInput";
import { shouldKeepRatioForRenderType } from "../../utils/render";

export type GeometryField = "x" | "y" | "width" | "height" | "rotation";

function resolveAspectRatio(node: NodeInstance, renderType: MaterialRenderType | null): number {
  if (renderType === "circle" || renderType === "polygon") return 1;

  const width = node.visual.width;
  const height = node.visual.height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width === 0) return 1;

  const ratio = height / width;
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return ratio;
}

export function useGeometryDraft(params: {
  node: ComputedRef<NodeInstance | null>;
  renderType: ComputedRef<MaterialRenderType | null>;
  editable: ComputedRef<boolean>;
  patchVisual: (patch: Partial<NodeInstance["visual"]>) => {
    readonly status: "changed" | "no-op" | "failed";
  };
}) {
  const store = useEditorScopedStore();
  const owner = useEditorScopedOwner();
  const controlDraftCoordinator = getEditorStoreRuntime(store)?.controlDraftCoordinator;
  const draft = reactive<Record<GeometryField, string>>({
    x: "",
    y: "",
    width: "",
    height: "",
    rotation: "",
  });

  const editingField = ref<GeometryField | null>(null);
  let token: ControlDraftToken | null = null;

  const keepRatio = computed(() => shouldKeepRatioForRenderType(params.renderType.value));

  function clearDraft(): void {
    draft.x = "";
    draft.y = "";
    draft.width = "";
    draft.height = "";
    draft.rotation = "";
  }

  function syncDraftFromNode(node: NodeInstance): void {
    draft.x = formatNumberForInput(node.visual.x);
    draft.y = formatNumberForInput(node.visual.y);
    draft.width = formatNumberForInput(node.visual.width);
    draft.height = formatNumberForInput(node.visual.height);
    draft.rotation = formatNumberForInput(node.visual.rotation);
  }

  function cancelDraft(): boolean {
    const current = token;
    if (!current || !controlDraftCoordinator) return false;
    const canceled = controlDraftCoordinator.cancel(current);
    if (!canceled) token = null;
    return canceled;
  }

  function beginDraft(field: GeometryField, node: NodeInstance): void {
    if (!controlDraftCoordinator || token?.fieldKey === `geometry.${field}`) return;
    token = controlDraftCoordinator.begin({
      owner,
      targetKey: `node:${node.id}`,
      fieldKey: `geometry.${field}`,
      changed: true,
      restore: () => {
        token = null;
        const currentNode = params.node.value;
        if (currentNode) syncDraftFromNode(currentNode);
        else clearDraft();
      },
    });
  }

  function onFocus(field: GeometryField): void {
    editingField.value = field;
  }

  function onInput(field: GeometryField, raw: string): void {
    draft[field] = raw;

    const node = params.node.value;
    if (!node) return;
    if (!params.editable.value) return;
    const canonical = formatNumberForInput(node.visual[field]);
    if (raw === canonical) {
      cancelDraft();
      return;
    }
    beginDraft(field, node);

    if (field !== "width" && field !== "height") return;
    if (!keepRatio.value) return;

    const value = parseFiniteNumber(raw);
    if (value === null) return;

    const ratio = resolveAspectRatio(node, params.renderType.value);
    if (field === "width") {
      draft.height = formatNumberForInput(value * ratio);
    } else {
      draft.width = formatNumberForInput(value / ratio);
    }
  }

  function commitField(field: GeometryField) {
    const node = params.node.value;
    if (!node) return { status: "no-op" as const };

    const patch: Partial<NodeInstance["visual"]> = {};

    if (field === "x" || field === "y" || field === "rotation") {
      const value = parseFiniteNumber(draft[field]);
      if (value === null) {
        syncDraftFromNode(node);
        return { status: "no-op" as const };
      }

      patch[field] = value;
    }

    if (field === "width" || field === "height") {
      const value = parseFiniteNumber(draft[field]);
      if (value === null) {
        syncDraftFromNode(node);
        return { status: "no-op" as const };
      }

      if (keepRatio.value) {
        const ratio = resolveAspectRatio(node, params.renderType.value);
        if (field === "width") {
          patch.width = value;
          patch.height = value * ratio;
        } else {
          patch.height = value;
          patch.width = value / ratio;
        }
      } else {
        patch[field] = value;
      }
    }

    return params.patchVisual(patch);
  }

  function onBlur(field: GeometryField): void {
    editingField.value = null;
    const node = params.node.value;
    if (!node) return;
    if (!params.editable.value) {
      syncDraftFromNode(node);
      return;
    }
    const current = token;
    if (!current || current.fieldKey !== `geometry.${field}` || !controlDraftCoordinator) return;
    const settled = controlDraftCoordinator.commit(current, () => commitField(field));
    if (settled !== undefined) token = null;
  }

  function onKeydown(_field: GeometryField, event: KeyboardEvent): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (target instanceof HTMLInputElement) target.blur();
      return;
    }

    if (event.key === "Escape") {
      if (event.cancelable) event.preventDefault();
      cancelDraft();
    }
  }

  watch(
    () => params.node.value?.id ?? null,
    (id) => {
      cancelDraft();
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
    cancelDraft();
    editingField.value = null;
    const node = params.node.value;
    if (node) syncDraftFromNode(node);
    else clearDraft();
  });

  onScopeDispose(cancelDraft);

  return { draft, keepRatio, onFocus, onInput, onBlur, onKeydown };
}
