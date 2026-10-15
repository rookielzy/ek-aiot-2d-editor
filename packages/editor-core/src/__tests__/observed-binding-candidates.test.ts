import { describe, expect, it, vi } from "vitest";
import {
  createBindingCatalogPickerSession,
  createObservedBindingIndex,
  createStaticBindingCatalog,
  observedBindingKeySignature,
  type BindingCatalog,
} from "../index";

describe("observed binding index", () => {
  it("keeps only legal device/property identities and preserves device scope", () => {
    const index = createObservedBindingIndex();
    expect(
      index.replaceKeys([
        "DEMO_1:temp_out",
        "DEMO_1:temp_in",
        "DEMO_1:temp_out",
        "TOWER_01:pressure",
        "no-colon",
        "two:colons:here",
        ":empty-device",
        "empty-property:",
        " spaced:key",
        "",
      ]),
    ).toBe(true);
    expect(index.size).toBe(3);
    expect(index.deviceIds()).toEqual(["DEMO_1", "TOWER_01"]);
    expect(index.propertyIds("DEMO_1")).toEqual(["temp_out", "temp_in"]);
    expect(index.propertyIds("TOWER_01")).toEqual(["pressure"]);
    expect(index.propertyIds("missing")).toEqual([]);
  });

  it("does not rebuild on value churn but rebuilds on key-set changes, bounded by the limit", () => {
    const index = createObservedBindingIndex({ limit: 2 });
    const values = { "A:x": 1, "A:y": 2 } as Record<string, number>;
    const signature = observedBindingKeySignature(values);
    expect(index.replaceKeys(Object.keys(values))).toBe(true);
    expect(index.revision).toBe(1);
    expect(signature).toBe(observedBindingKeySignature({ "A:x": 3, "A:y": 4 }));
    values["A:x"] = 99;
    expect(index.replaceKeys(Object.keys(values))).toBe(false);
    expect(index.revision).toBe(1);
    expect(index.replaceKeys(["A:y", "A:x"])).toBe(false);
    expect(index.revision).toBe(1);
    expect(index.replaceKeys(["A:x", "A:y", "A:z"])).toBe(true);
    expect(index.revision).toBe(2);
    expect(index.size).toBe(2);
    expect(index.truncated).toBe(true);
  });
});

describe("observed index at acceptance scale", () => {
  it("keeps a large key set stable across high-frequency value churn without rebuilding", () => {
    const values: Record<string, number> = {};
    for (let device = 0; device < 1_000; device++)
      for (let point = 0; point < 100; point++) values[`DEVICE_${device}:POINT_${point}`] = 0;
    expect(Object.keys(values)).toHaveLength(100_000);
    const index = createObservedBindingIndex({ limit: 500 });
    expect(index.replaceKeys(Object.keys(values))).toBe(true);
    expect(index.revision).toBe(1);
    expect(index.size).toBe(500);
    expect(index.truncated).toBe(true);

    const signature = observedBindingKeySignature(values);
    let rebuilds = 0;
    for (let tick = 0; tick < 5; tick++) {
      // Values churn constantly; the key set never changes, so the index must not rebuild.
      values[`DEVICE_${tick}:POINT_0`] = tick;
      if (index.replaceKeys(Object.keys(values))) rebuilds++;
    }
    expect(rebuilds).toBe(0);
    expect(index.revision).toBe(1);
    expect(observedBindingKeySignature(values)).toBe(signature);
  });

  it("keeps the merged catalog and observed list bounded on the first page", async () => {
    const observed = createObservedBindingIndex({ limit: 500 });
    const keys: string[] = [];
    for (let device = 0; device < 2_000; device++) keys.push(`SEEN_${device}:POINT`);
    observed.replaceKeys(keys);
    const catalog = createStaticBindingCatalog({
      devices: [{ deviceId: "CAT", name: "Catalog" }],
    });
    const session = createBindingCatalogPickerSession(catalog, undefined, observed);
    await session.search("");
    // One catalog page plus the bounded observed set, never the full 2,000 identities.
    expect(session.getSnapshot().items.length).toBeLessThanOrEqual(50 + 500);
    expect(observed.size).toBe(500);
    expect(session.observedCount()).toBe(500);
    session.dispose();
  });
});

describe("picker session observed candidates", () => {
  function observedIndex(keys: readonly string[]) {
    const index = createObservedBindingIndex();
    index.replaceKeys(keys);
    return index;
  }

  it("serves observed device candidates without a catalog and leaves resolution unverified", async () => {
    const index = observedIndex(["DEMO_1:temp_out", "DEMO_1:temp_in", "TOWER_01:pressure"]);
    const session = createBindingCatalogPickerSession(null, undefined, index);
    expect(session.hasQuery).toBe(true);
    expect(session.observedCount()).toBe(2);
    await session.search("");
    expect(session.getSnapshot().items).toEqual([
      { id: "DEMO_1", source: "observed" },
      { id: "TOWER_01", source: "observed" },
    ]);
    expect(await session.resolve("DEMO_1", new AbortController().signal)).toEqual({
      status: "unknown",
    });
    session.dispose();
  });

  it("stays source-less when neither a catalog nor observed identities exist", async () => {
    const session = createBindingCatalogPickerSession(
      null,
      undefined,
      createObservedBindingIndex(),
    );
    expect(session.hasQuery).toBe(false);
    expect(session.observedCount()).toBe(0);
    await session.search("");
    expect(session.getSnapshot().items).toEqual([]);
    session.dispose();
  });

  it("scopes observed measurements to the current device", async () => {
    const index = observedIndex(["DEMO_1:temp_out", "TOWER_01:pressure"]);
    const session = createBindingCatalogPickerSession(null, "DEMO_1", index);
    await session.search("");
    expect(session.getSnapshot().items).toEqual([{ id: "temp_out", source: "observed" }]);
    expect(session.observedCount()).toBe(1);
    session.dispose();
  });

  it("merges observed identities with catalog metadata priority and keeps them on a page miss", async () => {
    const catalog = createStaticBindingCatalog({
      devices: [
        { deviceId: "A", name: "Catalog A" },
        { deviceId: "b", name: "Pump" },
        { deviceId: "c", name: "Pump" },
      ],
    });
    const index = observedIndex(["A:x", "Pump:y", "D:z"]);
    const session = createBindingCatalogPickerSession(catalog, undefined, index);
    await session.search("");
    // A is present in both sources: one catalog entry with catalog metadata, no duplicate.
    expect(session.getSnapshot().items).toEqual([
      { id: "A", name: "Catalog A", unit: undefined, source: "catalog" },
      { id: "b", name: "Pump", unit: undefined, source: "catalog" },
      { id: "c", name: "Pump", unit: undefined, source: "catalog" },
      { id: "Pump", source: "observed" },
      { id: "D", source: "observed" },
    ]);
    // Same-name devices are not merged; an observed miss on the current page is not dropped.
    await session.search("D");
    expect(session.getSnapshot().items).toEqual([{ id: "D", source: "observed" }]);
    session.dispose();
  });

  it("lets a later catalog page overwrite an observed identity with catalog metadata", async () => {
    const queryDevices = vi.fn(async ({ cursor }: { cursor?: string }) => {
      if (!cursor) return { items: [{ deviceId: "A", name: "Catalog A" }], nextCursor: "next" };
      return { items: [{ deviceId: "B", name: "Catalog B" }] };
    });
    const session = createBindingCatalogPickerSession(
      { queryDevices },
      undefined,
      observedIndex(["B:x"]),
    );
    await session.search("");
    expect(session.getSnapshot().items).toEqual([
      { id: "A", name: "Catalog A", unit: undefined, source: "catalog" },
      { id: "B", source: "observed" },
    ]);
    await session.next();
    expect(session.getSnapshot().items).toEqual([
      { id: "A", name: "Catalog A", unit: undefined, source: "catalog" },
      { id: "B", name: "Catalog B", unit: undefined, source: "catalog" },
    ]);
    session.dispose();
  });

  it("does not let observation confirm or deny a catalog identity", async () => {
    const catalog: BindingCatalog = {
      queryDevices: async () => ({ items: [] }),
      resolveDevice: async ({ deviceId }) =>
        deviceId === "seen" ? { status: "missing" } : { status: "unknown" },
    };
    const session = createBindingCatalogPickerSession(
      catalog,
      undefined,
      observedIndex(["seen:x"]),
    );
    const signal = new AbortController().signal;
    expect(await session.resolve("seen", signal)).toEqual({ status: "missing" });
    expect(await session.resolve("unseen", signal)).toEqual({ status: "unknown" });
    session.dispose();
  });
});
