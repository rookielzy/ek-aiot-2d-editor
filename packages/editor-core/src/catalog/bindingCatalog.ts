/** Catalog identities use the same device/property IDs as bindingValues. */
export interface CatalogDevice {
  readonly deviceId: string;
  readonly name?: string;
}
export interface CatalogProperty {
  readonly propertyId: string;
  readonly name?: string;
  readonly unit?: string;
}
export interface CatalogQuery {
  readonly search: string;
  readonly cursor?: string;
  readonly pageSize: number;
  readonly signal: AbortSignal;
}
export interface CatalogPage<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string;
}
/** Only exact resolution can establish absence; search pages cannot. */
export type CatalogResolution<T> =
  | { readonly status: "found"; readonly item: T }
  | { readonly status: "missing" }
  | { readonly status: "unknown" };
export interface BindingCatalog {
  queryDevices(query: CatalogQuery): Promise<CatalogPage<CatalogDevice>>;
  queryProperties?(
    query: CatalogQuery & { readonly deviceId: string },
  ): Promise<CatalogPage<CatalogProperty>>;
  resolveDevice?(query: {
    readonly deviceId: string;
    readonly signal: AbortSignal;
  }): Promise<CatalogResolution<CatalogDevice>>;
  resolveProperty?(query: {
    readonly deviceId: string;
    readonly propertyId: string;
    readonly signal: AbortSignal;
  }): Promise<CatalogResolution<CatalogProperty>>;
}

export function createStaticBindingCatalog(input: {
  readonly devices: readonly CatalogDevice[];
  readonly properties?: Readonly<Record<string, readonly CatalogProperty[]>>;
}): BindingCatalog {
  const devices = [...new Map(input.devices.map((item) => [item.deviceId, { ...item }])).values()];
  const properties = new Map(
    Object.entries(input.properties ?? {}).map(([id, items]) => [
      id,
      items.map((item) => ({ ...item })),
    ]),
  );
  function page<T extends { readonly name?: string }>(
    items: readonly T[],
    query: CatalogQuery,
    identity: (item: T) => string,
  ): CatalogPage<T> {
    query.signal.throwIfAborted();
    const search = query.search.trim().toLocaleLowerCase();
    const matches = items.filter((item) =>
      `${identity(item)}\n${item.name ?? ""}`.toLocaleLowerCase().includes(search),
    );
    const start = Math.max(0, Number(query.cursor) || 0);
    const end = start + Math.max(1, Math.min(200, query.pageSize));
    return {
      items: matches.slice(start, end),
      nextCursor: end < matches.length ? String(end) : undefined,
    };
  }
  return {
    async queryDevices(query) {
      return page(devices, query, (item) => item.deviceId);
    },
    async resolveDevice(query) {
      query.signal.throwIfAborted();
      const item = devices.find((item) => item.deviceId === query.deviceId);
      return item ? { status: "found", item } : { status: "missing" };
    },
    ...(input.properties === undefined
      ? {}
      : {
          async queryProperties(query: CatalogQuery & { readonly deviceId: string }) {
            return page(properties.get(query.deviceId) ?? [], query, (item) => item.propertyId);
          },
          async resolveProperty(query: {
            readonly deviceId: string;
            readonly propertyId: string;
            readonly signal: AbortSignal;
          }): Promise<CatalogResolution<CatalogProperty>> {
            query.signal.throwIfAborted();
            const item = properties
              .get(query.deviceId)
              ?.find((item) => item.propertyId === query.propertyId);
            return item ? { status: "found", item } : { status: "missing" };
          },
        }),
  };
}
