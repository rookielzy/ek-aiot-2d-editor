import type { NodeInstance } from "../../../types/schema";
import type { BindingValues } from "../../../types/runtime";

import { buildBindingKey } from "../bindingText";

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function resolveRuntimeVisualRuleColor(
  bindingValues: BindingValues,
  node: NodeInstance,
  target: "fill" | "stroke",
): string | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  const deviceId = node.businessData.deviceInfo.deviceId;

  for (const rule of rules) {
    if (rule.target !== target) continue;
    const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
    if (!bindingKey) continue;

    const value = bindingValues[bindingKey];

    if (rule.mode === "boolean") {
      if (typeof value !== "boolean") continue;
      for (const item of rule.cases) {
        if (item.when !== value) continue;
        if (typeof item.value !== "string" || !isHexColor(item.value)) break;
        return item.value;
      }
      continue;
    }

    if (rule.mode === "enum") {
      if (value === null || value === undefined) continue;
      if (typeof value === "number" && !Number.isFinite(value)) continue;
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
        continue;

      for (const item of rule.cases) {
        const when = item.when;
        if (typeof when === "string" && when.trim().length === 0) continue;
        if (when !== value) continue;
        if (typeof item.value !== "string" || !isHexColor(item.value)) break;
        return item.value;
      }
      continue;
    }

    if (typeof value !== "number" || !Number.isFinite(value)) continue;

    for (const item of rule.cases) {
      const minRaw = item.when.min;
      const maxRaw = item.when.max;
      const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
      const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
      if (min === undefined && max === undefined) continue;
      if (min !== undefined && max !== undefined && min > max) continue;
      if (min !== undefined && value < min) continue;
      if (max !== undefined && value > max) continue;
      if (typeof item.value !== "string" || !isHexColor(item.value)) break;
      return item.value;
    }
  }

  return null;
}

export function resolveRuntimeVisualRuleOpacity(
  bindingValues: BindingValues,
  node: NodeInstance,
): number | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  const deviceId = node.businessData.deviceInfo.deviceId;

  for (const rule of rules) {
    if (rule.target !== "opacity") continue;
    const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
    if (!bindingKey) continue;

    const value = bindingValues[bindingKey];

    if (rule.mode === "boolean") {
      if (typeof value !== "boolean") continue;
      for (const item of rule.cases) {
        if (item.when !== value) continue;
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
        return Math.min(1, Math.max(0, item.value));
      }
      continue;
    }

    if (rule.mode === "enum") {
      if (value === null || value === undefined) continue;
      if (typeof value === "number" && !Number.isFinite(value)) continue;
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
        continue;

      for (const item of rule.cases) {
        const when = item.when;
        if (typeof when === "string" && when.trim().length === 0) continue;
        if (when !== value) continue;
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
        return Math.min(1, Math.max(0, item.value));
      }
      continue;
    }

    if (typeof value !== "number" || !Number.isFinite(value)) continue;

    for (const item of rule.cases) {
      const minRaw = item.when.min;
      const maxRaw = item.when.max;
      const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
      const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
      if (min === undefined && max === undefined) continue;
      if (min !== undefined && max !== undefined && min > max) continue;
      if (min !== undefined && value < min) continue;
      if (max !== undefined && value > max) continue;
      if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
      return Math.min(1, Math.max(0, item.value));
    }
  }

  return null;
}

export function resolveRuntimeVisualRuleBlinkDimFactor(
  bindingValues: BindingValues,
  node: NodeInstance,
): number | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  const deviceId = node.businessData.deviceInfo.deviceId;

  for (const rule of rules) {
    if (rule.target !== "blink") continue;
    const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
    if (!bindingKey) continue;

    const value = bindingValues[bindingKey];

    if (rule.mode === "boolean") {
      if (typeof value !== "boolean") continue;
      for (const item of rule.cases) {
        if (item.when !== value) continue;
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
        return Math.min(1, Math.max(0, item.value));
      }
      continue;
    }

    if (rule.mode === "enum") {
      if (value === null || value === undefined) continue;
      if (typeof value === "number" && !Number.isFinite(value)) continue;
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
        continue;

      for (const item of rule.cases) {
        const when = item.when;
        if (typeof when === "string" && when.trim().length === 0) continue;
        if (when !== value) continue;
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
        return Math.min(1, Math.max(0, item.value));
      }
      continue;
    }

    if (typeof value !== "number" || !Number.isFinite(value)) continue;

    for (const item of rule.cases) {
      const minRaw = item.when.min;
      const maxRaw = item.when.max;
      const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
      const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
      if (min === undefined && max === undefined) continue;
      if (min !== undefined && max !== undefined && min > max) continue;
      if (min !== undefined && value < min) continue;
      if (max !== undefined && value > max) continue;
      if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
      return Math.min(1, Math.max(0, item.value));
    }
  }

  return null;
}

export function resolveRuntimeVisualRuleVisible(
  bindingValues: BindingValues,
  node: NodeInstance,
): boolean | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  const deviceId = node.businessData.deviceInfo.deviceId;

  for (const rule of rules) {
    if (rule.target !== "visible") continue;
    const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
    if (!bindingKey) continue;

    const value = bindingValues[bindingKey];

    if (rule.mode === "boolean") {
      if (typeof value !== "boolean") continue;
      for (const item of rule.cases) {
        if (item.when !== value) continue;
        if (typeof item.value !== "boolean") break;
        return item.value;
      }
      continue;
    }

    if (rule.mode === "enum") {
      if (value === null || value === undefined) continue;
      if (typeof value === "number" && !Number.isFinite(value)) continue;
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
        continue;

      for (const item of rule.cases) {
        const when = item.when;
        if (typeof when === "string" && when.trim().length === 0) continue;
        if (when !== value) continue;
        if (typeof item.value !== "boolean") break;
        return item.value;
      }
      continue;
    }

    if (typeof value !== "number" || !Number.isFinite(value)) continue;

    for (const item of rule.cases) {
      const minRaw = item.when.min;
      const maxRaw = item.when.max;
      const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
      const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
      if (min === undefined && max === undefined) continue;
      if (min !== undefined && max !== undefined && min > max) continue;
      if (min !== undefined && value < min) continue;
      if (max !== undefined && value > max) continue;
      if (typeof item.value !== "boolean") break;
      return item.value;
    }
  }

  return null;
}

