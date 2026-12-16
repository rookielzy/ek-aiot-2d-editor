import type { NodeInstance } from "../../types/schema";
import type { BindingRuntimeValue, BindingValues } from "../../types/runtime";

import { buildBindingKey } from "../bindingText";

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function resolveRulePropertyValue(
  bindingValues: BindingValues,
  node: NodeInstance,
  propertyId: string,
  nodeValues?: Readonly<Record<string, BindingRuntimeValue>>,
): BindingRuntimeValue | undefined {
  const trimmedPropertyId = propertyId.trim();
  if (nodeValues !== undefined) {
    return trimmedPropertyId.length > 0 &&
      Object.prototype.hasOwnProperty.call(nodeValues, trimmedPropertyId)
      ? nodeValues[trimmedPropertyId]
      : undefined;
  }
  const bindingKey = buildBindingKey({
    deviceId: node.businessData.deviceInfo.deviceId,
    propertyId,
  });
  return bindingKey && Object.prototype.hasOwnProperty.call(bindingValues, bindingKey)
    ? bindingValues[bindingKey]
    : undefined;
}

export function resolveRuntimeVisualRuleColor(
  bindingValues: BindingValues,
  node: NodeInstance,
  target: "fill" | "stroke",
  nodeValues?: Readonly<Record<string, BindingRuntimeValue>>,
): string | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  for (const rule of rules) {
    if (rule.target !== target) continue;
    const value = resolveRulePropertyValue(bindingValues, node, rule.propertyId, nodeValues);
    if (value === undefined) continue;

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
      if (value === null) continue;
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
  nodeValues?: Readonly<Record<string, BindingRuntimeValue>>,
): number | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  for (const rule of rules) {
    if (rule.target !== "opacity") continue;
    const value = resolveRulePropertyValue(bindingValues, node, rule.propertyId, nodeValues);
    if (value === undefined) continue;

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
      if (value === null) continue;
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
  nodeValues?: Readonly<Record<string, BindingRuntimeValue>>,
): number | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  for (const rule of rules) {
    if (rule.target !== "blink") continue;
    const value = resolveRulePropertyValue(bindingValues, node, rule.propertyId, nodeValues);
    if (value === undefined) continue;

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
      if (value === null) continue;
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
  nodeValues?: Readonly<Record<string, BindingRuntimeValue>>,
): boolean | null {
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.length === 0) return null;

  for (const rule of rules) {
    if (rule.target !== "visible") continue;
    const value = resolveRulePropertyValue(bindingValues, node, rule.propertyId, nodeValues);
    if (value === undefined) continue;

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
      if (value === null) continue;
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
