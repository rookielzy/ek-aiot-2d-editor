import { computed, type ComputedRef } from "vue";
import type { DataBindingItem } from "../../types/schema";
import { formatNumberForInput, parseFiniteNumber } from "../../utils/numberInput";
import { useControlDraftSession } from "./useControlDraftSession";
import type { ControlDraftCommitResult } from "../../stores/editor/controlDraftCoordinator";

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

const TEXT_FIELDS: DataBindingDraftField[] = [
  "propertyId",
  "propertyName",
  "x",
  "y",
  "fontSize",
  "fill",
  "fontFamily",
  "unit",
  "precision",
  "prefix",
  "suffix",
];

export function useDataBindingDraft(params: {
  nodeId: ComputedRef<string>;
  binding: ComputedRef<DataBindingItem>;
  enabled: ComputedRef<boolean>;
  patchBinding: (binding: DataBindingItem) => ControlDraftCommitResult;
  resolveFreshBinding: () => DataBindingItem | null;
}) {
  const targetKey = computed(() => `binding:${params.nodeId.value}:${params.binding.value.id}`);
  const sessions = Object.fromEntries(
    TEXT_FIELDS.map((field) => [
      field,
      useControlDraftSession({
        targetKey,
        fieldKey: `binding.${field}`,
        enabled: params.enabled,
        canonicalValue: computed(() => createBindingDraft(params.binding.value)[field]),
        ...(field === "fill"
          ? {
              createProjection: (fill: string) => ({
                kind: "data-binding-relative-visual" as const,
                nodeId: params.nodeId.value,
                bindingId: params.binding.value.id,
                patch: { fill },
              }),
            }
          : {}),
        commit: (raw) => {
          const current = params.resolveFreshBinding();
          return current
            ? params.patchBinding(patchBindingField(current, field, raw))
            : { status: "no-op" as const };
        },
      }),
    ]),
  ) as Record<
    DataBindingDraftField,
    ReturnType<typeof useControlDraftSession<string, ControlDraftCommitResult>>
  >;

  function commitDiscrete(
    ...[field, value]: ["propertyId", string] | ["align", BindingAlign] | ["visible", boolean]
  ): void {
    if (!params.enabled.value) return;
    const current = params.resolveFreshBinding();
    if (current) params.patchBinding(patchBindingField(current, field, value));
  }
  return { sessions, commitDiscrete };
}
