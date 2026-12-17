import type {
  AddNodeDataBindingCommandOutput,
  DataBindingItem,
  DeepReadonly,
  DocumentCommandExecutionResult,
} from "@ek-aiot/2d-editor-core";

import type { ControlDraftCommitResult } from "../controller/controlDraftCoordinator";
import { formatNumberForInput, parseFiniteNumber } from "../utils/numberInput";
import { useControlDraftSession } from "./useControlDraftSession";

export type BindingAlign = DataBindingItem["relativeVisual"]["align"];
export type ReadonlyDataBinding = DeepReadonly<DataBindingItem>;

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

const NO_OP_RESULT: ControlDraftCommitResult = Object.freeze({ status: "no-op" });

function cloneBinding(binding: ReadonlyDataBinding): DataBindingItem {
  return {
    id: binding.id,
    propertyId: binding.propertyId,
    propertyName: binding.propertyName,
    relativeVisual: { ...binding.relativeVisual },
    format: { ...binding.format },
  };
}

function canonicalFieldValue(binding: ReadonlyDataBinding, field: DataBindingDraftField): string {
  switch (field) {
    case "propertyId":
    case "propertyName":
      return binding[field];
    case "x":
    case "y":
    case "fontSize":
      return formatNumberForInput(binding.relativeVisual[field]);
    case "fill":
    case "fontFamily":
      return binding.relativeVisual[field];
    case "unit":
      return binding.format.unit;
    case "precision":
      return formatNumberForInput(binding.format.precision);
    case "prefix":
    case "suffix":
      return binding.format[field] ?? "";
  }
}

function applyTextField(
  binding: ReadonlyDataBinding,
  field: DataBindingDraftField,
  raw: string,
): DataBindingItem | null {
  const next = cloneBinding(binding);
  switch (field) {
    case "propertyId":
    case "propertyName":
      next[field] = raw.trim();
      break;
    case "x":
    case "y":
    case "fontSize": {
      const value = parseFiniteNumber(raw);
      if (value === null) return null;
      next.relativeVisual[field] = value;
      break;
    }
    case "fill":
    case "fontFamily": {
      const value = raw.trim();
      if (value.length === 0) return null;
      next.relativeVisual[field] = value;
      break;
    }
    case "unit":
      next.format.unit = raw.trim();
      break;
    case "precision": {
      const value = parseFiniteNumber(raw);
      if (value === null) return null;
      next.format.precision = Math.trunc(value);
      break;
    }
    case "prefix":
    case "suffix": {
      const value = raw.trim();
      if (value.length === 0) delete next.format[field];
      else next.format[field] = value;
      break;
    }
  }
  return next;
}

export function useDataBindingDraft(params: {
  nodeId: string;
  binding: ReadonlyDataBinding;
  enabled: boolean;
  patchBinding: (binding: DataBindingItem) => ControlDraftCommitResult;
  resolveFreshBinding: () => ReadonlyDataBinding | null;
}) {
  const targetKey = `binding:${params.nodeId}:${params.binding.id}`;

  function commitField(field: DataBindingDraftField, raw: string): ControlDraftCommitResult {
    const current = params.resolveFreshBinding();
    if (!current) return NO_OP_RESULT;
    const next = applyTextField(current, field, raw);
    return next ? params.patchBinding(next) : NO_OP_RESULT;
  }

  const propertyId = useControlDraftSession({
    targetKey,
    fieldKey: "binding.propertyId",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "propertyId"),
    commit: (value) => commitField("propertyId", value),
  });
  const propertyName = useControlDraftSession({
    targetKey,
    fieldKey: "binding.propertyName",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "propertyName"),
    commit: (value) => commitField("propertyName", value),
  });
  const x = useControlDraftSession({
    targetKey,
    fieldKey: "binding.relativeVisual.x",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "x"),
    commit: (value) => commitField("x", value),
  });
  const y = useControlDraftSession({
    targetKey,
    fieldKey: "binding.relativeVisual.y",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "y"),
    commit: (value) => commitField("y", value),
  });
  const fontSize = useControlDraftSession({
    targetKey,
    fieldKey: "binding.relativeVisual.fontSize",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "fontSize"),
    commit: (value) => commitField("fontSize", value),
  });
  const fill = useControlDraftSession({
    targetKey,
    fieldKey: "binding.relativeVisual.fill",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "fill"),
    createProjection: (value) => ({
      kind: "data-binding-relative-visual",
      nodeId: params.nodeId,
      bindingId: params.binding.id,
      patch: { fill: value },
    }),
    commit: (value) => commitField("fill", value),
  });
  const fontFamily = useControlDraftSession({
    targetKey,
    fieldKey: "binding.relativeVisual.fontFamily",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "fontFamily"),
    commit: (value) => commitField("fontFamily", value),
  });
  const unit = useControlDraftSession({
    targetKey,
    fieldKey: "binding.format.unit",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "unit"),
    commit: (value) => commitField("unit", value),
  });
  const precision = useControlDraftSession({
    targetKey,
    fieldKey: "binding.format.precision",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "precision"),
    commit: (value) => commitField("precision", value),
  });
  const prefix = useControlDraftSession({
    targetKey,
    fieldKey: "binding.format.prefix",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "prefix"),
    commit: (value) => commitField("prefix", value),
  });
  const suffix = useControlDraftSession({
    targetKey,
    fieldKey: "binding.format.suffix",
    enabled: params.enabled,
    canonicalValue: canonicalFieldValue(params.binding, "suffix"),
    commit: (value) => commitField("suffix", value),
  });

  function sessionFor(field: DataBindingDraftField) {
    switch (field) {
      case "propertyId":
        return propertyId;
      case "propertyName":
        return propertyName;
      case "x":
        return x;
      case "y":
        return y;
      case "fontSize":
        return fontSize;
      case "fill":
        return fill;
      case "fontFamily":
        return fontFamily;
      case "unit":
        return unit;
      case "precision":
        return precision;
      case "prefix":
        return prefix;
      case "suffix":
        return suffix;
    }
  }

  function commitDiscrete(update: (binding: DataBindingItem) => void): ControlDraftCommitResult {
    if (!params.enabled) return NO_OP_RESULT;
    const current = params.resolveFreshBinding();
    if (!current) return NO_OP_RESULT;
    const next = cloneBinding(current);
    update(next);
    return params.patchBinding(next);
  }

  return {
    draft: {
      propertyId: propertyId.value,
      propertyName: propertyName.value,
      x: x.value,
      y: y.value,
      fontSize: fontSize.value,
      fill: fill.value,
      fontFamily: fontFamily.value,
      align: params.binding.relativeVisual.align,
      visible: params.binding.relativeVisual.visible,
      unit: unit.value,
      precision: precision.value,
      prefix: prefix.value,
      suffix: suffix.value,
    } satisfies DataBindingDraft,
    cancel: () => {
      for (const field of [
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
      ] as const)
        sessionFor(field).cancel();
    },
    onFocus: (field: DataBindingDraftField) => sessionFor(field).begin(),
    onInput: (field: DataBindingDraftField, raw: string) => sessionFor(field).input(raw),
    onBlur: (field: DataBindingDraftField) => sessionFor(field).commit(),
    onKeyDown: (field: DataBindingDraftField, event: React.KeyboardEvent<HTMLInputElement>) =>
      sessionFor(field).onKeyDown(event),
    fillColorInputRef: fill.colorInputRef,
    onAlignChange: (value: string) =>
      commitDiscrete((binding) => {
        binding.relativeVisual.align = value === "center" || value === "right" ? value : "left";
      }),
    onPropertyChange: (key: string) =>
      commitDiscrete((binding) => {
        binding.propertyId = key;
      }),
    onVisibleChange: (visible: boolean) =>
      commitDiscrete((binding) => {
        binding.relativeVisual.visible = visible;
      }),
  };
}

export function useDataBindingDrafts(params: {
  enabled: boolean;
  addBinding: () => DocumentCommandExecutionResult<AddNodeDataBindingCommandOutput>;
  removeBinding: (bindingId: string) => ControlDraftCommitResult;
}) {
  return {
    onAdd: (): string | null => {
      if (!params.enabled) return null;
      const result = params.addBinding();
      return result.status === "changed" && result.output ? result.output.bindingId : null;
    },
    onRemove: (bindingId: string): boolean => {
      if (!params.enabled) return false;
      return params.removeBinding(bindingId).status === "changed";
    },
  };
}
