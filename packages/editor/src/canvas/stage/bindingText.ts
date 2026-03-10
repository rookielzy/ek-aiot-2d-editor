import { EditorMode, type EditorMode as EditorModeValue } from "../../types/interaction";
import type { DataBindingItem } from "../../types/schema";
import type { BindingRuntimeValue, BindingValues } from "../../types/runtime";

export function buildBindingKey(params: {
  deviceId?: string;
  propertyId: string;
}): string | null {
  const deviceId = typeof params.deviceId === "string" ? params.deviceId.trim() : "";
  const propertyId = params.propertyId.trim();
  if (deviceId.length === 0 || propertyId.length === 0) return null;
  return `${deviceId}:${propertyId}`;
}

function getPrefix(binding: DataBindingItem): string {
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
}): string {
  const { mode, deviceId, binding, bindingValues } = params;
  if (mode !== EditorMode.DISPLAY) return formatBindingPreviewText(binding);

  const bindingKey = buildBindingKey({ deviceId, propertyId: binding.propertyId });
  const valueText = resolveRuntimeValueText({
    value: bindingKey ? bindingValues[bindingKey] : undefined,
    precision: binding.format.precision,
  });

  return `${getPrefix(binding)}${valueText}${getUnit(binding)}${getSuffix(binding)}`;
}
