import { simulationRows, changeSimulation, simulationFrame } from "../../runtime/simulation";
import { rotationParameterIssueKey } from "../../types/schema";
import { describe, expect, it } from "vitest";
import {
  createCoreDataService,
  projectEditBindingOverlays,
  collectBoundDataConnectionIds,
  discoverDeviceRealtimeProperties,
  createRuntimeProjector,
  projectDataSourceRuntimeValues,
  type DataConnection,
  type DataDeviceRealtimeItem,
  type DataDeviceRealtimeState,
  type EditorDataSources,
} from "../index";
import {
  collectRequiredBindingKeys,
  collectRequiredBindingSources,
} from "../../runtime/requiredBindingKeys";
import { formatBindingRuntimeText } from "../../stage/bindingText";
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

function createDeviceNode(id: string): NodeInstance {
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
    businessData: {
      dataBindings: [
        createBindingItem("b-status", "runningStatus", "Status", "", 0),
        createBindingItem("b-temp", "temp", "Temp", "°C", 1),
        createBindingItem("b-mode", "mode", "Mode", "", 0),
      ],
    },
  };
}

const stationA = { connectionId: "a", deviceId: "P-01", propertyId: "temp" };
const stationB = { ...stationA, connectionId: "b" };

function twoStations() {
  const pipe: NodeInstance = {
    ...createDeviceNode("pipe"),
    type: "pipe_path",
    businessData: { dataBindings: [] },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      flowEnabled: true,
      flowBinding: stationA,
      flowSpeedMode: "value",
      flowSpeedBinding: stationB,
    },
  };
  return {
    dataSources: {
      connections: { a: createConnection("a"), b: createConnection("b") },
      bindings: {
        north: { nodeId: "north", connectionId: "a", deviceId: "P-01" },
        south: { nodeId: "south", connectionId: "b", deviceId: "P-01" },
      },
    },
    nodes: [createDeviceNode("north"), createDeviceNode("south"), pipe],
  };
}

describe("runtime-bridge multi-connection isolation & property discovery", () => {
  it("rejects comparable late packets per source without ordering different origins", () => {
    const project = createRuntimeProjector();
    const push = (sequence: number, value: number, sourceId = "primary") =>
      project({
        snapshot: twoStations(),
        hostScopedBindingValues: [{ ...stationA, sourceId, sequence, value }],
      });
    expect(push(9, 35).nodeBindingValues.north).toEqual({ temp: 35 });
    const late = push(8, 20);
    expect(late.pipeBindingValues.pipe).toEqual({ flow: 35 });
    expect(late.readingDiagnostics).toContainEqual(
      expect.objectContaining({ ...stationA, rejected: "late" }),
    );
    expect(push(1, 42, "backup").nodeBindingValues.north).toEqual({ temp: 42 });
  });
  it("blocks fallback for failed authorities and distinguishes missing, null and unknown freshness", () => {
    const snapshot = twoStations();
    const realtimeByConnectionId = {
      a: createReadyState("a", [
        {
          deviceId: "P-01",
          runningStatus: 1,
          runningStatusEnum: [],
          data: [{ key: "temp", desc: "Temp", valueType: "number", value: 99 }],
        },
      ]),
      b: { ...createReadyState("b", []), status: "paused" as const },
    };
    const result = projectDataSourceRuntimeValues({
      snapshot,
      realtimeByConnectionId,
      hostBindingValues: { "P-01:temp": 55 },
      hostScopedBindingValues: [
        { ...stationA, value: 35, authority: "host", quality: "bad" },
        { ...stationB, value: 85, authority: "realtime" },
      ],
    });
    expect(result.nodeBindingValues.north?.temp).toBeUndefined();
    expect(result.pipeBindingValues.pipe).toEqual({});
    expect(result.readingDiagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...stationA, status: "bad" }),
        expect.objectContaining({ ...stationB, status: "authPaused" }),
      ]),
    );
    const empty = projectDataSourceRuntimeValues({
      snapshot,
      hostScopedBindingValues: [{ ...stationA, value: null }],
    });
    expect(empty.readingDiagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...stationA, status: "empty" }),
        expect.objectContaining({ ...stationB, status: "missingField" }),
      ]),
    );
  });
  it("expires periodic samples and change heartbeats only with sufficient time evidence", () => {
    const snapshot = twoStations();
    const read = (now: number, heartbeatAt?: number) =>
      projectDataSourceRuntimeValues({
        snapshot,
        now,
        hostScopedBindingValues: [
          {
            ...stationA,
            value: 35,
            sampledAt: 100,
            receivedAt: 190,
            reporting: "periodic",
            maxAgeMs: 100,
          },
          {
            ...stationB,
            value: 85,
            sampledAt: 10,
            heartbeatAt,
            reporting: "change",
            maxAgeMs: 100,
          },
        ],
      });
    expect(read(199).nextExpiryAt).toBe(200);
    expect(read(200).pipeBindingValues.pipe).toEqual({ speed: 85 });
    expect(read(200).readingDiagnostics).toContainEqual(
      expect.objectContaining({ ...stationB, freshness: "unknown" }),
    );
    expect(read(200, 150).nextExpiryAt).toBe(250);
    expect(read(250, 150).pipeBindingValues.pipe).toEqual({});
  });
  it("does not resurrect the former source when its stale sample arrives after a switch", () => {
    const project = createRuntimeProjector();
    const send = (sourceId: string, sampledAt: number, value: number) =>
      project({
        snapshot: twoStations(),
        hostScopedBindingValues: [{ ...stationA, sourceId, sampledAt, value }],
      });
    send("a", 100, 35);
    send("b", 10, 7);
    expect(send("a", 90, 12).nodeBindingValues.north).toEqual({ temp: 7 });
  });
  it("keeps authoritative mechanical feedback when the unused realtime endpoint pauses", () => {
    const snapshot = twoStations();
    snapshot.nodes[0]!.motion = {
      mechanical: {
        kind: "belt",
        enabled: true,
        propertyId: "temp",
        reverse: false,
        axis: "x",
        texture: "bars",
        spacing: 20,
        speed: 40,
      },
    };
    const result = projectDataSourceRuntimeValues({
      snapshot,
      realtimeByConnectionId: { a: { ...createReadyState("a", []), status: "paused" } },
      hostScopedBindingValues: [{ ...stationA, value: true, authority: "host" }],
    });
    expect(result.nodeBindingValues.north).toEqual({ temp: true });
    expect(result.feedbackIssues.north).toBeUndefined();
  });
  it("retains comparable evidence across packets without ordering metadata", () => {
    const project = createRuntimeProjector();
    const send = (value: number, sequence?: number) =>
      project({
        snapshot: twoStations(),
        hostScopedBindingValues: [{ ...stationA, sequence, value }],
      });
    send(35, 9);
    send(40);
    expect(send(20, 8).nodeBindingValues.north).toEqual({ temp: 40 });
  });
  it("locates a missing numeric parameter even with a separate valid run signal", () => {
    const snapshot = twoStations();
    snapshot.nodes.pop();
    for (const node of snapshot.nodes) {
      node.businessData.dataBindings = [];
      node.motion = {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          feedback: { propertyId: "run", running: true },
          parameter: { source: "direct", target: "angle", propertyId: "temp", followMs: 0 },
        },
      };
    }
    const result = projectDataSourceRuntimeValues({
      snapshot,
      hostBindingValues: { "P-01:temp": 63 },
      hostScopedBindingValues: [
        { ...stationA, propertyId: "run", value: true },
        { ...stationB, propertyId: "run", value: true },
        { ...stationB, value: 44 },
      ],
    });
    expect(result.nodeBindingValues).toEqual({
      north: { run: true },
      south: { run: true, temp: 44 },
    });
    expect(result.feedbackIssues.north).toBeUndefined();
    expect(result.feedbackIssues[rotationParameterIssueKey("north")]).toBe("ambiguous");
  });

  it("distinguishes a failed first read from waiting and isolates same-name feedback without text", () => {
    const snapshot = twoStations();
    snapshot.nodes.pop();
    for (const node of snapshot.nodes) {
      node.businessData.dataBindings = [];
      node.motion = {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          feedback: { propertyId: "temp", running: 42, offline: 17 },
        },
      };
    }
    const input = { snapshot, hostBindingValues: { "P-01:temp": 42 } };
    expect(collectRequiredBindingSources(snapshot)).toEqual([stationA, stationB]);
    expect(collectBoundDataConnectionIds(snapshot)).toEqual(["a", "b"]);
    expect(projectDataSourceRuntimeValues({ snapshot }).feedbackIssues).toEqual({});
    expect(projectDataSourceRuntimeValues(input).feedbackIssues).toEqual({
      north: "ambiguous",
      south: "ambiguous",
    });
    const result = projectDataSourceRuntimeValues({
      ...input,
      realtimeByConnectionId: { a: { ...createReadyState("a", []), status: "error" } },
      hostScopedBindingValues: [{ ...stationB, value: 17 }],
    });
    expect(result.nodeBindingValues).toEqual({ north: {}, south: { temp: 17 } });
    expect(result.feedbackIssues).toEqual({ north: "interrupted" });
  });

  it("requests each host field once per connection across measurements and both pipe inputs", () => {
    const snapshot = twoStations();
    expect(
      collectRequiredBindingSources(snapshot).filter((source) => source.propertyId === "temp"),
    ).toEqual([stationA, stationB]);
    expect(collectRequiredBindingKeys(snapshot).filter((key) => key === "P-01:temp")).toEqual([
      "P-01:temp",
    ]);
  });

  it("uses the same scoped host readings for measurements and independent pipe inputs", () => {
    const result = projectDataSourceRuntimeValues({
      snapshot: twoStations(),
      hostBindingValues: { "P-01:temp": 50 },
      hostScopedBindingValues: [
        { ...stationA, value: 35 },
        { ...stationB, value: 85 },
      ],
    });
    expect(result.nodeBindingValues).toEqual({ north: { temp: 35 }, south: { temp: 85 } });
    expect(result.pipeBindingValues).toEqual({ pipe: { flow: 35, speed: 85 } });
  });

  it("reports ambiguous legacy keys without borrowing a reading or suppressing unrelated fields", () => {
    const snapshot = twoStations();
    snapshot.nodes[1]!.businessData.dataBindings = [];
    const result = projectDataSourceRuntimeValues({
      snapshot,
      hostBindingValues: { "P-01:temp": 50, "P-01:mode": false },
    });
    expect(result.ambiguousBindingKeys).toEqual([{ key: "P-01:temp", connectionIds: ["a", "b"] }]);
    expect(result.bindingValues).toEqual({ "P-01:mode": false });
    expect(result.nodeBindingValues).toEqual({ north: { mode: false }, south: {} });
    expect(result.pipeBindingValues).toEqual({ pipe: {} });
  });

  it("does not let an inactive pipe input block a unique legacy reading or subscribe to its station", () => {
    const { dataSources, nodes } = twoStations();
    const pipe = nodes[2]!;
    const geometry = pipe.geometryData;
    if (geometry?.kind !== "pipe_path") throw new Error("Expected pipe");
    const snapshot = {
      dataSources: { ...dataSources, bindings: { north: dataSources.bindings.north } },
      nodes: [nodes[0]!, pipe],
    };
    for (const enabled of [false, true]) {
      geometry.flowEnabled = enabled;
      geometry.flowSpeedMode = enabled ? "fixed" : "value";
      const projected = projectDataSourceRuntimeValues({
        snapshot,
        hostBindingValues: { "P-01:temp": 50 },
      });
      expect(projected.ambiguousBindingKeys).toEqual([]);
      expect(projected.nodeBindingValues.north).toEqual({ temp: 50 });
      expect(collectBoundDataConnectionIds(snapshot)).toEqual(["a"]);
    }
  });

  it("keeps explicit nulls, fills omissions and rejects invalid scoped values", () => {
    const sample = { deviceId: "P-01", runningStatus: 0, runningStatusEnum: [] };
    const result = projectDataSourceRuntimeValues({
      snapshot: twoStations(),
      realtimeByConnectionId: {
        a: createReadyState("a", [{ ...sample, data: [] }]),
        b: createReadyState("b", [
          { ...sample, data: [{ key: "temp", desc: "Temp", valueType: "number", value: null }] },
        ]),
      },
      hostBindingValues: { "P-01:temp": 50 },
      hostScopedBindingValues: [
        { ...stationA, value: 35 },
        { ...stationB, value: 85 },
        { ...stationA, propertyId: "runningStatus", value: 42 },
        { ...stationA, propertyId: "mode", value: Number.NaN },
      ],
    });
    expect(result.nodeBindingValues).toEqual({
      north: { runningStatus: 0, temp: 35 },
      south: { runningStatus: 0, temp: null },
    });
    expect(result.pipeBindingValues).toEqual({ pipe: { flow: 35, speed: null } });
  });

  it("projects only validated one-shot samples for the bound connection, clearing them on reset", async () => {
    const snapshot = {
      nodes: [createDeviceNode("a"), createDeviceNode("b")],
      dataSources: {
        connections: { east: createConnection("east"), west: createConnection("west") },
        bindings: {
          a: { nodeId: "a", connectionId: "east", deviceId: "pump" },
          b: { nodeId: "b", connectionId: "west", deviceId: "pump" },
        },
      },
    };
    const service = createCoreDataService({
      getSnapshot: () => snapshot,
      executor: async (request) => ({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          request.url.endsWith("/devices")
            ? [{ deviceId: "pump", deviceName: "East pump" }]
            : [
                {
                  deviceId: "pump",
                  runningStatus: 1,
                  runningStatusEnum: [{ value: 1, desc: "Running" }],
                  data: [{ key: "temp", desc: "Temp", valueType: "number", value: 26.4 }],
                },
              ],
        ),
      }),
    });
    const signal = new AbortController().signal;
    await service.readDeviceEndpoint("east", "deviceList", signal);
    await service.readDeviceEndpoint("east", "deviceRealtime", signal);
    expect(projectEditBindingOverlays(snapshot, service)).toMatchObject({
      nodeDeviceLabels: { a: "East pump", b: "pump" },
      editPreviewValues: { a: { temp: 26.4 }, b: {} },
      editPreviewEnumLabels: { a: { runningStatus: "Running" } },
      missingBindingIdsByNode: { a: ["b-mode"] },
    });
    expect(service.getDeviceRealtimeState("east").status).toBe("idle");
    // Testing unsaved parameters must not replace the saved endpoint's sample.
    service.resetDeviceReads();
    const draft = service.executeQueryDraft(
      {
        connectionId: "east",
        method: "GET",
        path: "/devices/realtime",
        parameters: [{ name: "zone", location: "query", type: "string", defaultValue: "south" }],
      },
      { deviceEndpoint: "deviceRealtime" },
    );
    expect((await draft.result).status).toBe("success");
    expect(service.getEditRealtimeSample("east")).toBeUndefined();
    expect(projectEditBindingOverlays(snapshot, service)).toEqual({
      nodeDeviceLabels: { a: "pump", b: "pump" },
      editPreviewValues: { a: {}, b: {} },
      editPreviewEnumLabels: {},
      missingBindingIdsByNode: {},
    });
    service.dispose();
  });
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

    // Text overlay uses enum labels and respects showLabel
    const nodeA = createDeviceNode("node-a");
    const nodeB = createDeviceNode("node-b");

    const formatNode = (node: NodeInstance) =>
      node.businessData.dataBindings.map((binding) =>
        formatBindingRuntimeText({
          mode: EditorMode.DISPLAY,
          binding,
          bindingValues: projected.bindingValues,
          nodeValues: projected.nodeBindingValues[node.id],
          nodeEnumLabels: projected.nodeEnumLabels[node.id],
        }),
      );

    expect(formatNode(nodeA)).toEqual(["Status: Running", "Temp: 28.5 °C", "Mode: Automatic"]);
    expect(formatNode(nodeB)).toEqual(["Status: Fault", "Temp: 78.2 °C", "Mode: Manual"]);

    const hiddenLabelBinding: DataBindingItem = {
      ...nodeA.businessData.dataBindings[1]!,
      format: { ...nodeA.businessData.dataBindings[1]!.format, showLabel: false },
    };
    expect(
      formatBindingRuntimeText({
        mode: EditorMode.DISPLAY,
        binding: hiddenLabelBinding,
        bindingValues: projected.bindingValues,
        nodeValues: projected.nodeBindingValues["node-a"],
        nodeEnumLabels: projected.nodeEnumLabels["node-a"],
      }),
    ).toBe("28.5 °C");
  });

  it("isolates pipe flowBinding and flowSpeedBinding across connections while preserving host overlay", () => {
    const dataSources: EditorDataSources = {
      connections: {
        "conn-a": createConnection("conn-a"),
        "conn-b": createConnection("conn-b"),
      },
      bindings: {},
    };
    const makePipe = (id: string, connectionId: string): NodeInstance => ({
      id,
      type: "pipe_path",
      name: id,
      visual: {
        x: 0,
        y: 0,
        width: 100,
        height: 10,
        rotation: 0,
        zIndex: 1,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        fill: "#000000",
        stroke: "#0f172a",
        strokeWidth: 4,
      },
      geometryData: {
        kind: "pipe_path",
        points: [
          { x: 0, y: 5 },
          { x: 100, y: 5 },
        ],
        cornerRadius: 0,
        dashed: false,
        arrowStart: false,
        arrowEnd: false,
        flowEnabled: true,
        flowBinding: { connectionId, deviceId: "pump-01", propertyId: "runningStatus" },
        flowSpeedMode: "value",
        flowSpeedBinding: { connectionId, deviceId: "pump-01", propertyId: "speed" },
      },
      businessData: { dataBindings: [] },
    });

    const pipeA = makePipe("pipe-a", "conn-a");
    const pipeB = makePipe("pipe-b", "conn-b");
    expect(collectBoundDataConnectionIds({ dataSources, nodes: [pipeA, pipeB] })).toEqual([
      "conn-a",
      "conn-b",
    ]);

    const projected = projectDataSourceRuntimeValues({
      snapshot: { dataSources, nodes: [pipeA, pipeB] },
      realtimeByConnectionId: {
        "conn-a": createReadyState("conn-a", [
          {
            deviceId: "pump-01",
            runningStatus: 1,
            runningStatusEnum: [],
            data: [{ key: "speed", desc: "Speed", value: 240, valueType: "number" }],
          },
        ]),
        "conn-b": createReadyState("conn-b", [
          {
            deviceId: "pump-01",
            runningStatus: 0,
            runningStatusEnum: [],
            data: [],
          },
        ]),
      },
      hostBindingValues: {
        "pump-01:speed": 88,
      },
    });

    expect(projected.pipeBindingValues["pipe-a"]).toEqual({ flow: 1, speed: 240 });
    // The flat speed belongs to two connections, even if only one endpoint has a value.
    expect(projected.pipeBindingValues["pipe-b"]).toEqual({ flow: 0 });
    expect(projected.ambiguousBindingKeys).toEqual([
      { key: "pump-01:speed", connectionIds: ["conn-a", "conn-b"] },
    ]);
  });

  it("falls back to flat bindingValues when nodeBindingValues is omitted (1-arg backwards compatibility)", () => {
    const node = createDeviceNode("node-manual");
    const flatValues = {
      "manual-dev:runningStatus": 1,
      "manual-dev:temp": 60,
      "manual-dev:mode": "eco",
    };

    const rendered = node.businessData.dataBindings.map((binding) =>
      formatBindingRuntimeText({
        mode: EditorMode.DISPLAY,
        deviceId: "manual-dev",
        binding,
        bindingValues: flatValues,
      }),
    );
    expect(rendered).toEqual(["Status: 1", "Temp: 60.0 °C", "Mode: eco"]);
  });

  it("discovers properties with sample values and runningStatus first", () => {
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
    expect(discovered).toEqual([
      {
        key: "runningStatus",
        label: "Running status",
        source: "runningStatus",
        valueType: "number",
        unit: null,
        value: 1,
        enumEntries: [
          { value: 0, desc: "Off" },
          { value: 1, desc: "On" },
        ],
      },
      {
        key: "powerKw",
        label: "Active Power",
        source: "data",
        valueType: "number",
        unit: "kW",
        value: 145.6,
        enumEntries: [],
      },
      {
        key: "alarm",
        label: "Alarm Active",
        source: "data",
        valueType: "boolean",
        unit: null,
        value: false,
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

    // Without node details both device bindings are potential consumers of customHost.
    expect(projectedErr.nodeBindingValues["node-b"]).toEqual({});

    const nodeB = createDeviceNode("node-b");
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

it("uses only selected samples and keeps per-station simulated faults out of live readings", () => {
  const snapshot = twoStations();
  const north = snapshot.nodes[0]!;
  north.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 30,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "temp", running: 42 },
    },
  };
  const input = {
    snapshot,
    hostScopedBindingValues: [
      { ...stationA, value: 17, sequence: 3 },
      { ...stationA, value: 9, sequence: 1 },
      { ...stationB, value: 25 },
    ],
  };
  const rows = simulationRows(input, {
    getDeviceRealtimeState: (id) => createReadyState(id, []),
    getEditRealtimeSample: () => undefined,
  });
  const [a, b] = rows.filter((row) => row.source.propertyId === "temp");
  expect(changeSimulation(a!, "sample").value).toBe(17);
  const speed = changeSimulation(b!, "sample");
  const frame = (kind: (typeof rows)[number]["kind"], raw?: string) =>
    simulationFrame(snapshot, [changeSimulation(a!, kind, raw), speed]);
  expect(frame("number", "42").pipeBindingValues.pipe).toEqual({ flow: 42, speed: 25 });
  expect(frame("boolean", "true").nodeBindingValues.north?.temp).toBe(true);
  expect(frame("string", "42").nodeBindingValues.north?.temp).toBe("42");
  expect(frame("empty").nodeBindingValues.north?.temp).toBeNull();
  expect(frame("expired").feedbackIssues.north).toBe("expired");
  expect(frame("missing").feedbackIssues.north).toBe("missingField");
  expect(frame("offline").feedbackIssues.north).toBe("interrupted");
  expect(frame("offline").pipeBindingValues.pipe).toEqual({ speed: 25 });
  expect(projectDataSourceRuntimeValues(input).pipeBindingValues.pipe).toEqual({
    flow: 17,
    speed: 25,
  });
});
