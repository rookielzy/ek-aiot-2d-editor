import type { DataBindingItem } from "../../types/schema";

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
