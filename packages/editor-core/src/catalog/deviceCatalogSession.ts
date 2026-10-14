import type {
  BindingCatalog,
  CatalogQuery,
  CatalogProperty,
  CatalogDevice,
  CatalogPage,
  CatalogResolution,
} from "./bindingCatalog";

export interface CatalogSnapshot<T> {
  readonly items: readonly T[];
  readonly search: string;
  readonly status: "idle" | "loading" | "ready" | "loading-more" | "error";
  readonly nextCursor?: string;
}

/** One source and document context per session. Successful page cache is bounded; errors are not cached. */
function createCatalogSession<T extends { readonly name?: string; readonly unit?: string }>(
  query: ((query: CatalogQuery) => Promise<CatalogPage<T>>) | undefined,
  resolver: ((id: string, signal: AbortSignal) => Promise<CatalogResolution<T>>) | undefined,
  identity: (item: T) => string,
) {
  let state: CatalogSnapshot<T> = { items: [], search: "", status: "idle" };
  let generation = 0;
  let disposed = false;
  let acceptingSelection = false;
  let request: AbortController | undefined;
  let pending: Promise<void> | undefined;
  let failedCursor: string | undefined;
  const cache = new Map<string, CatalogPage<T>>();
  const listeners = new Set<() => void>();
  const consumed = new Set<string>();
  function publish(next: CatalogSnapshot<T>) {
    state = next;
    for (const listener of listeners) listener();
  }
  async function load(cursor?: string): Promise<void> {
    if (!query || disposed) {
      publish({ ...state, status: "ready" });
      return;
    }
    const current = generation;
    const controller = new AbortController();
    request = controller;
    const search = state.search;
    const key = JSON.stringify([search, cursor]);
    publish({ ...state, status: cursor === undefined ? "loading" : "loading-more" });
    try {
      const page =
        cache.get(key) ??
        (await query({ search, cursor, pageSize: 50, signal: controller.signal }));
      if (disposed || current !== generation || controller.signal.aborted) return;
      cache.delete(key);
      cache.set(key, page);
      while (cache.size > 32) cache.delete(cache.keys().next().value!);
      if (cursor !== undefined) consumed.add(cursor);
      const merged = new Map(
        (cursor === undefined ? [] : state.items).map((item) => [identity(item), item]),
      );
      for (const item of page.items) {
        if (!identity(item).trim()) continue;
        const previous = merged.get(identity(item));
        merged.set(identity(item), {
          ...previous,
          ...item,
          name: item.name ?? previous?.name,
          ...(item.unit !== undefined || previous?.unit !== undefined
            ? { unit: item.unit ?? previous?.unit }
            : {}),
        });
      }
      const nextCursor =
        page.nextCursor && !consumed.has(page.nextCursor) ? page.nextCursor : undefined;
      publish({ items: [...merged.values()], search, status: "ready", nextCursor });
    } catch {
      if (disposed || current !== generation || controller.signal.aborted) return;
      failedCursor = cursor;
      publish({ ...state, status: "error" });
    }
  }
  function search(value: string, refresh = false): Promise<void> {
    acceptingSelection = true;
    generation++;
    request?.abort();
    consumed.clear();
    if (refresh) cache.clear();
    publish({ items: [], search: value.trim(), status: "idle" });
    pending = load();
    return pending;
  }
  return {
    getSnapshot: () => state,
    isCurrent: (item: T) => !disposed && acceptingSelection && state.items.includes(item),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    search,
    refresh: () => search(state.search, true),
    retry() {
      if (state.status === "loading" || state.status === "loading-more")
        return pending ?? Promise.resolve();
      pending = load(failedCursor);
      return pending;
    },
    next(): Promise<void> {
      if (state.status === "loading" || state.status === "loading-more")
        return pending ?? Promise.resolve();
      if (!state.nextCursor || state.status === "error") return Promise.resolve();
      pending = load(state.nextCursor);
      return pending;
    },
    async resolve(deviceId: string, signal: AbortSignal): Promise<CatalogResolution<T>> {
      try {
        return (await resolver?.(deviceId, signal)) ?? { status: "unknown" };
      } catch {
        return { status: "unknown" };
      }
    },
    cancel(clearCache = false) {
      acceptingSelection = false;
      generation++;
      request?.abort();
      if (clearCache) cache.clear();
    },
    dispose() {
      acceptingSelection = false;
      disposed = true;
      generation++;
      request?.abort();
      cache.clear();
      listeners.clear();
    },
  };
}
export function createDeviceCatalogSession(catalog: BindingCatalog | null | undefined) {
  return createCatalogSession<CatalogDevice>(
    catalog ? (query) => catalog.queryDevices(query) : undefined,
    catalog?.resolveDevice
      ? (deviceId, signal) => catalog.resolveDevice!({ deviceId, signal })
      : undefined,
    (item) => item.deviceId,
  );
}
export function createPropertyCatalogSession(
  catalog: BindingCatalog | null | undefined,
  deviceId: string,
) {
  return createCatalogSession<CatalogProperty>(
    catalog?.queryProperties
      ? (query) => catalog.queryProperties!({ ...query, deviceId })
      : undefined,
    catalog?.resolveProperty
      ? (propertyId, signal) => catalog.resolveProperty!({ deviceId, propertyId, signal })
      : undefined,
    (item) => item.propertyId,
  );
}
/** Presentation adapter shared by the device and measurement pickers. */
export interface CatalogPickerItem {
  readonly id: string;
  readonly name?: string;
  readonly unit?: string;
}
export function createBindingCatalogPickerSession(
  catalog: BindingCatalog | null | undefined,
  propertyDeviceId?: string,
) {
  function project(item: CatalogDevice | CatalogProperty): CatalogPickerItem {
    return {
      id: "deviceId" in item ? item.deviceId : item.propertyId,
      name: item.name,
      unit: "unit" in item ? item.unit : undefined,
    };
  }
  const property = propertyDeviceId !== undefined;
  return createCatalogSession<CatalogPickerItem>(
    catalog && (!property || catalog.queryProperties)
      ? async (query) => {
          const page = property
            ? await catalog.queryProperties!({ ...query, deviceId: propertyDeviceId! })
            : await catalog.queryDevices(query);
          return { ...page, items: page.items.map(project) };
        }
      : undefined,
    async (id, signal) => {
      const result = property
        ? await catalog?.resolveProperty?.({ deviceId: propertyDeviceId!, propertyId: id, signal })
        : await catalog?.resolveDevice?.({ deviceId: id, signal });
      return result?.status === "found"
        ? { status: "found", item: project(result.item) }
        : (result ?? { status: "unknown" });
    },
    (item) => item.id,
  );
}
export type DeviceCatalogSnapshot = CatalogSnapshot<CatalogDevice>;
export type DeviceCatalogSession = ReturnType<typeof createDeviceCatalogSession>;
export type PropertyCatalogSession = ReturnType<typeof createPropertyCatalogSession>;
