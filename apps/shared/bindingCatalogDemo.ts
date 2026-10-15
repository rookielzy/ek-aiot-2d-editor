import {
  createStaticBindingCatalog,
  type BindingCatalog,
  type CatalogDevice,
  type CatalogProperty,
} from "@ek-aiot/2d-editor-core";

export type CatalogDemoMode = "static" | "remote" | "failure" | "none" | "validation";

/** Deterministic failure policy for the emulated remote directory. */
export type CatalogDemoFailure = "none" | "first" | "always";

type CatalogKind = "device" | "property";

/**
 * Counts what the emulated remote service actually served. The playground owns this object so it
 * survives catalog re-creation and can show that requests stay bounded by page size and intent.
 */
export interface CatalogDemoStats {
  deviceRequests: number;
  devicePages: number;
  deviceItems: number;
  propertyRequests: number;
  propertyPages: number;
  propertyItems: number;
  errors: number;
  /** Sum of emulated per-request round-trips, so remote waiting is separable from front-end work. */
  emulatedWaitMs: number;
}

export function createCatalogDemoStats(): CatalogDemoStats {
  return {
    deviceRequests: 0,
    devicePages: 0,
    deviceItems: 0,
    propertyRequests: 0,
    propertyPages: 0,
    propertyItems: 0,
    errors: 0,
    emulatedWaitMs: 0,
  };
}

export interface CatalogDemoOptions {
  /** Emulated round-trip for each remote page request. Defaults to 150ms; `0` keeps tests fast. */
  readonly delayMs?: number;
  /** Failure policy. Defaults to one first-page failure in `failure` mode, otherwise no failure. */
  readonly failure?: CatalogDemoFailure;
  readonly stats?: CatalogDemoStats;
}

const REMOTE_DEVICE_COUNT = 100_000;
const REMOTE_PROPERTY_COUNT = 10_000;
const FAILURES_ON_HAND: Readonly<Record<CatalogDemoFailure, number>> = {
  none: 0,
  first: 1,
  always: Number.POSITIVE_INFINITY,
};

function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) {
    signal.throwIfAborted();
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function createDemoBindingCatalog(
  mode: CatalogDemoMode,
  options: CatalogDemoOptions = {},
): BindingCatalog | undefined {
  const stats = options.stats;
  function countRequest(kind: CatalogKind, waitMs: number): void {
    if (!stats) return;
    stats.emulatedWaitMs += waitMs;
    if (kind === "device") stats.deviceRequests++;
    else stats.propertyRequests++;
  }
  function countPage(kind: CatalogKind, items: number): void {
    if (!stats) return;
    if (kind === "device") {
      stats.devicePages++;
      stats.deviceItems += items;
    } else {
      stats.propertyPages++;
      stats.propertyItems += items;
    }
  }

  if (mode === "none") return undefined;
  if (mode === "validation") {
    // Deterministic host for the device-switch validation demo: switching a configured object to
    // SWITCH_1 resolves one existing identifier, confirms one absent and leaves the rest unverified.
    const devices: CatalogDevice[] = [
      { deviceId: "DEMO_1", name: "演示设备" },
      { deviceId: "AHU-1", name: "Supply AHU" },
      { deviceId: "SWITCH_1", name: "验证演示设备" },
    ];
    return {
      async queryDevices({ search, cursor, pageSize, signal }) {
        signal.throwIfAborted();
        countRequest("device", 0);
        const term = search.trim().toLocaleLowerCase();
        const matches = devices.filter((item) =>
          `${item.deviceId}\n${item.name ?? ""}`.toLocaleLowerCase().includes(term),
        );
        const start = Math.max(0, Number(cursor) || 0);
        const end = start + Math.max(1, Math.min(200, pageSize));
        const items = matches.slice(start, end);
        countPage("device", items.length);
        return { items, nextCursor: end < matches.length ? String(end) : undefined };
      },
      async queryProperties({ deviceId, search, signal }) {
        signal.throwIfAborted();
        countRequest("property", 0);
        const items: CatalogProperty[] =
          deviceId === "SWITCH_1"
            ? [
                { propertyId: "temp_in", name: "进水温度", unit: "°C" },
                { propertyId: "temp_out", name: "出水温度", unit: "°C" },
              ]
            : [];
        const term = search.trim().toLocaleLowerCase();
        const matches = items.filter((item) =>
          `${item.propertyId}\n${item.name}`.toLocaleLowerCase().includes(term),
        );
        countPage("property", matches.length);
        return { items: matches };
      },
      async resolveProperty({ deviceId, propertyId, signal }) {
        signal.throwIfAborted();
        if (deviceId !== "SWITCH_1") return { status: "found", item: { propertyId } };
        if (propertyId === "temp_in")
          return { status: "found", item: { propertyId: "temp_in", name: "进水温度", unit: "°C" } };
        if (propertyId === "temp_out") return { status: "missing" };
        throw new Error("演示：验证请求失败，刷新或重试即可恢复");
      },
    };
  }
  if (mode === "static")
    return createStaticBindingCatalog({
      properties: {
        "AHU-1": [
          { propertyId: "temp_in", name: "进水温度", unit: "°C" },
          { propertyId: "temp_out", name: "出水温度", unit: "°C" },
          { propertyId: "status", name: "运行状态" },
        ],
        DEMO_1: [
          { propertyId: "temp_in", name: "进水温度", unit: "°C" },
          { propertyId: "temp_out", name: "出水温度", unit: "°C" },
        ],
        TOWER_01: [
          { propertyId: "temperature", name: "出水温度", unit: "°C" },
          { propertyId: "pressure", name: "水压", unit: "kPa" },
          { propertyId: "running", name: "运行状态" },
        ],
        TOWER_02: [
          { propertyId: "temperature", name: "出水温度", unit: "°C" },
          { propertyId: "running", name: "运行状态" },
        ],
        CHILLER_01: [
          { propertyId: "power", name: "功率", unit: "kW" },
          { propertyId: "running", name: "运行状态" },
        ],
        UNNAMED_01: [{ propertyId: "value" }],
      },
      devices: [
        { deviceId: "AHU-1", name: "Supply AHU" },
        { deviceId: "DEMO_1", name: "演示设备" },
        { deviceId: "TOWER_01", name: "冷却塔" },
        { deviceId: "TOWER_02", name: "冷却塔" },
        { deviceId: "CHILLER_01", name: "主机" },
        { deviceId: "UNNAMED_01" },
      ],
    });

  const delayMs = options.delayMs ?? 150;
  let failuresLeft = FAILURES_ON_HAND[options.failure ?? (mode === "failure" ? "first" : "none")];
  function takeFailure(): boolean {
    if (failuresLeft <= 0) return false;
    failuresLeft--;
    if (stats) stats.errors++;
    return true;
  }
  function device(index: number): CatalogDevice {
    return { deviceId: `DEVICE_${String(index).padStart(6, "0")}`, name: `设备 ${index}` };
  }
  function property(index: number): CatalogProperty {
    return {
      propertyId: `POINT_${String(index).padStart(5, "0")}`,
      name: `测点 ${index}`,
      unit: "°C",
    };
  }
  return {
    async queryProperties({ deviceId, search, cursor, pageSize, signal }) {
      countRequest("property", delayMs);
      await delay(delayMs, signal);
      signal.throwIfAborted();
      if (!/^DEVICE_\d{6}$/.test(deviceId)) return { items: [] };
      if (takeFailure()) throw new Error("演示测点请求失败，重试即可恢复");
      const items: CatalogProperty[] = [];
      const term = search.trim().toLocaleLowerCase();
      let index = Number(cursor) || 0;
      while (index < REMOTE_PROPERTY_COUNT && items.length < pageSize) {
        const item = property(index++);
        if (`${item.propertyId}\n${item.name}`.toLocaleLowerCase().includes(term)) items.push(item);
      }
      countPage("property", items.length);
      return {
        items,
        nextCursor: index < REMOTE_PROPERTY_COUNT ? String(index) : undefined,
      };
    },
    async resolveProperty({ deviceId, propertyId, signal }) {
      signal.throwIfAborted();
      const deviceMatch = /^DEVICE_(\d{6})$/.exec(deviceId);
      const match = /^POINT_(\d{5})$/.exec(propertyId);
      const index = match ? Number(match[1]) : -1;
      return deviceMatch &&
        Number(deviceMatch[1]) < REMOTE_DEVICE_COUNT &&
        index >= 0 &&
        index < REMOTE_PROPERTY_COUNT
        ? { status: "found", item: property(index) }
        : { status: "missing" };
    },
    async queryDevices({ search, cursor, pageSize, signal }) {
      countRequest("device", delayMs);
      await delay(delayMs, signal);
      signal.throwIfAborted();
      if (takeFailure()) throw new Error("演示：首次请求失败，重试即可恢复");
      const items: CatalogDevice[] = [];
      const term = search.trim().toLocaleLowerCase();
      let index = Number(cursor) || 0;
      // Emulate a host service: generate only the requested page, never send the complete directory.
      while (index < REMOTE_DEVICE_COUNT && items.length < pageSize) {
        const item = device(index++);
        if (`${item.deviceId}\n${item.name}`.toLocaleLowerCase().includes(term)) items.push(item);
      }
      countPage("device", items.length);
      return {
        items,
        nextCursor: index < REMOTE_DEVICE_COUNT ? String(index) : undefined,
      };
    },
    async resolveDevice({ deviceId, signal }) {
      signal.throwIfAborted();
      const match = /^DEVICE_(\d{6})$/.exec(deviceId);
      const index = match ? Number(match[1]) : -1;
      return index >= 0 && index < REMOTE_DEVICE_COUNT
        ? { status: "found", item: device(index) }
        : { status: "missing" };
    },
  };
}
