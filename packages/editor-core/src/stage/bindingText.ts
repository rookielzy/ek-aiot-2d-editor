import { EditorMode, type EditorMode as EditorModeValue } from "../types/interaction";
import type { DataBindingItem } from "../types/schema";
import type { BindingRuntimeValue, BindingValues } from "../types/runtime";

export function buildBindingKey(params: { deviceId?: string; propertyId: string }): string | null {
  const deviceId = typeof params.deviceId === "string" ? params.deviceId.trim() : "";
  const propertyId = params.propertyId.trim();
  if (deviceId.length === 0 || propertyId.length === 0) return null;
  return `${deviceId}:${propertyId}`;
}

function getPrefix(binding: DataBindingItem): string {
  if (binding.format.showLabel === false) {
    return binding.format.prefix ?? "";
  }
  return binding.format.prefix ?? `${binding.propertyName}: `;
}

function getUnit(binding: DataBindingItem): string {
  return binding.format.unit ? ` ${binding.format.unit}` : "";
}

function getSuffix(binding: DataBindingItem): string {
  return binding.format.suffix ?? "";
}

function resolveRuntimeValueText(params: {
  value: BindingRuntimeValue | undefined;
  precision: number;
}): string {
  const { value, precision } = params;
  if (value === null || value === undefined) return "--";

  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "--";
    return value.toFixed(precision);
  }

  if (typeof value === "string") {
    if (value.trim().length === 0) return "--";
    return value;
  }

  return value ? "true" : "false";
}

export function formatBindingPreviewText(binding: DataBindingItem): string {
  return `${getPrefix(binding)}--${getUnit(binding)}${getSuffix(binding)}`;
}

export function formatBindingRuntimeText(params: {
  mode: EditorModeValue;
  deviceId?: string;
  binding: DataBindingItem;
  bindingValues: BindingValues;
  nodeValues?: Readonly<Record<string, BindingRuntimeValue>>;
  nodeEnumLabels?: Readonly<Record<string, string>>;
}): string {
  const { mode, deviceId, binding, bindingValues, nodeValues, nodeEnumLabels } = params;
  if (mode !== EditorMode.DISPLAY && nodeValues === undefined)
    return formatBindingPreviewText(binding);

  const propertyId = binding.propertyId.trim();
  const hasNodeScope = nodeValues !== undefined;
  const hasNodeValue =
    hasNodeScope &&
    propertyId.length > 0 &&
    Object.prototype.hasOwnProperty.call(nodeValues, propertyId);
  const bindingKey = hasNodeScope
    ? null
    : buildBindingKey({ deviceId, propertyId: binding.propertyId });
  const rawValue = hasNodeScope
    ? hasNodeValue
      ? nodeValues[propertyId]
      : undefined
    : bindingKey && Object.prototype.hasOwnProperty.call(bindingValues, bindingKey)
      ? bindingValues[bindingKey]
      : undefined;

  const enumLabel =
    hasNodeValue &&
    rawValue !== null &&
    rawValue !== undefined &&
    nodeEnumLabels !== undefined &&
    Object.prototype.hasOwnProperty.call(nodeEnumLabels, propertyId)
      ? nodeEnumLabels[propertyId]
      : undefined;

  const valueText =
    enumLabel !== undefined && enumLabel.trim().length > 0
      ? enumLabel
      : resolveRuntimeValueText({
          value: rawValue,
          precision: binding.format.precision,
        });

  return `${getPrefix(binding)}${valueText}${getUnit(binding)}${getSuffix(binding)}`;
}
