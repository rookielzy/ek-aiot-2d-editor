import { parseBindingKey } from "../runtime/bindingKey";
import type { BindingValues } from "../types/runtime";

/** Bounds the observed index so a hostile or accidental value map cannot grow without limit. */
export const DEFAULT_OBSERVED_BINDING_LIMIT = 500;

export interface ObservedBindingIndex {
  /** Included valid candidates; keys past the limit are dropped and reported by `truncated`. */
  readonly size: number;
  readonly truncated: boolean;
  /** Bumped only when the observed key set actually changes, never on value-only updates. */
  readonly revision: number;
  /** Replace the observed key set. Returns true when the index was rebuilt. */
  replaceKeys(keys: readonly string[]): boolean;
  deviceIds(): readonly string[];
  propertyIds(deviceId: string): readonly string[];
}

function keySignature(keys: Iterable<string>): string {
  const canonical = new Set<string>();
  for (const key of keys) {
    const parsed = parseBindingKey(key);
    if (parsed) canonical.add(`${parsed.deviceId}:${parsed.propertyId}`);
  }
  return [...canonical].sort().join("\n");
}

/**
 * Sorted signature of the valid observed keys in a value map. Shells memoize the index on this
 * so frequent value changes with an unchanged key set do not rebuild candidates.
 */
export function observedBindingKeySignature(values: BindingValues): string {
  return keySignature(Object.keys(values));
}

export function createObservedBindingIndex(input?: {
  readonly limit?: number;
}): ObservedBindingIndex {
  const limit = Math.max(1, Math.floor(input?.limit ?? DEFAULT_OBSERVED_BINDING_LIMIT));
  let signature = "";
  let revision = 0;
  let size = 0;
  let truncated = false;
  let deviceIds: string[] = [];
  let propertiesByDevice = new Map<string, string[]>();

  function rebuild(keys: readonly string[]): void {
    const seen = new Set<string>();
    const devices: string[] = [];
    const properties = new Map<string, string[]>();
    const indexes = new Map<string, Set<string>>();
    let included = 0;
    let nextTruncated = false;
    for (const key of keys) {
      const parsed = parseBindingKey(key);
      if (!parsed) continue;
      const canonical = `${parsed.deviceId}:${parsed.propertyId}`;
      if (seen.has(canonical)) continue;
      seen.add(canonical);
      if (included >= limit) {
        nextTruncated = true;
        continue;
      }
      included++;
      let list = properties.get(parsed.deviceId);
      let index = indexes.get(parsed.deviceId);
      if (!list || !index) {
        list = [];
        index = new Set();
        properties.set(parsed.deviceId, list);
        indexes.set(parsed.deviceId, index);
        devices.push(parsed.deviceId);
      }
      if (!index.has(parsed.propertyId)) {
        index.add(parsed.propertyId);
        list.push(parsed.propertyId);
      }
    }
    deviceIds = devices;
    propertiesByDevice = properties;
    size = included;
    truncated = nextTruncated;
  }

  return {
    get size() {
      return size;
    },
    get truncated() {
      return truncated;
    },
    get revision() {
      return revision;
    },
    replaceKeys(keys) {
      const next = keySignature(keys);
      if (next === signature) return false;
      signature = next;
      revision++;
      rebuild(keys);
      return true;
    },
    deviceIds: () => deviceIds,
    propertyIds: (deviceId) => propertiesByDevice.get(deviceId) ?? [],
  };
}
