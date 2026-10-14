import {
  createStaticBindingCatalog,
  type BindingCatalog,
  type CatalogDevice,
} from "@ek-aiot/2d-editor-core";

export type CatalogDemoMode = "static" | "remote" | "failure" | "none";
export function createDemoBindingCatalog(mode: CatalogDemoMode): BindingCatalog | undefined {
  if (mode === "none") return undefined;
  if (mode === "static")
    return createStaticBindingCatalog({
      devices: [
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
  return {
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
