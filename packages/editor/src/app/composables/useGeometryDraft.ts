import { computed, reactive, ref, watch, type ComputedRef } from "vue";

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
  patchVisual: (patch: Partial<NodeInstance["visual"]>) => void;
}) {
  const draft = reactive<Record<GeometryField, string>>({
    x: "",
    y: "",
    width: "",
    height: "",
    rotation: "",
  });

  const editingField = ref<GeometryField | null>(null);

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

  function onFocus(field: GeometryField): void {
    editingField.value = field;
  }

  function onInput(field: GeometryField, raw: string): void {
    draft[field] = raw;

    const node = params.node.value;
    if (!node) return;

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

  function commitField(field: GeometryField): void {
    const node = params.node.value;
    if (!node) return;

    const patch: Partial<NodeInstance["visual"]> = {};

    if (field === "x" || field === "y" || field === "rotation") {
      const value = parseFiniteNumber(draft[field]);
      if (value === null) {
        syncDraftFromNode(node);
        return;
      }

      patch[field] = value;
    }

    if (field === "width" || field === "height") {
      const value = parseFiniteNumber(draft[field]);
      if (value === null) {
        syncDraftFromNode(node);
        return;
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

    params.patchVisual(patch);
  }

  function onBlur(field: GeometryField): void {
    editingField.value = null;
    const node = params.node.value;
    if (!node) return;
    if (!params.editable.value) {
      syncDraftFromNode(node);
      return;
    }
    commitField(field);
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

  return { draft, keepRatio, onFocus, onInput, onBlur, onKeydown };
}
