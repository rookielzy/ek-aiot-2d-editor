export interface ParsedBindingKey {
  readonly deviceId: string;
  readonly propertyId: string;
}

/** Runtime binding keys are exactly `deviceId:propertyId` with one colon and no surrounding whitespace. */
export function isProtocolV1BindingKey(key: string): boolean {
  if (key.length === 0) return false;
  if (key !== key.trim()) return false;

  const first = key.indexOf(":");
  const last = key.lastIndexOf(":");

  if (first <= 0 || first >= key.length - 1) return false;
  if (first !== last) return false;

  return true;
}

export function parseBindingKey(key: string): ParsedBindingKey | null {
  if (!isProtocolV1BindingKey(key)) return null;
  const index = key.indexOf(":");
  return { deviceId: key.slice(0, index), propertyId: key.slice(index + 1) };
}
