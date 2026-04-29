import type { DataBindingItem, NodeInstance } from "@ek-aiot/2d-editor-core";
import { useCallback, useEffect, useRef, useState } from "react";

import { formatNumberForInput, parseFiniteNumber } from "../utils/numberInput";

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

function buildDraftMap(node: NodeInstance | null): Record<string, DataBindingDraft> {
  const next: Record<string, DataBindingDraft> = {};
  if (!node) return next;
  for (const binding of node.businessData.dataBindings) {
    next[binding.id] = createBindingDraft(binding);
  }
  return next;
}

function buildBindingFromDraft(params: {
  id: string;
  draft: DataBindingDraft;
  prev: DataBindingItem;
}): DataBindingItem {
  const x = parseFiniteNumber(params.draft.x) ?? params.prev.relativeVisual.x;
  const y = parseFiniteNumber(params.draft.y) ?? params.prev.relativeVisual.y;
  const fontSize = parseFiniteNumber(params.draft.fontSize) ?? params.prev.relativeVisual.fontSize;
  const precisionRaw = parseFiniteNumber(params.draft.precision);
  const precision = precisionRaw === null ? params.prev.format.precision : Math.trunc(precisionRaw);
  const prefix = params.draft.prefix.trim();
  const suffix = params.draft.suffix.trim();

  return {
    id: params.id,
    propertyId: params.draft.propertyId.trim(),
    propertyName: params.draft.propertyName.trim(),
    relativeVisual: {
      x,
      y,
      fontSize,
      fill:
        params.draft.fill.trim().length > 0
          ? params.draft.fill.trim()
          : params.prev.relativeVisual.fill,
      fontFamily:
        params.draft.fontFamily.trim().length > 0
          ? params.draft.fontFamily.trim()
          : params.prev.relativeVisual.fontFamily,
      align: params.draft.align,
      visible: params.draft.visible,
    },
    format: {
      unit: params.draft.unit.trim(),
      precision,
      prefix: prefix.length > 0 ? prefix : undefined,
      suffix: suffix.length > 0 ? suffix : undefined,
    },
  };
}

export function useDataBindingDrafts(params: {
  node: NodeInstance | null;
  enabled: boolean;
  addBinding: () => string | null;
  removeBinding: (bindingId: string) => void;
  patchBinding: (binding: DataBindingItem) => void;
  resolveFreshNode: () => NodeInstance | null;
}) {
  const [draftById, setDraftById] = useState<Record<string, DataBindingDraft>>(() =>
    buildDraftMap(params.node),
  );
  const editingKeyRef = useRef<string | null>(null);

  const nodeRef = useRef(params.node);
  nodeRef.current = params.node;

  const syncDraftsFromNode = useCallback((node: NodeInstance | null) => {
    setDraftById(buildDraftMap(node));
  }, []);

  useEffect(() => {
    editingKeyRef.current = null;
    syncDraftsFromNode(params.node);
  }, [params.node?.id, syncDraftsFromNode]);

  useEffect(() => {
    if (editingKeyRef.current !== null) return;
    syncDraftsFromNode(params.node);
  }, [params.node, syncDraftsFromNode]);

  useEffect(() => {
    if (params.enabled) return;
    editingKeyRef.current = null;
    syncDraftsFromNode(params.node);
  }, [params.enabled, params.node, syncDraftsFromNode]);

  function rollbackDraft(bindingId: string): void {
    const binding = nodeRef.current?.businessData.dataBindings.find(
      (item) => item.id === bindingId,
    );
    if (!binding) return;
    setDraftById((prev) => ({ ...prev, [bindingId]: createBindingDraft(binding) }));
  }

  function onFocus(bindingId: string, field: string): void {
    editingKeyRef.current = `${bindingId}:${field}`;
  }

  function onInput(bindingId: string, field: DataBindingDraftField, raw: string): void {
    if (!params.enabled) return;
    setDraftById((prev) => {
      const draft = prev[bindingId];
      if (!draft) return prev;
      return { ...prev, [bindingId]: { ...draft, [field]: raw } };
    });
  }

  function onAlignChange(bindingId: string, value: string): void {
    if (!params.enabled) return;
    const align: BindingAlign = value === "center" || value === "right" ? value : "left";
    setDraftById((prev) => {
      const draft = prev[bindingId];
      if (!draft) return prev;
      return { ...prev, [bindingId]: { ...draft, align } };
    });
  }

  function onVisibleChange(bindingId: string, visible: boolean): void {
    if (!params.enabled) return;
    setDraftById((prev) => {
      const draft = prev[bindingId];
      if (!draft) return prev;
      return { ...prev, [bindingId]: { ...draft, visible } };
    });
  }

  function commit(bindingId: string): void {
    const node = nodeRef.current;
    if (!node || !params.enabled) return;
    const prev = node.businessData.dataBindings.find((item) => item.id === bindingId);
    const draft = draftById[bindingId];
    if (!prev || !draft) return;

    params.patchBinding(buildBindingFromDraft({ id: bindingId, draft, prev }));
    syncDraftsFromNode(params.resolveFreshNode());
  }

  function onBlur(bindingId: string): void {
    editingKeyRef.current = null;
    if (!params.enabled) {
      rollbackDraft(bindingId);
      return;
    }
    commit(bindingId);
  }

  function onKeyDown(
    event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    bindingId: string,
  ): void {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      rollbackDraft(bindingId);
    }
  }

  function onAdd(): void {
    if (!params.enabled) return;
    const bindingId = params.addBinding();
    if (!bindingId) return;
    syncDraftsFromNode(params.resolveFreshNode());
  }

  function onRemove(bindingId: string): void {
    if (!params.enabled) return;
    params.removeBinding(bindingId);
    syncDraftsFromNode(params.resolveFreshNode());
    if (editingKeyRef.current?.startsWith(`${bindingId}:`)) editingKeyRef.current = null;
  }

  return {
    draftById,
    onFocus,
    onInput,
    onAlignChange,
    onVisibleChange,
    onBlur,
    onKeyDown,
    onAdd,
    onRemove,
  };
}
