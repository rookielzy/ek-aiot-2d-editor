import type {
  BindingCatalog,
  CatalogDevice,
  CatalogPage,
  CatalogResolution,
} from "./bindingCatalog";

export interface DeviceCatalogSnapshot {
  readonly items: readonly CatalogDevice[];
  readonly search: string;
  readonly status: "idle" | "loading" | "ready" | "loading-more" | "error";
  readonly nextCursor?: string;
}

/** One source and document context per session. Successful page cache is bounded; errors are not cached. */
export function createDeviceCatalogSession(catalog: BindingCatalog | null | undefined) {
  let state: DeviceCatalogSnapshot = { items: [], search: "", status: "idle" };
  let generation = 0;
  let disposed = false;
  let acceptingSelection = false;
  let request: AbortController | undefined;
  let pending: Promise<void> | undefined;
  let failedCursor: string | undefined;
  const cache = new Map<string, CatalogPage<CatalogDevice>>();
  const listeners = new Set<() => void>();
  const consumed = new Set<string>();
  function publish(next: DeviceCatalogSnapshot) {
    state = next;
    for (const listener of listeners) listener();
  }
  async function load(cursor?: string): Promise<void> {
    if (!catalog || disposed) {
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
        (await catalog.queryDevices({ search, cursor, pageSize: 50, signal: controller.signal }));
      if (disposed || current !== generation || controller.signal.aborted) return;
      cache.delete(key);
      cache.set(key, page);
      while (cache.size > 32) cache.delete(cache.keys().next().value!);
      if (cursor !== undefined) consumed.add(cursor);
      const merged = new Map(
        (cursor === undefined ? [] : state.items).map((item) => [item.deviceId, item]),
      );
      for (const item of page.items) {
        if (!item.deviceId.trim()) continue;
        const previous = merged.get(item.deviceId);
        merged.set(item.deviceId, { ...previous, ...item, name: item.name ?? previous?.name });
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
    isCurrent: (item: CatalogDevice) =>
      !disposed && acceptingSelection && state.items.includes(item),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    search,
    refresh: () => search(state.search, true),
    retry() {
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
    async resolve(
      deviceId: string,
      signal: AbortSignal,
    ): Promise<CatalogResolution<CatalogDevice>> {
      try {
        return (await catalog?.resolveDevice?.({ deviceId, signal })) ?? { status: "unknown" };
      } catch {
        return { status: "unknown" };
      }
    },
    cancel() {
      acceptingSelection = false;
      generation++;
      request?.abort();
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
export type DeviceCatalogSession = ReturnType<typeof createDeviceCatalogSession>;
