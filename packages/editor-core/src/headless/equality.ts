import type { DataBindingItem, RuntimeHttpDataset } from "../types/schema";

export function areDataBindingItemsEqual(a: DataBindingItem, b: DataBindingItem): boolean {
  if (a.id !== b.id) return false;
  if (a.propertyId !== b.propertyId) return false;
  if (a.propertyName !== b.propertyName) return false;

  if (a.relativeVisual.x !== b.relativeVisual.x) return false;
  if (a.relativeVisual.y !== b.relativeVisual.y) return false;
  if (a.relativeVisual.fontSize !== b.relativeVisual.fontSize) return false;
  if (a.relativeVisual.fill !== b.relativeVisual.fill) return false;
  if (a.relativeVisual.fontFamily !== b.relativeVisual.fontFamily) return false;
  if (a.relativeVisual.align !== b.relativeVisual.align) return false;
  if (a.relativeVisual.visible !== b.relativeVisual.visible) return false;

  if (a.format.unit !== b.format.unit) return false;
  if (a.format.precision !== b.format.precision) return false;
  if (a.format.prefix !== b.format.prefix) return false;
  if (a.format.suffix !== b.format.suffix) return false;

  return true;
}

function areRuntimeDatasetEntriesEqual(
  a: RuntimeHttpDataset["request"]["headers"][number],
  b: RuntimeHttpDataset["request"]["headers"][number],
): boolean {
  return a.id === b.id && a.key === b.key && a.value === b.value && a.enabled === b.enabled;
}

export function areRuntimeHttpDatasetsEqual(a: RuntimeHttpDataset, b: RuntimeHttpDataset): boolean {
  if (a.id !== b.id) return false;
  if (a.name !== b.name) return false;
  if (a.enabled !== b.enabled) return false;

  if (a.request.method !== b.request.method) return false;
  if (a.request.url !== b.request.url) return false;
  if (a.request.bodyJson !== b.request.bodyJson) return false;
  if (a.request.includeRequiredKeys !== b.request.includeRequiredKeys) return false;
  if (a.request.requiredKeysParamName !== b.request.requiredKeysParamName) return false;
  if (a.request.intervalMs !== b.request.intervalMs) return false;
  if (a.request.timeoutMs !== b.request.timeoutMs) return false;

  if (a.request.query.length !== b.request.query.length) return false;
  for (const [index, entry] of a.request.query.entries()) {
    const other = b.request.query[index];
    if (!other || !areRuntimeDatasetEntriesEqual(entry, other)) return false;
  }

  if (a.request.headers.length !== b.request.headers.length) return false;
  for (const [index, entry] of a.request.headers.entries()) {
    const other = b.request.headers[index];
    if (!other || !areRuntimeDatasetEntriesEqual(entry, other)) return false;
  }

  if (a.mapping.mode !== b.mapping.mode) return false;
  if (a.mapping.mode === "object" && b.mapping.mode === "object") {
    return a.mapping.objectPath === b.mapping.objectPath;
  }
  if (a.mapping.mode === "array" && b.mapping.mode === "array") {
    return (
      a.mapping.arrayPath === b.mapping.arrayPath &&
      a.mapping.keyField === b.mapping.keyField &&
      a.mapping.valueField === b.mapping.valueField
    );
  }

  return a.mapping.mode === "v1" && b.mapping.mode === "v1";
}
