import { describe, expect, it } from "vitest";
import {
  collectBoundDataConnectionIds,
  deviceRealtimeToCatalogProperties,
  discoverDeviceRealtimeProperties,
  projectDataSourceRuntimeValues,
  type DataConnection,
  type DataDeviceRealtimeItem,
  type DataDeviceRealtimeState,
  type EditorDataSources,
} from "../index";
import { collectRequiredBindingKeys } from "../../runtime/requiredBindingKeys";
import { formatBindingRuntimeText } from "../../stage/bindingText";
import { resolveRuntimeVisualRuleColor } from "../../stage/createStage/runtimeVisualRules";
import { EditorMode } from "../../types/interaction";
import {
  CanvasSizeMode,
  EditorSchemaVersion,
  type DataBindingItem,
  type EditorDocument,
  type NodeInstance,
} from "../../types/schema";

function createConnection(id: string, hasRealtime = true): DataConnection {
  return {
    id,
    name: `Connection ${id}`,
    baseUrl: `https://${id}.example.com/api`,
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 10_000,
    ...(hasRealtime
      ? {
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: {
              method: "GET",
              readOnly: true,
              path: "/devices/realtime",
              parameters: [],
            },
          },
        }
      : {}),
  };
}

function createReadyState(
  connectionId: string,
  records: readonly DataDeviceRealtimeItem[],
): DataDeviceRealtimeState {
  const recordsByDeviceId: Record<string, DataDeviceRealtimeItem> = {};
  for (const record of records) {
    recordsByDeviceId[record.deviceId] = record;
  }
  return {
    connectionId,
    status: "ready",
    phase: "idle",
    refreshing: false,
    method: "GET",
    records,
    recordsByDeviceId,
    receivedAt: 1000,
    lastAttemptAt: 1000,
    lastCompletedAt: 1000,
    nextRefreshAt: 6000,
    retryBackoffMs: null,
    paused: null,
    problems: [],
    subscriberCount: 1,
    authRevision: 1,
  };
}

function createBindingItem(
  id: string,
  propertyId: string,
  propertyName: string,
  unit = "",
  precision = 1,
): DataBindingItem {
  return {
    id,
    propertyId,
    propertyName,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: 12,
      fill: "#0f172a",
      fontFamily: "sans-serif",
      align: "left",
      visible: true,
    },
    format: {
      unit,
      precision,
    },
  };
}

function createDeviceNode(id: string, deviceId?: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#334155",
      strokeWidth: 2,
    },
    runtimeStyle: {
      visualRules: [
        {
          id: "r-status",
          propertyId: "runningStatus",
          target: "stroke",
          mode: "enum",
          cases: [
            { when: 1, value: "#22c55e" },
            { when: 2, value: "#ef4444" },
          ],
        },
        {
          id: "r-temp",
          propertyId: "temp",
          target: "fill",
          mode: "threshold",
          cases: [
            { when: { min: 50 }, value: "#dc2626" },
            { when: { max: 49.9 }, value: "#3b82f6" },
          ],
        },
      ],
    },
    businessData: {
      deviceInfo: deviceId ? { isBound: true, deviceId } : { isBound: false },
      dataBindings: [
        createBindingItem("b-status", "runningStatus", "Status", "", 0),
        createBindingItem("b-temp", "temp", "Temp", "°C", 1),
        createBindingItem("b-mode", "mode", "Mode", "", 0),
      ],
    },
  };
}

describe("runtime-bridge multi-connection isolation & property discovery", () => {
  it("isolates nodes bound to the same deviceId across two different connections", () => {
    const dataSources: EditorDataSources = {
      connections: {
        "conn-a": createConnection("conn-a"),
        "conn-b": createConnection("conn-b"),
      },
      bindings: {
        "node-a": { nodeId: "node-a", connectionId: "conn-a", deviceId: "pump-01" },
        "node-b": { nodeId: "node-b", connectionId: "conn-b", deviceId: "pump-01" },
      },
    };

    const recordA: DataDeviceRealtimeItem = {
      deviceId: "pump-01",
      runningStatus: 1,
      runningStatusEnum: [
        { value: 1, desc: "Running" },
        { value: 2, desc: "Fault" },
      ],
      data: [
        { key: "temp", desc: "Temperature", value: 28.5, valueType: "number", unit: "°C" },
        {
          key: "mode",
          desc: "Mode",
          value: "auto",
          valueType: "string",
          valueEnum: [
            { value: "auto", desc: "Automatic" },
            { value: "manual", desc: "Manual" },
          ],
        },
      ],
    };

    const recordB: DataDeviceRealtimeItem = {
      deviceId: "pump-01",
      runningStatus: 2,
      runningStatusEnum: [
        { value: 1, desc: "Running" },
        { value: 2, desc: "Fault" },
      ],
      data: [
        { key: "temp", desc: "Temperature", value: 78.2, valueType: "number", unit: "°C" },
        {
          key: "mode",
          desc: "Mode",
          value: "manual",
          valueType: "string",
          valueEnum: [
            { value: "auto", desc: "Automatic" },
            { value: "manual", desc: "Manual" },
          ],
        },
      ],
    };

    const projected = projectDataSourceRuntimeValues({
      snapshot: { dataSources },
      realtimeByConnectionId: {
        "conn-a": createReadyState("conn-a", [recordA]),
        "conn-b": createReadyState("conn-b", [recordB]),
      },
      hostBindingValues: {
        "host-dev:flow": 1,
      },
    });

    // Host values preserved in flat bindingValues
    expect(projected.bindingValues["host-dev:flow"]).toBe(1);

    // Node-scoped values are strictly isolated by connectionId
    expect(projected.nodeBindingValues["node-a"]).toEqual({
      runningStatus: 1,
      temp: 28.5,
      mode: "auto",
    });
    expect(projected.nodeBindingValues["node-b"]).toEqual({
      runningStatus: 2,
      temp: 78.2,
      mode: "manual",
    });

    // Enum labels projected for display overlays
    expect(projected.nodeEnumLabels["node-a"]).toEqual({
      runningStatus: "Running",
      mode: "Automatic",
    });
    expect(projected.nodeEnumLabels["node-b"]).toEqual({
      runningStatus: "Fault",
      mode: "Manual",
    });

    // Text overlay uses enum labels while visual rules use raw typed values!
    const nodeA = createDeviceNode("node-a", "pump-01");
    const nodeB = createDeviceNode("node-b", "pump-01");

    const formatNode = (node: NodeInstance) =>
      node.businessData.dataBindings.map((binding) =>
        formatBindingRuntimeText({
          mode: EditorMode.DISPLAY,
          deviceId: node.businessData.deviceInfo.deviceId,
          binding,
          bindingValues: projected.bindingValues,
          nodeValues: projected.nodeBindingValues[node.id],
          nodeEnumLabels: projected.nodeEnumLabels[node.id],
        }),
      );

    expect(formatNode(nodeA)).toEqual(["Status: Running", "Temp: 28.5 °C", "Mode: Automatic"]);
    expect(formatNode(nodeB)).toEqual(["Status: Fault", "Temp: 78.2 °C", "Mode: Manual"]);

    expect(
      resolveRuntimeVisualRuleColor(
        projected.bindingValues,
        nodeA,
        "stroke",
        projected.nodeBindingValues[nodeA.id],
      ),
    ).toBe("#22c55e");
    expect(
      resolveRuntimeVisualRuleColor(
        projected.bindingValues,
        nodeA,
        "fill",
        projected.nodeBindingValues[nodeA.id],
      ),
    ).toBe("#3b82f6");

    expect(
      resolveRuntimeVisualRuleColor(
        projected.bindingValues,
        nodeB,
        "stroke",
        projected.nodeBindingValues[nodeB.id],
      ),
    ).toBe("#ef4444");
    expect(
      resolveRuntimeVisualRuleColor(
        projected.bindingValues,
        nodeB,
        "fill",
        projected.nodeBindingValues[nodeB.id],
      ),
    ).toBe("#dc2626");
  });

  it("falls back to flat bindingValues when nodeBindingValues is omitted (1-arg backwards compatibility)", () => {
    const node = createDeviceNode("node-manual", "manual-dev");
    const flatValues = {
      "manual-dev:runningStatus": 1,
      "manual-dev:temp": 60,
      "manual-dev:mode": "eco",
    };

    const rendered = node.businessData.dataBindings.map((binding) =>
      formatBindingRuntimeText({
        mode: EditorMode.DISPLAY,
        deviceId: node.businessData.deviceInfo.deviceId,
        binding,
        bindingValues: flatValues,
      }),
    );
    expect(rendered).toEqual(["Status: 1", "Temp: 60.0 °C", "Mode: eco"]);
    expect(resolveRuntimeVisualRuleColor(flatValues, node, "stroke")).toBe("#22c55e");
    expect(resolveRuntimeVisualRuleColor(flatValues, node, "fill")).toBe("#dc2626");
  });

  it("discovers properties and projects them to 2D CatalogProperty entries with runningStatus first", () => {
    const device: DataDeviceRealtimeItem = {
      deviceId: "chiller-01",
      runningStatus: 1,
      runningStatusEnum: [
        { value: 0, desc: "Off" },
        { value: 1, desc: "On" },
      ],
      data: [
        { key: "runningStatus", desc: "Duplicate ignored", value: 99, valueType: "number" },
        { key: "powerKw", desc: "Active Power", value: 145.6, valueType: "number", unit: "kW" },
        { key: "alarm", desc: "Alarm Active", value: false, valueType: "boolean" },
      ],
    };

    const discovered = discoverDeviceRealtimeProperties(device);
    expect(discovered.map((item) => item.key)).toEqual(["runningStatus", "powerKw", "alarm"]);
    expect(discovered[0]).toEqual({
      key: "runningStatus",
      label: "Running status",
      source: "runningStatus",
      valueType: "number",
      unit: null,
      enumEntries: [
        { value: 0, desc: "Off" },
        { value: 1, desc: "On" },
      ],
    });

    const catalogProps = deviceRealtimeToCatalogProperties(device, {
      runningStatusLabel: "运行状态",
    });
    expect(catalogProps).toEqual([
      {
        propertyId: "runningStatus",
        name: "运行状态",
        source: "runningStatus",
        valueType: "number",
        enumEntries: [
          { value: 0, desc: "Off" },
          { value: 1, desc: "On" },
        ],
      },
      {
        propertyId: "powerKw",
        name: "Active Power",
        unit: "kW",
        source: "data",
        valueType: "number",
        enumEntries: [],
      },
      {
        propertyId: "alarm",
        name: "Alarm Active",
        source: "data",
        valueType: "boolean",
        enumEntries: [],
      },
    ]);
  });

  it("collects bound connection IDs with deviceRealtime endpoints and resolves requiredBindingKeys via dataSources.bindings", () => {
    const dataSources: EditorDataSources = {
      connections: {
        "conn-b": createConnection("conn-b", true),
        "conn-a": createConnection("conn-a", true),
        "conn-no-rt": createConnection("conn-no-rt", false),
      },
      bindings: {
        "node-1": { nodeId: "node-1", connectionId: "conn-b", deviceId: "dev-from-binding" },
        "node-2": { nodeId: "node-2", connectionId: "conn-a", deviceId: "dev-2" },
        "node-3": { nodeId: "node-3", connectionId: "conn-no-rt", deviceId: "dev-3" },
      },
    };

    expect(collectBoundDataConnectionIds({ dataSources })).toEqual(["conn-a", "conn-b"]);

    const doc: EditorDocument = {
      schemaVersion: EditorSchemaVersion,
      canvas: {
        sizeMode: CanvasSizeMode.FIXED,
        fixedSize: { width: 800, height: 600 },
        backgroundColor: "#ffffff",
        grid: {
          enabled: true,
          size: 20,
          color: "#e2e8f0",
          opacity: 1,
          strokeWidth: 1,
        },
      },
      nodes: [createDeviceNode("node-1")], // deviceInfo.isBound is false, binding supplies deviceId
      topologicalConnections: [],
      dataSources,
    };

    expect(collectRequiredBindingKeys(doc)).toEqual([
      "dev-from-binding:runningStatus",
      "dev-from-binding:temp",
      "dev-from-binding:mode",
    ]);
  });

  it("prevents cross-connection leakage when a peer connection is non-ready or omits a field", () => {
    const dataSources: EditorDataSources = {
      connections: {
        "conn-a": createConnection("conn-a"),
        "conn-b": createConnection("conn-b"),
      },
      bindings: {
        "node-a": { nodeId: "node-a", connectionId: "conn-a", deviceId: "pump-1" },
        "node-b": { nodeId: "node-b", connectionId: "conn-b", deviceId: "pump-1" },
      },
    };

    const recordA: DataDeviceRealtimeItem = {
      deviceId: "pump-1",
      runningStatus: 1,
      runningStatusEnum: [{ value: 1, desc: "Running" }],
      data: [
        { key: "temp", desc: "Temperature", value: 99, valueType: "number", unit: "°C" },
        { key: "pressure", desc: "Pressure", value: 5, valueType: "number", unit: "bar" },
      ],
    };

    // Case 1: conn-b is in error state -> node-b must NEVER leak conn-a's temp=99 or pressure=5
    const errorStateB: DataDeviceRealtimeState = {
      ...createReadyState("conn-b", []),
      status: "error",
      records: [],
      recordsByDeviceId: {},
      problems: [{ code: "http-error", message: "503" }],
    };
    const projectedErr = projectDataSourceRuntimeValues({
      snapshot: { dataSources },
      realtimeByConnectionId: {
        "conn-a": createReadyState("conn-a", [recordA]),
        "conn-b": errorStateB,
      },
      hostBindingValues: {
        "pump-1:customHost": 7,
      },
    });

    expect(projectedErr.nodeBindingValues["node-b"]).toEqual({ customHost: 7 });

    const nodeB = createDeviceNode("node-b", "pump-1");
    nodeB.businessData.dataBindings.push(
      createBindingItem("b-pressure", "pressure", "Pressure", "bar", 1),
    );
    expect(
      formatBindingRuntimeText({
        mode: EditorMode.DISPLAY,
        deviceId: "pump-1",
        binding: nodeB.businessData.dataBindings[1]!, // temp
        bindingValues: projectedErr.bindingValues,
        nodeValues: projectedErr.nodeBindingValues["node-b"],
        nodeEnumLabels: projectedErr.nodeEnumLabels["node-b"],
      }),
    ).toBe("Temp: -- °C");
    expect(
      resolveRuntimeVisualRuleColor(
        projectedErr.bindingValues,
        nodeB,
        "fill",
        projectedErr.nodeBindingValues["node-b"],
      ),
    ).toBeNull();
    expect(
      resolveRuntimeVisualRuleColor(
        projectedErr.bindingValues,
        nodeB,
        "stroke",
        projectedErr.nodeBindingValues["node-b"],
      ),
    ).toBeNull();

    // Case 2: conn-b is ready with only temp=12 (no pressure) -> pressure must NOT leak from conn-a
    const recordBPartial: DataDeviceRealtimeItem = {
      deviceId: "pump-1",
      runningStatus: 2,
      runningStatusEnum: [{ value: 2, desc: "Fault" }],
      data: [{ key: "temp", desc: "Temperature", value: 12, valueType: "number", unit: "°C" }],
    };
    const projectedPartial = projectDataSourceRuntimeValues({
      snapshot: { dataSources },
      realtimeByConnectionId: {
        "conn-a": createReadyState("conn-a", [recordA]),
        "conn-b": createReadyState("conn-b", [recordBPartial]),
      },
    });

    expect(projectedPartial.nodeBindingValues["node-b"]).toEqual({
      runningStatus: 2,
      temp: 12,
    });
    expect(
      formatBindingRuntimeText({
        mode: EditorMode.DISPLAY,
        deviceId: "pump-1",
        binding: nodeB.businessData.dataBindings[3]!, // pressure
        bindingValues: projectedPartial.bindingValues,
        nodeValues: projectedPartial.nodeBindingValues["node-b"],
        nodeEnumLabels: projectedPartial.nodeEnumLabels["node-b"],
      }),
    ).toBe("Pressure: -- bar");
  });

  it("handles untrusted __proto__ deviceId and field keys without mutating prototypes", () => {
    const dataSources: EditorDataSources = {
      connections: { "conn-a": createConnection("conn-a") },
      bindings: {
        "node-a": { nodeId: "node-a", connectionId: "conn-a", deviceId: "__proto__" },
      },
    };
    const untrustedRecord: DataDeviceRealtimeItem = {
      deviceId: "__proto__",
      runningStatus: 1,
      runningStatusEnum: [{ value: 1, desc: "OK" }],
      data: [
        {
          key: "__proto__",
          desc: "Proto Field",
          value: "safe",
          valueType: "string",
          valueEnum: [{ value: "safe", desc: "Safe Label" }],
        },
      ],
    };
    const recordsByDeviceId: Record<string, DataDeviceRealtimeItem> = {};
    Object.defineProperty(recordsByDeviceId, "__proto__", {
      value: untrustedRecord,
      enumerable: true,
      configurable: true,
      writable: true,
    });
    const state: DataDeviceRealtimeState = {
      ...createReadyState("conn-a", []),
      records: [untrustedRecord],
      recordsByDeviceId,
    };

    const projected = projectDataSourceRuntimeValues({
      snapshot: { dataSources },
      realtimeByConnectionId: { "conn-a": state },
    });

    const nodeValues = projected.nodeBindingValues["node-a"]!;
    const nodeLabels = projected.nodeEnumLabels["node-a"]!;
    expect(Object.getPrototypeOf(nodeValues)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(nodeLabels)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(nodeValues, "__proto__")).toBe(true);
    expect(nodeValues["__proto__"]).toBe("safe");
    expect(nodeLabels["__proto__"]).toBe("Safe Label");
  });
});
