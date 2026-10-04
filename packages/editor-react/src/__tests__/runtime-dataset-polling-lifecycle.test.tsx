import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createRuntimeHttpDatasetConnector: vi.fn(),
  };
});

import {
  RuntimeHttpDatasetMethod,
  createRuntimeHttpDatasetConnector,
  type RuntimeHttpDataset,
  type RuntimeHttpDatasetConnector,
} from "@ek-aiot/2d-editor-core";

import { useRuntimeDatasetPolling } from "../hooks/useRuntimeDatasetPolling";

const roots: Root[] = [];
const connectors: Array<RuntimeHttpDatasetConnector> = [];

function dataset(id: string, enabled: boolean, url: string): RuntimeHttpDataset {
  return {
    id,
    name: id,
    enabled,
    request: {
      method: RuntimeHttpDatasetMethod.GET,
      url,
      query: [],
      headers: [],
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "object", objectPath: "values" },
  };
}

function PollingProbe(props: Parameters<typeof useRuntimeDatasetPolling>[0]) {
  const state = useRuntimeDatasetPolling(props);
  return <output data-running={String(state.running)}>{JSON.stringify(state.values)}</output>;
}

async function renderProbe(props: Parameters<typeof useRuntimeDatasetPolling>[0]) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => root.render(<PollingProbe {...props} />));
  return {
    root,
    rerender: async (next: Parameters<typeof useRuntimeDatasetPolling>[0]) => {
      await act(async () => root.render(<PollingProbe {...next} />));
    },
  };
}

beforeEach(() => {
  connectors.length = 0;
  vi.mocked(createRuntimeHttpDatasetConnector).mockImplementation(() => {
    const connector = {
      start: vi.fn(),
      stop: vi.fn(),
    } as unknown as RuntimeHttpDatasetConnector;
    connectors.push(connector);
    return connector;
  });
});

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) await act(async () => root.unmount());
  }
  document.body.innerHTML = "";
});

describe("runtime dataset polling lifecycle", () => {
  it("只在启用数据源的稳定语义输入变化时重建 connector", async () => {
    const active = dataset("active", true, "https://api.test/one");
    const disabled = dataset("disabled", false, "https://api.test/off");
    const fetcher = vi.fn<typeof fetch>();
    const base = {
      enabled: true,
      datasets: [active, disabled],
      requiredKeys: ["b", "a", "a"],
      variables: { z: "2", a: "1" },
      fetch: fetcher,
    };
    const { rerender } = await renderProbe(base);

    expect(connectors).toHaveLength(1);
    expect(connectors[0]?.start).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createRuntimeHttpDatasetConnector)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        datasets: [active],
        keys: ["a", "b"],
        variables: { a: "1", z: "2" },
      }),
    );

    await rerender({
      ...base,
      datasets: [active, { ...disabled, request: { ...disabled.request, url: "changed" } }],
      requiredKeys: ["a", "b"],
      variables: { a: "1", z: "2" },
      onError: vi.fn(),
    });
    expect(connectors).toHaveLength(1);
    expect(connectors[0]?.stop).not.toHaveBeenCalled();

    const changedActive = {
      ...active,
      request: { ...active.request, url: "https://api.test/two" },
    };
    await rerender({ ...base, datasets: [changedActive, disabled] });
    expect(connectors).toHaveLength(2);
    expect(connectors[0]?.stop).toHaveBeenCalledTimes(1);
    expect(connectors[1]?.start).toHaveBeenCalledTimes(1);

    await rerender(base);
    expect(connectors).toHaveLength(3);
    expect(connectors[1]?.stop).toHaveBeenCalledTimes(1);
    expect(connectors[2]?.start).toHaveBeenCalledTimes(1);

    await rerender({ ...base, enabled: false });
    expect(connectors).toHaveLength(3);
    expect(connectors[2]?.stop).toHaveBeenCalledTimes(1);
  });

  it("配置切换始终先清理旧实例，再启动新实例", async () => {
    const order: string[] = [];
    vi.mocked(createRuntimeHttpDatasetConnector).mockImplementationOnce(() => {
      const connector = {
        start: vi.fn(() => order.push("start:first")),
        stop: vi.fn(() => order.push("stop:first")),
      } as unknown as RuntimeHttpDatasetConnector;
      connectors.push(connector);
      return connector;
    });
    vi.mocked(createRuntimeHttpDatasetConnector).mockImplementationOnce(() => {
      const connector = {
        start: vi.fn(() => order.push("start:second")),
        stop: vi.fn(() => order.push("stop:second")),
      } as unknown as RuntimeHttpDatasetConnector;
      connectors.push(connector);
      return connector;
    });

    const first = dataset("active", true, "https://api.test/one");
    const { rerender } = await renderProbe({
      enabled: true,
      datasets: [first],
      requiredKeys: [],
      variables: {},
      fetch: vi.fn<typeof fetch>(),
    });
    await rerender({
      enabled: true,
      datasets: [{ ...first, request: { ...first.request, timeoutMs: 9000 } }],
      requiredKeys: [],
      variables: {},
      fetch: vi.fn<typeof fetch>(),
    });

    expect(order.slice(0, 3)).toEqual(["start:first", "stop:first", "start:second"]);
  });
});

it("停止的 generation 回调不能覆盖当前运行值或发出诊断", async () => {
  const onError = vi.fn();
  const onConflict = vi.fn();
  const base = {
    enabled: true,
    datasets: [dataset("active", true, "https://api.test/one")],
    requiredKeys: [],
    variables: {},
    onError,
    onConflict,
  };
  const { rerender } = await renderProbe(base);
  const old = vi.mocked(createRuntimeHttpDatasetConnector).mock.calls.at(-1)![0];
  await rerender({ ...base, datasets: [dataset("active", true, "https://api.test/two")] });
  const current = vi.mocked(createRuntimeHttpDatasetConnector).mock.calls.at(-1)![0];
  await act(async () => current.onUpdate({ fresh: 2 }));
  await act(async () => {
    old.onUpdate({ stale: 1 });
    old.onConflict?.([{ key: "old", datasetIds: ["a", "b"], datasetNames: ["A", "B"] }]);
    old.onError?.({ kind: "network", datasetId: "active", datasetName: "active", message: "late" });
  });
  expect(document.querySelector("output")?.textContent).toBe('{"fresh":2}');
  expect(onError).not.toHaveBeenCalled();
  expect(onConflict).not.toHaveBeenCalled();
});
