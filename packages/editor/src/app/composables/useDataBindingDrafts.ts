import { computed, reactive, ref, watch, type ComputedRef } from "vue";

import type { DataBindingItem, NodeInstance } from "../../types/schema";
import { formatNumberForInput, parseFiniteNumber } from "../../utils/numberInput";

export type BindingAlign = DataBindingItem["relativeVisual"]["align"];

export interface DataBindingDraft {
  propertyId: string;
  propertyName: string;
  x: string;
  y: string;
  fontSize: string;
  fill: string;
  fontFamily: string;
  align: BindingAlign;
  visible: boolean;
  unit: string;
  precision: string;
  prefix: string;
  suffix: string;
}

export type DataBindingDraftField =
  | "propertyId"
  | "propertyName"
  | "x"
  | "y"
  | "fontSize"
  | "fill"
  | "fontFamily"
  | "unit"
  | "precision"
  | "prefix"
  | "suffix";

function createBindingDraft(binding: DataBindingItem): DataBindingDraft {
  return {
    propertyId: binding.propertyId,
    propertyName: binding.propertyName,
    x: formatNumberForInput(binding.relativeVisual.x),
    y: formatNumberForInput(binding.relativeVisual.y),
    fontSize: formatNumberForInput(binding.relativeVisual.fontSize),
    fill: binding.relativeVisual.fill,
    fontFamily: binding.relativeVisual.fontFamily,
    align: binding.relativeVisual.align,
    visible: binding.relativeVisual.visible,
    unit: binding.format.unit,
    precision: formatNumberForInput(binding.format.precision),
    prefix: binding.format.prefix ?? "",
    suffix: binding.format.suffix ?? "",
  };
}

function buildBindingFromDraft(params: {
  id: string;
  draft: DataBindingDraft;
  prev: DataBindingItem;
}): DataBindingItem {
  const propertyId = params.draft.propertyId.trim();
  const propertyName = params.draft.propertyName.trim();

  const x = parseFiniteNumber(params.draft.x) ?? params.prev.relativeVisual.x;
  const y = parseFiniteNumber(params.draft.y) ?? params.prev.relativeVisual.y;
  const fontSize = parseFiniteNumber(params.draft.fontSize) ?? params.prev.relativeVisual.fontSize;

  const fill =
    params.draft.fill.trim().length > 0
      ? params.draft.fill.trim()
      : params.prev.relativeVisual.fill;
  const fontFamily =
    params.draft.fontFamily.trim().length > 0
      ? params.draft.fontFamily.trim()
      : params.prev.relativeVisual.fontFamily;

  const unit = params.draft.unit.trim();
  const precisionRaw = parseFiniteNumber(params.draft.precision);
  const precision = precisionRaw === null ? params.prev.format.precision : Math.trunc(precisionRaw);

  const prefixRaw = params.draft.prefix.trim();
  const suffixRaw = params.draft.suffix.trim();

  return {
    id: params.id,
    propertyId,
    propertyName,
    relativeVisual: {
      x,
      y,
      fontSize,
      fill,
      fontFamily,
      align: params.draft.align,
      visible: params.draft.visible,
    },
    format: {
      unit,
      precision,
      prefix: prefixRaw.length > 0 ? prefixRaw : undefined,
      suffix: suffixRaw.length > 0 ? suffixRaw : undefined,
    },
  };
}

export function useDataBindingDrafts(params: {
  node: ComputedRef<NodeInstance | null>;
  enabled: ComputedRef<boolean>;
  addBinding: () => string | null;
  removeBinding: (bindingId: string) => void;
  patchBinding: (binding: DataBindingItem) => void;
  resolveFreshNode: () => NodeInstance | null;
}) {
  const draftById = reactive<Record<string, DataBindingDraft>>({});
  const editingKey = ref<string | null>(null);

  const hasBindings = computed(
    () => (params.node.value?.businessData.dataBindings.length ?? 0) > 0,
  );

  function clearDrafts(): void {
    for (const key of Object.keys(draftById)) delete draftById[key];
  }

  function syncDraftsFromNode(node: NodeInstance): void {
    const nextIds = new Set<string>();
    for (const binding of node.businessData.dataBindings) {
      nextIds.add(binding.id);
      draftById[binding.id] = createBindingDraft(binding);
    }

    for (const existingId of Object.keys(draftById)) {
      if (nextIds.has(existingId)) continue;
      delete draftById[existingId];
    }
  }

  function rollbackDraft(bindingId: string): void {
    const node = params.node.value;
    if (!node) return;
    const binding = node.businessData.dataBindings.find((item) => item.id === bindingId);
    if (!binding) return;
    draftById[bindingId] = createBindingDraft(binding);
  }

  function onFocus(bindingId: string, field: string): void {
    editingKey.value = `${bindingId}:${field}`;
  }

  function onInput(bindingId: string, field: DataBindingDraftField, raw: string): void {
    const draft = draftById[bindingId];
    if (!draft) return;
    draft[field] = raw;
  }

  function onAlignChange(bindingId: string, event: Event): void {
    const draft = draftById[bindingId];
    if (!draft) return;

    const value = (event.target as HTMLSelectElement).value;
    if (value === "left" || value === "center" || value === "right") draft.align = value;
    else draft.align = "left";
  }

  function onVisibleChange(bindingId: string, event: Event): void {
    const draft = draftById[bindingId];
    if (!draft) return;
    draft.visible = (event.target as HTMLInputElement).checked;
  }

  function commit(bindingId: string): void {
    const node = params.node.value;
    if (!node) return;
    if (!params.enabled.value) return;

    const prev = node.businessData.dataBindings.find((item) => item.id === bindingId);
    if (!prev) return;

    const draft = draftById[bindingId];
    if (!draft) return;

    const nextBinding = buildBindingFromDraft({ id: bindingId, draft, prev });
    params.patchBinding(nextBinding);

    const nextNode = params.resolveFreshNode();
    if (nextNode) syncDraftsFromNode(nextNode);
  }

  function onBlur(bindingId: string): void {
    editingKey.value = null;
    commit(bindingId);
  }

  function onKeydown(bindingId: string, event: KeyboardEvent): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) target.blur();
      return;
    }

    if (event.key === "Escape") {
      if (event.cancelable) event.preventDefault();
      rollbackDraft(bindingId);
    }
  }

  function onAdd(): void {
    if (!params.enabled.value) return;

    const bindingId = params.addBinding();
    if (!bindingId) return;

    const nextNode = params.resolveFreshNode();
    if (nextNode) syncDraftsFromNode(nextNode);
  }

  function onRemove(bindingId: string): void {
    if (!params.enabled.value) return;

    params.removeBinding(bindingId);

    const nextNode = params.resolveFreshNode();
    if (nextNode) syncDraftsFromNode(nextNode);

    if (editingKey.value?.startsWith(`${bindingId}:`)) editingKey.value = null;
  }

  watch(
    () => params.node.value?.id ?? null,
    (id) => {
      editingKey.value = null;
      if (!id) {
        clearDrafts();
        return;
      }

      const node = params.node.value;
      if (!node) {
        clearDrafts();
        return;
      }

      syncDraftsFromNode(node);
    },
    { immediate: true },
  );

  watch(params.node, (next) => {
    if (!next) return;
    if (editingKey.value !== null) return;
    syncDraftsFromNode(next);
  });

  watch(params.enabled, (enabled) => {
    if (enabled) return;
    editingKey.value = null;
    const node = params.node.value;
    if (node) syncDraftsFromNode(node);
    else clearDrafts();
  });

  return {
    draftById,
    editingKey,
    hasBindings,
    onFocus,
    onInput,
    onAlignChange,
    onVisibleChange,
    onBlur,
    onKeydown,
    onAdd,
    onRemove,
  };
}
