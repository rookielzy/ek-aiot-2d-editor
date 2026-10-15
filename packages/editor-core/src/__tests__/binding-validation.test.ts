import { describe, expect, it, vi } from "vitest";
import {
  createBindingValidationSession,
  createStaticBindingCatalog,
  type BindingCatalog,
  type CatalogProperty,
  type CatalogResolution,
} from "../index";

function resolver(
  handler: (deviceId: string, propertyId: string) => CatalogResolution<CatalogProperty>,
): BindingCatalog {
  return {
    queryDevices: async () => ({ items: [] }),
    resolveProperty: async ({ deviceId, propertyId }) => handler(deviceId, propertyId),
  };
}

describe("binding validation session", () => {
  it("merges identical concurrent requests and reuses the authoritative result", async () => {
    let finish!: (result: CatalogResolution<CatalogProperty>) => void;
    const resolveProperty = vi.fn(
      () =>
        new Promise<CatalogResolution<CatalogProperty>>((resolve) => {
          finish = resolve;
        }),
    );
    const session = createBindingValidationSession({
      queryDevices: async () => ({ items: [] }),
      resolveProperty,
    });
    const first = session.resolve({ deviceId: "a", propertyId: "temperature" });
    const second = session.resolve({ deviceId: "a", propertyId: "temperature" });
    expect(resolveProperty).toHaveBeenCalledTimes(1);
    finish({ status: "found", item: { propertyId: "temperature", name: "Temperature" } });
    await expect(first).resolves.toEqual({
      status: "found",
      item: { propertyId: "temperature", name: "Temperature" },
    });
    await expect(second).resolves.toEqual({
      status: "found",
      item: { propertyId: "temperature", name: "Temperature" },
    });
    await expect(session.resolve({ deviceId: "a", propertyId: "temperature" })).resolves.toEqual({
      status: "found",
      item: { propertyId: "temperature", name: "Temperature" },
    });
    expect(resolveProperty).toHaveBeenCalledTimes(1);
    session.dispose();
  });

  it("only a resolver can confirm absence and never caches failures or unknowns", async () => {
    const withoutResolver = createBindingValidationSession({
      queryDevices: async () => ({ items: [] }),
    });
    await expect(
      withoutResolver.resolve({ deviceId: "a", propertyId: "temperature" }),
    ).resolves.toEqual({ status: "unknown" });
    withoutResolver.dispose();

    let calls = 0;
    const failing = createBindingValidationSession({
      queryDevices: async () => ({ items: [] }),
      queryProperties: async () => ({ items: [{ propertyId: "temperature" }] }),
      resolveProperty: async () => {
        calls++;
        throw new Error("offline");
      },
    });
    await expect(failing.resolve({ deviceId: "a", propertyId: "temperature" })).resolves.toEqual({
      status: "unknown",
    });
    await expect(failing.resolve({ deviceId: "a", propertyId: "temperature" })).resolves.toEqual({
      status: "unknown",
    });
    expect(calls).toBe(2);
    failing.dispose();

    const partial = createBindingValidationSession(resolver(() => ({ status: "unknown" })));
    await expect(partial.resolve({ deviceId: "a", propertyId: "temperature" })).resolves.toEqual({
      status: "unknown",
    });
    partial.dispose();
  });

  it("resolves outside the searched pages through the exact identity only", async () => {
    const catalog = createStaticBindingCatalog({
      devices: [{ deviceId: "a" }],
      properties: { a: [{ propertyId: "temperature", name: "Temperature" }] },
    });
    const session = createBindingValidationSession(catalog);
    await expect(session.resolve({ deviceId: "a", propertyId: "temperature" })).resolves.toEqual({
      status: "found",
      item: { propertyId: "temperature", name: "Temperature" },
    });
    await expect(session.resolve({ deviceId: "a", propertyId: "absent" })).resolves.toEqual({
      status: "missing",
    });
    session.dispose();
  });

  it("isolates the same identifier across devices and bounds concurrency", async () => {
    let active = 0;
    let maxActive = 0;
    const resolveProperty = vi.fn(
      async ({ propertyId }: { deviceId: string; propertyId: string }) => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active--;
        return { status: "found", item: { propertyId } } as CatalogResolution<CatalogProperty>;
      },
    );
    const session = createBindingValidationSession(
      { queryDevices: async () => ({ items: [] }), resolveProperty },
      { concurrency: 2 },
    );
    await Promise.all([
      session.resolve({ deviceId: "a", propertyId: "one" }),
      session.resolve({ deviceId: "a", propertyId: "two" }),
      session.resolve({ deviceId: "a", propertyId: "three" }),
      session.resolve({ deviceId: "b", propertyId: "one" }),
      session.resolve({ deviceId: "b", propertyId: "two" }),
    ]);
    expect(maxActive).toBe(2);
    const devices = new Set(resolveProperty.mock.calls.map((call) => call[0].deviceId));
    expect(devices).toEqual(new Set(["a", "b"]));
    expect(resolveProperty).toHaveBeenCalledTimes(5);
    session.dispose();
  });

  it("bounds the authoritative cache and invalidates by device or wholesale", async () => {
    const resolveProperty = vi.fn(async ({ propertyId }: { propertyId: string }) => ({
      status: "found" as const,
      item: { propertyId },
    }));
    const session = createBindingValidationSession(
      { queryDevices: async () => ({ items: [] }), resolveProperty },
      { cacheLimit: 2 },
    );
    await session.resolve({ deviceId: "a", propertyId: "one" });
    await session.resolve({ deviceId: "a", propertyId: "two" });
    await session.resolve({ deviceId: "a", propertyId: "three" });
    // "one" was evicted by the bounded cache and must be re-queried.
    await session.resolve({ deviceId: "a", propertyId: "one" });
    expect(resolveProperty).toHaveBeenCalledTimes(4);
    await session.resolve({ deviceId: "a", propertyId: "three" });
    expect(resolveProperty).toHaveBeenCalledTimes(4);
    session.invalidate("a");
    await session.resolve({ deviceId: "a", propertyId: "three" });
    expect(resolveProperty).toHaveBeenCalledTimes(5);
    session.invalidate("other");
    await session.resolve({ deviceId: "a", propertyId: "three" });
    expect(resolveProperty).toHaveBeenCalledTimes(5);
    session.invalidate();
    await session.resolve({ deviceId: "a", propertyId: "three" });
    expect(resolveProperty).toHaveBeenCalledTimes(6);
    session.dispose();
  });

  it("stops resolving after dispose", async () => {
    const resolveProperty = vi.fn(async ({ propertyId }: { propertyId: string }) => ({
      status: "found" as const,
      item: { propertyId },
    }));
    const session = createBindingValidationSession({
      queryDevices: async () => ({ items: [] }),
      resolveProperty,
    });
    await session.resolve({ deviceId: "a", propertyId: "one" });
    expect(resolveProperty).toHaveBeenCalledTimes(1);
    session.dispose();
    await expect(session.resolve({ deviceId: "a", propertyId: "one" })).resolves.toEqual({
      status: "unknown",
    });
    expect(resolveProperty).toHaveBeenCalledTimes(1);
  });

  it("survives a host that throws synchronously and keeps validating other identities", async () => {
    const session = createBindingValidationSession({
      queryDevices: async () => ({ items: [] }),
      resolveProperty({ propertyId }) {
        if (propertyId === "boom") throw new Error("sync");
        return Promise.resolve({ status: "found", item: { propertyId } });
      },
    });
    await expect(session.resolve({ deviceId: "a", propertyId: "boom" })).resolves.toEqual({
      status: "unknown",
    });
    await expect(session.resolve({ deviceId: "a", propertyId: "ok" })).resolves.toEqual({
      status: "found",
      item: { propertyId: "ok" },
    });
    session.dispose();
  });
});
