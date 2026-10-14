import { describe, expect, it, vi } from "vitest";
import {
  createStaticBindingCatalog,
  createDeviceCatalogSession,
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
