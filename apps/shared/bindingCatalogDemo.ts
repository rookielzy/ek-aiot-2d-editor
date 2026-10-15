import {
  createStaticBindingCatalog,
  type BindingCatalog,
  type CatalogDevice,
  type CatalogProperty,
} from "@ek-aiot/2d-editor-core";

export type CatalogDemoMode = "static" | "remote" | "failure" | "none" | "validation";
export function createDemoBindingCatalog(mode: CatalogDemoMode): BindingCatalog | undefined {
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
        const term = search.trim().toLocaleLowerCase();
        const matches = devices.filter((item) =>
          `${item.deviceId}\n${item.name ?? ""}`.toLocaleLowerCase().includes(term),
        );
        const start = Math.max(0, Number(cursor) || 0);
        const end = start + Math.max(1, Math.min(200, pageSize));
        return {
          items: matches.slice(start, end),
          nextCursor: end < matches.length ? String(end) : undefined,
        };
      },
      async queryProperties({ deviceId, search, signal }) {
        signal.throwIfAborted();
        const items: CatalogProperty[] =
          deviceId === "SWITCH_1"
            ? [
                { propertyId: "temp_in", name: "进水温度", unit: "°C" },
                { propertyId: "temp_out", name: "出水温度", unit: "°C" },
              ]
            : [];
        const term = search.trim().toLocaleLowerCase();
        return {
          items: items.filter((item) =>
            `${item.propertyId}\n${item.name}`.toLocaleLowerCase().includes(term),
          ),
        };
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
  let fail = mode === "failure";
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
      await new Promise((resolve) => setTimeout(resolve, 150));
      signal.throwIfAborted();
      if (!/^DEVICE_\d{6}$/.test(deviceId)) return { items: [] };
      if (fail) {
        fail = false;
        throw new Error("演示测点请求失败，重试即可恢复");
      }
      const items: CatalogProperty[] = [];
      const term = search.trim().toLocaleLowerCase();
      let index = Number(cursor) || 0;
      while (index < 10_000 && items.length < pageSize) {
        const item = property(index++);
        if (`${item.propertyId}\n${item.name}`.toLocaleLowerCase().includes(term)) items.push(item);
      }
      return { items, nextCursor: index < 10_000 ? String(index) : undefined };
    },
    async resolveProperty({ deviceId, propertyId, signal }) {
      signal.throwIfAborted();
      const deviceMatch = /^DEVICE_(\d{6})$/.exec(deviceId);
      const match = /^POINT_(\d{5})$/.exec(propertyId);
      const index = match ? Number(match[1]) : -1;
      return deviceMatch && Number(deviceMatch[1]) < 100_000 && index >= 0 && index < 10_000
        ? { status: "found", item: property(index) }
        : { status: "missing" };
    },
    async queryDevices({ search, cursor, pageSize, signal }) {
      await new Promise<void>((resolve, reject) => {
        const abort = () => {
          clearTimeout(timer);
          reject(signal.reason);
        };
        const timer = setTimeout(() => {
          signal.removeEventListener("abort", abort);
          resolve();
        }, 150);
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      });
      signal.throwIfAborted();
      if (fail) {
        fail = false;
        throw new Error("演示：首次请求失败，重试即可恢复");
      }
      const items: CatalogDevice[] = [];
      const term = search.trim().toLocaleLowerCase();
      let index = Number(cursor) || 0;
      // Emulate a host service: generate only the requested page, never send the complete directory.
      while (index < 100_000 && items.length < pageSize) {
        const item = device(index++);
        if (`${item.deviceId}\n${item.name}`.toLocaleLowerCase().includes(term)) items.push(item);
      }
      return { items, nextCursor: index < 100_000 ? String(index) : undefined };
    },
    async resolveDevice({ deviceId, signal }) {
      signal.throwIfAborted();
      const match = /^DEVICE_(\d{6})$/.exec(deviceId);
      const index = match ? Number(match[1]) : -1;
      return index >= 0 && index < 100_000
        ? { status: "found", item: device(index) }
        : { status: "missing" };
    },
  };
}
