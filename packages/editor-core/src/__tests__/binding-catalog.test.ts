import { describe, expect, it, vi } from "vitest";
import {
  createStaticBindingCatalog,
  createDeviceCatalogSession,
  createPropertyCatalogSession,
  type BindingCatalog,
} from "../index";

describe("complete static binding catalog", () => {
  it("searches names and identities, pages same-name devices and resolves outside the page", async () => {
    const catalog = createStaticBindingCatalog({
      devices: [
        { deviceId: "a", name: "Pump" },
        { deviceId: "b", name: "Pump" },
        { deviceId: "c" },
      ],
    });
    const signal = new AbortController().signal;
    const first = await catalog.queryDevices({ search: "pump", pageSize: 1, signal });
    expect(first.items).toEqual([{ deviceId: "a", name: "Pump" }]);
    expect(
      await catalog.queryDevices({ search: "pump", cursor: first.nextCursor, pageSize: 1, signal }),
    ).toEqual({ items: [{ deviceId: "b", name: "Pump" }], nextCursor: undefined });
    expect((await catalog.queryDevices({ search: "c", pageSize: 20, signal })).items).toEqual([
      { deviceId: "c" },
    ]);
    expect(await catalog.resolveDevice!({ deviceId: "c", signal })).toEqual({
      status: "found",
      item: { deviceId: "c" },
    });
    expect(await catalog.resolveDevice!({ deviceId: "missing", signal })).toEqual({
      status: "missing",
    });
  });
});

describe("device catalog session", () => {
  it("shares a pending cursor, bounds the page cache and refreshes successful pages", async () => {
    const queryDevices = vi.fn(async ({ cursor }: { cursor?: string }) => ({
      items: [{ deviceId: cursor ?? "first" }],
      nextCursor: cursor ? undefined : "next",
    }));
    const session = createDeviceCatalogSession({ queryDevices });
    await session.search("");
    await Promise.all([session.next(), session.next()]);
    expect(queryDevices).toHaveBeenCalledTimes(2);
    await session.search("");
    expect(queryDevices).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 40; i++) await session.search(`query-${i}`);
    await session.search("");
    expect(queryDevices).toHaveBeenCalledTimes(43);
    await session.refresh();
    expect(queryDevices).toHaveBeenCalledTimes(44);
    session.dispose();
  });

  it("isolates catalogs and does not infer missing identities from empty search pages", async () => {
    const first = createDeviceCatalogSession({
      queryDevices: async () => ({ items: [{ deviceId: "first" }] }),
    });
    const second = createDeviceCatalogSession({ queryDevices: async () => ({ items: [] }) });
    await first.search("");
    await second.search("");
    expect(second.getSnapshot().items).toEqual([]);
    expect(await second.resolve("first", new AbortController().signal)).toEqual({
      status: "unknown",
    });
    first.dispose();
    second.dispose();
  });
  it("ignores a late response even when the host ignores cancellation, merges identities and retries errors", async () => {
    let finish!: (page: { items: { deviceId: string }[] }) => void;
    let fail = true;
    const catalog: BindingCatalog = {
      async queryDevices(query) {
        if (query.search === "old")
          return new Promise((resolve) => {
            finish = resolve;
          });
        if (fail) throw new Error("offline");
        return { items: [{ deviceId: "new" }, { deviceId: "new" }], nextCursor: "next" };
      },
    };
    const session = createDeviceCatalogSession(catalog);
    const old = session.search("old");
    await session.search("new");
    expect(session.getSnapshot().status).toBe("error");
    fail = false;
    await session.retry();
    finish({ items: [{ deviceId: "old" }] });
    await old;
    expect(session.getSnapshot().items).toEqual([{ deviceId: "new" }]);
    expect(await session.resolve("unseen", new AbortController().signal)).toEqual({
      status: "unknown",
    });
    session.dispose();
  });
});

describe("device-scoped measurement catalogs", () => {
  it("shares concurrent retries of the same failed measurement page", async () => {
    let fail = true;
    const queryProperties = vi.fn(async () => {
      if (fail) throw new Error("offline");
      return { items: [{ propertyId: "temperature" }] };
    });
    const session = createPropertyCatalogSession(
      { queryDevices: async () => ({ items: [] }), queryProperties },
      "a",
    );
    await session.search("");
    expect(session.getSnapshot().status).toBe("error");
    fail = false;
    await Promise.all([session.retry(), session.retry()]);
    expect(queryProperties).toHaveBeenCalledTimes(2);
    expect(session.getSnapshot().items).toEqual([{ propertyId: "temperature" }]);
    session.dispose();
  });

  it("isolates same identifiers across devices and resolves independently of searched pages", async () => {
    const catalog = createStaticBindingCatalog({
      devices: [],
      properties: {
        a: [{ propertyId: "temperature", name: "Temperature", unit: "°C" }],
        b: [{ propertyId: "pressure", name: "Pressure" }],
      },
    });
    const a = createPropertyCatalogSession(catalog, "a");
    const b = createPropertyCatalogSession(catalog, "b");
    const signal = new AbortController().signal;
    await a.search("Temperature");
    expect(a.getSnapshot().items).toEqual([
      { propertyId: "temperature", name: "Temperature", unit: "°C" },
    ]);
    await b.search("temperature");
    expect(b.getSnapshot().items).toEqual([]);
    expect(await a.resolve("temperature", signal)).toMatchObject({
      status: "found",
      item: { propertyId: "temperature" },
    });
    expect(await b.resolve("temperature", signal)).toEqual({ status: "missing" });
    const partial = createPropertyCatalogSession(
      { queryDevices: async () => ({ items: [] }), queryProperties: async () => ({ items: [] }) },
      "a",
    );
    await partial.search("temperature");
    expect(await partial.resolve("temperature", signal)).toEqual({ status: "unknown" });
    const failed = createPropertyCatalogSession(
      {
        queryDevices: async () => ({ items: [] }),
        resolveProperty: async () => {
          throw new Error("offline");
        },
      },
      "a",
    );
    expect(await failed.resolve("temperature", signal)).toEqual({ status: "unknown" });
    a.dispose();
    b.dispose();
    partial.dispose();
    failed.dispose();
  });
});
