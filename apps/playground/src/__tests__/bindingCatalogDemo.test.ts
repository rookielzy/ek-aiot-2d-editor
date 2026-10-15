import { describe, expect, it } from "vitest";
import { createBindingValidationSession } from "@ek-aiot/2d-editor-core";

import {
  createCatalogDemoStats,
  createDemoBindingCatalog,
} from "../../../shared/bindingCatalogDemo";
import { createTopologyFixtureDocument } from "../topologyFixtures";

function signal(): AbortSignal {
  return new AbortController().signal;
}

describe("binding validation playground demo", () => {
  it("resolves found, confirmed-missing and unverified for the switchable demo device", async () => {
    const catalog = createDemoBindingCatalog("validation")!;
    const session = createBindingValidationSession(catalog);
    await expect(
      session.resolve({ deviceId: "SWITCH_1", propertyId: "temp_in" }),
    ).resolves.toMatchObject({ status: "found" });
    await expect(
      session.resolve({ deviceId: "SWITCH_1", propertyId: "temp_out" }),
    ).resolves.toEqual({ status: "missing" });
    await expect(session.resolve({ deviceId: "SWITCH_1", propertyId: "alarm" })).resolves.toEqual({
      status: "unknown",
    });
    session.dispose();
  });

  it("keeps the custom metadata and rule identifiers the demo relies on", () => {
    const document = createTopologyFixtureDocument("binding-validation");
    const node = document.nodes[0]!;
    expect(node.businessData.deviceInfo).toMatchObject({ isBound: true, deviceId: "DEMO_1" });
    expect(node.businessData.dataBindings[0]).toMatchObject({
      propertyId: "temp_in",
      propertyName: "进水温度（自定义）",
      format: { unit: "°C", precision: 2, prefix: "T1=" },
    });
    expect(node.businessData.dataBindings[1]).toMatchObject({ propertyId: "temp_out" });
    expect(
      node.runtimeStyle!.visualRules!.map((rule) => `${rule.target}:${rule.propertyId}`),
    ).toEqual(["fill:temp_in", "opacity:temp_out", "blink:alarm"]);
  });
});

describe("remote catalog demo at acceptance scale", () => {
  it("serves only the requested page across 100,000 devices and 10,000 points per device", async () => {
    const stats = createCatalogDemoStats();
    const catalog = createDemoBindingCatalog("remote", { delayMs: 0, stats })!;

    const first = await catalog.queryDevices({
      search: "",
      cursor: undefined,
      pageSize: 50,
      signal: signal(),
    });
    expect(first.items).toHaveLength(50);
    expect(first.items[0]).toEqual({ deviceId: "DEVICE_000000", name: "设备 0" });
    expect(first.nextCursor).toBe("50");

    const deep = await catalog.queryDevices({
      search: "",
      cursor: "50000",
      pageSize: 50,
      signal: signal(),
    });
    expect(deep.items[0]?.deviceId).toBe("DEVICE_050000");
    expect(deep.items).toHaveLength(50);
    expect(deep.nextCursor).toBe("50050");

    const last = await catalog.queryDevices({
      search: "",
      cursor: "99999",
      pageSize: 50,
      signal: signal(),
    });
    expect(last.items).toHaveLength(1);
    expect(last.nextCursor).toBeUndefined();

    // Each page is bounded by pageSize; the complete directory is never generated.
    expect(stats.deviceRequests).toBe(3);
    expect(stats.devicePages).toBe(3);
    expect(stats.deviceItems).toBe(101);

    await expect(
      catalog.resolveDevice!({ deviceId: "DEVICE_099999", signal: signal() }),
    ).resolves.toMatchObject({ status: "found" });
    await expect(
      catalog.resolveDevice!({ deviceId: "DEVICE_100000", signal: signal() }),
    ).resolves.toEqual({ status: "missing" });

    const properties = await catalog.queryProperties!({
      deviceId: "DEVICE_000042",
      search: "",
      cursor: undefined,
      pageSize: 50,
      signal: signal(),
    });
    expect(properties.items).toHaveLength(50);
    expect(properties.nextCursor).toBe("50");
    const searched = await catalog.queryProperties!({
      deviceId: "DEVICE_000042",
      search: "POINT_09999",
      cursor: undefined,
      pageSize: 50,
      signal: signal(),
    });
    expect(searched.items).toEqual([{ propertyId: "POINT_09999", name: "测点 9999", unit: "°C" }]);
    await expect(
      catalog.resolveProperty!({
        deviceId: "DEVICE_000042",
        propertyId: "POINT_09999",
        signal: signal(),
      }),
    ).resolves.toMatchObject({ status: "found" });
    await expect(
      catalog.resolveProperty!({
        deviceId: "DEVICE_000042",
        propertyId: "POINT_10000",
        signal: signal(),
      }),
    ).resolves.toEqual({ status: "missing" });
  });

  it("returns identical pages for identical queries", async () => {
    const catalog = createDemoBindingCatalog("remote", { delayMs: 0 })!;
    const query = () =>
      catalog.queryDevices({
        search: "设备 7777",
        cursor: undefined,
        pageSize: 50,
        signal: signal(),
      });
    expect(await query()).toEqual(await query());
  });

  it("applies the switchable delay and failure policy deterministically", async () => {
    const stats = createCatalogDemoStats();
    const failing = createDemoBindingCatalog("remote", { delayMs: 0, failure: "first", stats })!;
    await expect(
      failing.queryDevices({ search: "", pageSize: 50, signal: signal() }),
    ).rejects.toThrow();
    await expect(
      failing.queryDevices({ search: "", pageSize: 50, signal: signal() }),
    ).resolves.toMatchObject({ items: expect.any(Array) });
    expect(stats.errors).toBe(1);

    const always = createDemoBindingCatalog("remote", { delayMs: 0, failure: "always" })!;
    await expect(
      always.queryDevices({ search: "", pageSize: 50, signal: signal() }),
    ).rejects.toThrow();
    await expect(
      always.queryDevices({ search: "", pageSize: 50, signal: signal() }),
    ).rejects.toThrow();

    // "failure" mode fails once by default, but an explicit "none" override suppresses it.
    const autoFailure = createDemoBindingCatalog("failure", { delayMs: 0 })!;
    await expect(
      autoFailure.queryDevices({ search: "", pageSize: 50, signal: signal() }),
    ).rejects.toThrow();
    await expect(
      autoFailure.queryDevices({ search: "", pageSize: 50, signal: signal() }),
    ).resolves.toBeDefined();

    const suppressed = createDemoBindingCatalog("failure", { delayMs: 0, failure: "none" })!;
    await expect(
      suppressed.queryDevices({ search: "", pageSize: 50, signal: signal() }),
    ).resolves.toBeDefined();
  });

  it("honours the abort signal while emulating the remote delay", async () => {
    const catalog = createDemoBindingCatalog("remote", { delayMs: 50 })!;
    const controller = new AbortController();
    const pending = catalog.queryDevices({
      search: "",
      pageSize: 50,
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toBeDefined();
  });
});
