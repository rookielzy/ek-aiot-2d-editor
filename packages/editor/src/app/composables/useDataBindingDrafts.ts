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

function patchBindingField(
  binding: DataBindingItem,
  field: DataBindingDraftField | "align" | "visible",
  rawValue: string | BindingAlign | boolean,
): DataBindingItem {
  const next: DataBindingItem = {
    ...binding,
    relativeVisual: { ...binding.relativeVisual },
    format: { ...binding.format },
  };
  const raw = typeof rawValue === "string" ? rawValue : "";

  switch (field) {
    case "propertyId":
    case "propertyName":
      next[field] = raw.trim();
      break;
    case "x":
    case "y":
    case "fontSize": {
      const value = parseFiniteNumber(raw);
      if (value !== null) next.relativeVisual[field] = value;
      break;
    }
    case "fill":
    case "fontFamily":
      if (raw.trim().length > 0) next.relativeVisual[field] = raw.trim();
      break;
    case "align":
      next.relativeVisual.align = rawValue as BindingAlign;
      break;
    case "visible":
      next.relativeVisual.visible = Boolean(rawValue);
      break;
    case "unit":
      next.format.unit = raw.trim();
      break;
    case "precision": {
      const value = parseFiniteNumber(raw);
      if (value !== null) next.format.precision = Math.trunc(value);
      break;
    }
    case "prefix":
    case "suffix": {
      const value = raw.trim();
      if (value.length > 0) next.format[field] = value;
      else delete next.format[field];
      break;
    }
  }

  return next;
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
    const active = editingKey.value?.split(":") ?? [];
    const activeBindingId = active[0] ?? null;
    const activeField = active[1] as DataBindingDraftField | "align" | "visible" | undefined;
    const nextIds = new Set<string>();
    for (const binding of node.businessData.dataBindings) {
      nextIds.add(binding.id);
      const canonicalDraft = createBindingDraft(binding);
      const current = draftById[binding.id];
      draftById[binding.id] =
        current && binding.id === activeBindingId && activeField
          ? { ...canonicalDraft, [activeField]: current[activeField] }
          : canonicalDraft;
    }

    for (const existingId of Object.keys(draftById)) {
      if (nextIds.has(existingId)) continue;
      delete draftById[existingId];
    }
  }

  function rollbackDraft(
    bindingId: string,
    field: DataBindingDraftField | "align" | "visible",
  ): void {
    const node = params.resolveFreshNode() ?? params.node.value;
    if (!node) return;
    const binding = node.businessData.dataBindings.find((item) => item.id === bindingId);
    if (!binding) return;
    const draft = draftById[bindingId];
    if (!draft) return;
    Object.assign(draft, { [field]: createBindingDraft(binding)[field] });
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
    draft.align = value === "left" || value === "center" || value === "right" ? value : "left";
    editingKey.value = null;
    commit(bindingId, "align");
  }

  function onVisibleChange(bindingId: string, event: Event): void {
    const draft = draftById[bindingId];
    if (!draft) return;
    draft.visible = (event.target as HTMLInputElement).checked;
    editingKey.value = null;
    commit(bindingId, "visible");
  }

  function commit(bindingId: string, field: DataBindingDraftField | "align" | "visible"): void {
    const node = params.resolveFreshNode() ?? params.node.value;
    if (!node) return;
    if (!params.enabled.value) return;

    const prev = node.businessData.dataBindings.find((item) => item.id === bindingId);
    if (!prev) return;

    const draft = draftById[bindingId];
    if (!draft) return;

    const nextBinding = patchBindingField(prev, field, draft[field]);
    params.patchBinding(nextBinding);

    const nextNode = params.resolveFreshNode();
    if (nextNode) syncDraftsFromNode(nextNode);
  }

  function onBlur(bindingId: string, field: DataBindingDraftField): void {
    editingKey.value = null;
    commit(bindingId, field);
  }

  function onKeydown(bindingId: string, field: DataBindingDraftField, event: KeyboardEvent): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) target.blur();
      return;
    }

    if (event.key === "Escape") {
      if (event.cancelable) event.preventDefault();
      rollbackDraft(bindingId, field);
      editingKey.value = null;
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
