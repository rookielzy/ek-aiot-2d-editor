import type { BindingCatalog, CatalogProperty, CatalogResolution } from "./bindingCatalog";

/** Bounds how many exact resolutions run at once so a large node cannot flood the host catalog. */
export const DEFAULT_BINDING_VALIDATION_CONCURRENCY = 4;
/** Bounds authoritative results kept per session; identities past the limit are simply re-resolved. */
export const DEFAULT_BINDING_VALIDATION_CACHE_LIMIT = 200;

export interface BindingValidationRequest {
  readonly deviceId: string;
  readonly propertyId: string;
}

/**
 * Exact existence checks for already configured identifiers, kept separate from search pagination.
 * Only a catalog resolver can confirm absence; a missing resolver, a failure or an unknown result
 * all surface as `unknown`. Identical concurrent requests are merged and authoritative results are
 * cached with a bound, so validation never downloads a directory and never guesses by name.
 */
export interface BindingValidationSession {
  resolve(request: BindingValidationRequest): Promise<CatalogResolution<CatalogProperty>>;
  /** Drop cached authoritative results, optionally for one device, so the next resolve re-queries. */
  invalidate(deviceId?: string): void;
  dispose(): void;
}

export function createBindingValidationSession(
  catalog: BindingCatalog | null | undefined,
  options?: {
    readonly concurrency?: number;
    readonly cacheLimit?: number;
  },
): BindingValidationSession {
  const concurrency = Math.max(
    1,
    Math.floor(options?.concurrency ?? DEFAULT_BINDING_VALIDATION_CONCURRENCY),
  );
  const cacheLimit = Math.max(
    1,
    Math.floor(options?.cacheLimit ?? DEFAULT_BINDING_VALIDATION_CACHE_LIMIT),
  );
  const authoritative = new Map<string, CatalogResolution<CatalogProperty>>();
  const inflight = new Map<string, Promise<CatalogResolution<CatalogProperty>>>();
  const controllers = new Set<AbortController>();
  const queue: Array<{
    readonly task: (signal: AbortSignal) => Promise<CatalogResolution<CatalogProperty>>;
    readonly resolve: (result: CatalogResolution<CatalogProperty>) => void;
  }> = [];
  let active = 0;
  let disposed = false;

  const identity = (deviceId: string, propertyId: string) => `${deviceId}\u0000${propertyId}`;

  function remember(id: string, result: CatalogResolution<CatalogProperty>): void {
    // Upsert and keep the entry bounded: the least recently resolved identities are evicted first.
    authoritative.delete(id);
    authoritative.set(id, result);
    while (authoritative.size > cacheLimit) {
      const oldest = authoritative.keys().next().value;
      if (oldest === undefined) break;
      authoritative.delete(oldest);
    }
  }

  function pump(): void {
    while (!disposed && active < concurrency && queue.length > 0) {
      const item = queue.shift()!;
      active++;
      const controller = new AbortController();
      controllers.add(controller);
      // Isolate a host that throws synchronously: it must not unwind the queue or stall later work.
      let result: Promise<CatalogResolution<CatalogProperty>>;
      try {
        result = item.task(controller.signal);
      } catch {
        result = Promise.resolve({ status: "unknown" });
      }
      result
        .then(
          (value) => item.resolve(value ?? { status: "unknown" }),
          () => item.resolve({ status: "unknown" }),
        )
        .finally(() => {
          controllers.delete(controller);
          active--;
          pump();
        });
    }
  }

  function schedule(
    task: (signal: AbortSignal) => Promise<CatalogResolution<CatalogProperty>>,
  ): Promise<CatalogResolution<CatalogProperty>> {
    return new Promise((resolve) => {
      queue.push({ task, resolve });
      pump();
    });
  }

  return {
    resolve(request) {
      const deviceId = request.deviceId.trim();
      const propertyId = request.propertyId.trim();
      if (disposed || !deviceId || !propertyId || !catalog?.resolveProperty)
        return Promise.resolve({ status: "unknown" });
      const id = identity(deviceId, propertyId);
      const cached = authoritative.get(id);
      if (cached) {
        // Touch the entry so the bounded cache evicts least recently used identities first.
        authoritative.delete(id);
        authoritative.set(id, cached);
        return Promise.resolve(cached);
      }
      const pending = inflight.get(id);
      if (pending) return pending;
      const promise = schedule((signal) =>
        catalog.resolveProperty!({ deviceId, propertyId, signal }),
      )
        .then((result) => {
          const resolution: CatalogResolution<CatalogProperty> = result ?? { status: "unknown" };
          // A failure or unknown result is never cached, so retry and refresh stay authoritative.
          if (!disposed && resolution.status !== "unknown") remember(id, resolution);
          return resolution;
        })
        .finally(() => {
          inflight.delete(id);
        });
      inflight.set(id, promise);
      return promise;
    },
    invalidate(deviceId) {
      if (deviceId === undefined) {
        authoritative.clear();
        return;
      }
      const prefix = `${deviceId.trim()}\u0000`;
      for (const id of [...authoritative.keys()]) {
        if (id.startsWith(prefix)) authoritative.delete(id);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const controller of controllers) controller.abort();
      controllers.clear();
      for (const item of queue.splice(0)) item.resolve({ status: "unknown" });
      inflight.clear();
      authoritative.clear();
    },
  };
}
