import { describe, expect, it } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  DORMANT_AGENT_TOOL_CATALOG_VERSION,
  agentEditorToolCallSchema,
  agentEditorToolCallV4Schema,
  parseAgentEditorToolCall,
  parseAgentEditorToolCallV4,
  parseAgentEditorToolResult,
  parseAgentEditorToolResultV4,
} from "../index";

const endpoint = (nodeId: string, portId: string) => ({ nodeId, portId });
const waypoint = (x: number, y: number) => ({ worldPosition: { x, y } });

const writeRevision = { expectedRevision: 7 } as const;

const topologyCalls = [
  {
    toolCallId: "connections-find",
    name: "connections.find",
    arguments: {
      query: {
        endpointNodeIds: ["pump-1"],
        endpointPortIds: ["discharge"],
        routeNodeIds: ["route-1"],
        intersects: { x: 0, y: 0, width: 400, height: 240 },
      },
      fields: ["id", "source", "target", "routeNodeId", "routeMode", "waypoints"],
      cursor: "20",
      limit: 20,
    },
  },
  {
    toolCallId: "connections-get",
    name: "connections.get",
    arguments: {
      connectionIds: ["connection-1", "connection-2"],
      fields: ["id", "source", "target", "routeNodeId", "routeMode", "waypoints"],
      limit: 20,
    },
  },
  {
    toolCallId: "connections-create",
    name: "connections.create",
    arguments: {
      source: endpoint("pump-1", "discharge"),
      target: endpoint("tank-1", "inlet"),
      routeMode: "orthogonal",
      waypoints: [waypoint(120, 80)],
      ...writeRevision,
    },
  },
  {
    toolCallId: "connections-promote",
    name: "connections.promote",
    arguments: {
      visualPipeNodeId: "visual-pipe-1",
      source: endpoint("pump-1", "discharge"),
      target: endpoint("tank-1", "inlet"),
      routeMode: "free",
      waypoints: [],
      ...writeRevision,
    },
  },
  {
    toolCallId: "connections-reconnect",
    name: "connections.reconnect",
    arguments: {
      connectionId: "connection-1",
      endpoint: "target",
      replacement: endpoint("tank-2", "inlet"),
      routeMode: "orthogonal",
      waypoints: [waypoint(240, 80)],
      ...writeRevision,
    },
  },
  {
    toolCallId: "connections-reroute",
    name: "connections.reroute",
    arguments: {
      connectionId: "connection-1",
      routeMode: "free",
      waypoints: [waypoint(180, 100), waypoint(220, 100)],
      ...writeRevision,
    },
  },
  {
    toolCallId: "connections-create-branch",
    name: "connections.create_branch",
    arguments: {
      fittingMaterialType: "fitting.tee",
      worldPosition: { x: 200, y: 120 },
      connections: [
        {
          source: { kind: "external", nodeId: "pump-1", portId: "discharge" },
          target: { kind: "fitting", portId: "run-in" },
        },
        {
          source: { kind: "fitting", portId: "run-out" },
          target: { kind: "external", nodeId: "tank-1", portId: "inlet" },
          routeMode: "orthogonal",
        },
        {
          source: { kind: "fitting", portId: "branch-out" },
          target: { kind: "external", nodeId: "tank-2", portId: "inlet" },
          waypoints: [waypoint(240, 160)],
        },
      ],
      ...writeRevision,
    },
  },
] as const;

describe("active Agent tool catalog v4 contracts", () => {
  it("keeps the v4 compatibility alias aligned with the active catalog", () => {
    expect(AGENT_PROTOCOL_VERSION).toBe(1);
    expect(AGENT_TOOL_CATALOG_VERSION).toBe(4);
    expect(DORMANT_AGENT_TOOL_CATALOG_VERSION).toBe(4);

    expect(agentEditorToolCallV4Schema).toBe(agentEditorToolCallSchema);
  });

  it("activates catalog v4 through the default parser with server fencing on writes", () => {
    expect(AGENT_PROTOCOL_VERSION).toBe(1);
    expect(AGENT_TOOL_CATALOG_VERSION).toBe(4);
    expect(agentEditorToolCallSchema.anyOf.map((schema) => schema.properties.name.const)).toEqual(
      expect.arrayContaining([
        "connections.find",
        "connections.get",
        "connections.create",
        "connections.promote",
        "connections.reconnect",
        "connections.reroute",
        "connections.create_branch",
      ]),
    );

    for (const toolCall of topologyCalls) {
      const activeCall =
        toolCall.name.startsWith("connections.") && !toolCall.name.match(/\.(find|get)$/)
          ? {
              ...toolCall,
              arguments: { ...toolCall.arguments, fencingToken: 11 },
            }
          : toolCall;
      expect(parseAgentEditorToolCall(activeCall)).toEqual(activeCall);
    }
  });

  it.each(topologyCalls)("accepts the $name runtime contract", (toolCall) => {
    const runtimeCall =
      toolCall.name === "connections.find" || toolCall.name === "connections.get"
        ? toolCall
        : { ...toolCall, arguments: { ...toolCall.arguments, fencingToken: 11 } };
    expect(parseAgentEditorToolCallV4(runtimeCall)).toEqual(runtimeCall);
  });

  it.each(topologyCalls)("accepts $name through the default active parser", (toolCall) => {
    const runtimeCall =
      toolCall.name === "connections.find" || toolCall.name === "connections.get"
        ? toolCall
        : { ...toolCall, arguments: { ...toolCall.arguments, fencingToken: 11 } };
    expect(parseAgentEditorToolCall(runtimeCall)).toEqual(runtimeCall);
  });

  it("keeps pipes.create compatible as a visual pipe tool", () => {
    const toolCall = {
      toolCallId: "visual-pipe",
      name: "pipes.create",
      arguments: {
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        ...writeRevision,
        fencingToken: 11,
      },
    } as const;

    expect(parseAgentEditorToolCall(toolCall)).toEqual(toolCall);
    expect(parseAgentEditorToolCallV4(toolCall)).toEqual(toolCall);
  });

  it.each([
    {
      toolCallId: "missing-port",
      name: "connections.create",
      arguments: {
        source: { nodeId: "pump-1" },
        target: endpoint("tank-1", "inlet"),
        ...writeRevision,
      },
    },
    {
      toolCallId: "implicit-target",
      name: "connections.create",
      arguments: {
        source: { query: { name: "pump" } },
        target: endpoint("tank-1", "inlet"),
        ...writeRevision,
      },
    },
    {
      toolCallId: "generated-points",
      name: "connections.reroute",
      arguments: {
        connectionId: "connection-1",
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        ...writeRevision,
      },
    },
    {
      toolCallId: "arbitrary-patch",
      name: "connections.reconnect",
      arguments: {
        connectionId: "connection-1",
        endpoint: "target",
        replacement: endpoint("tank-2", "inlet"),
        patch: [{ path: "/topologicalConnections/0/target", value: "tank-2" }],
        ...writeRevision,
      },
    },
    {
      toolCallId: "missing-revision",
      name: "connections.reroute",
      arguments: { connectionId: "connection-1" },
    },
    {
      toolCallId: "too-many-waypoints",
      name: "connections.reroute",
      arguments: {
        connectionId: "connection-1",
        waypoints: Array.from({ length: 21 }, (_, index) => waypoint(index, 20)),
        ...writeRevision,
      },
    },
    {
      toolCallId: "too-few-branch-connections",
      name: "connections.create_branch",
      arguments: {
        fittingMaterialType: "fitting.tee",
        worldPosition: { x: 200, y: 120 },
        connections: [
          {
            source: { kind: "fitting", portId: "run-out" },
            target: { kind: "external", nodeId: "tank-1", portId: "inlet" },
          },
        ],
        ...writeRevision,
      },
    },
    {
      toolCallId: "unknown-find-query",
      name: "connections.find",
      arguments: { query: { fuzzyTarget: "pump" } },
    },
  ])("rejects incomplete, implicit, unbounded, or unknown fields: $toolCallId", (toolCall) => {
    expect(() => parseAgentEditorToolCallV4(toolCall)).toThrowError(/Agent editor tool call v4/);
  });

  it("accepts bounded topology observation projections", () => {
    const result = {
      toolCallId: "connections-find",
      name: "connections.find",
      status: "noop",
      summary: "找到 1 条拓扑连接。",
      data: {
        documentRevision: 7,
        items: [
          {
            id: "connection-1",
            source: endpoint("pump-1", "discharge"),
            target: endpoint("tank-1", "inlet"),
            routeNodeId: "route-1",
            routeMode: "orthogonal",
            waypoints: [{ waypointId: "waypoint-1", worldPosition: { x: 120, y: 80 } }],
          },
        ],
        total: 1,
      },
    } as const;

    expect(parseAgentEditorToolResultV4(result)).toEqual(result);
    expect(() =>
      parseAgentEditorToolResultV4({
        ...result,
        data: { ...result.data, items: Array.from({ length: 51 }, () => result.data.items[0]) },
      }),
    ).toThrowError(/Agent editor tool result v4/);
  });

  it("accepts topology mutation and compound branch results with affected IDs", () => {
    const changed = {
      toolCallId: "connections-create",
      name: "connections.create",
      status: "changed",
      summary: "已创建拓扑连接。",
      data: {
        previousDocumentRevision: 7,
        documentRevision: 8,
        affectedNodeIds: ["pump-1", "tank-1"],
        affectedConnectionIds: ["connection-1"],
        affectedRouteNodeIds: ["route-1"],
      },
    } as const;
    const branch = {
      toolCallId: "connections-create-branch",
      name: "connections.create_branch",
      status: "changed",
      summary: "已创建三通分支。",
      data: {
        previousDocumentRevision: 8,
        documentRevision: 9,
        fittingNodeId: "fitting-1",
        connectionIds: ["connection-2", "connection-3", "connection-4"],
        routeNodeIds: ["route-2", "route-3", "route-4"],
        affectedNodeIds: ["pump-1", "tank-1", "tank-2", "fitting-1"],
        affectedConnectionIds: ["connection-2", "connection-3", "connection-4"],
        affectedRouteNodeIds: ["route-2", "route-3", "route-4"],
      },
    } as const;

    expect(parseAgentEditorToolResultV4(changed)).toEqual(changed);
    expect(parseAgentEditorToolResultV4(branch)).toEqual(branch);
  });

  it("rejects topology result statuses paired with the wrong data semantics", () => {
    const errorData = {
      documentRevision: 7,
      error: {
        code: "connection_not_found",
        message: "Connection was not found.",
        details: { connectionId: "connection-1" },
      },
    } as const;

    expect(() =>
      parseAgentEditorToolResultV4({
        toolCallId: "connections-create",
        name: "connections.create",
        status: "changed",
        summary: "Invalid result pairing.",
        data: errorData,
      }),
    ).toThrowError(/Agent editor tool result v4/);
    expect(() =>
      parseAgentEditorToolResultV4({
        toolCallId: "connections-create-branch",
        name: "connections.create_branch",
        status: "changed",
        summary: "Missing created connection IDs.",
        data: {
          previousDocumentRevision: 7,
          documentRevision: 8,
          fittingNodeId: "fitting-1",
          connectionIds: [],
          routeNodeIds: [],
          affectedNodeIds: ["fitting-1"],
          affectedConnectionIds: [],
          affectedRouteNodeIds: [],
        },
      }),
    ).toThrowError(/Agent editor tool result v4/);
  });

  it("accepts structured topology errors and enriched clarification candidates", () => {
    const failed = {
      toolCallId: "connections-create",
      name: "connections.create",
      status: "failed",
      summary: "端口已被占用。",
      data: {
        documentRevision: 7,
        error: {
          code: "port_occupied",
          message: "Target port is occupied.",
          details: {
            endpoint: "target",
            nodeId: "tank-1",
            portId: "inlet",
            occupiedByConnectionId: "connection-9",
            candidateIds: ["candidate-1"],
            conflictingWaypointIds: ["waypoint-1"],
            blockingObstacleIds: ["obstacle-1"],
          },
        },
      },
    } as const;
    const clarification = {
      toolCallId: "connections-find",
      name: "connections.find",
      status: "needs_clarification",
      summary: "请选择连接端口。",
      data: {
        documentRevision: 7,
        candidates: [
          {
            candidateId: "candidate-1",
            targetId: "pump-1",
            portId: "discharge-a",
            label: "1. A 回路出水口",
            role: "outlet",
            category: "process-piping",
            medium: "water",
            occupied: false,
            worldPosition: { x: 80, y: 40 },
          },
          {
            candidateId: "candidate-2",
            targetId: "pump-1",
            portId: "discharge-b",
            label: "2. B 回路出水口",
            role: "outlet",
            category: "process-piping",
            occupied: true,
            occupiedByConnectionId: "connection-9",
            worldPosition: { x: 80, y: 80 },
          },
        ],
      },
    } as const;

    expect(parseAgentEditorToolResultV4(failed)).toEqual(failed);
    expect(parseAgentEditorToolResultV4(clarification)).toEqual(clarification);
    expect(parseAgentEditorToolResultV4({ ...clarification, name: "nodes.find" })).toEqual({
      ...clarification,
      name: "nodes.find",
    });
  });

  it.each([
    ["connections.promote", "visual_pipe_not_found", { visualPipeNodeId: "visual-pipe" }],
    ["connections.reroute", "missing_execution_batch", {}],
  ] as const)("accepts the %s structured failure code", (name, code, details) => {
    const result = {
      toolCallId: `failure-${code}`,
      name,
      status: "failed",
      summary: "拓扑写入失败。",
      data: {
        documentRevision: 7,
        error: {
          code,
          message: "Topology mutation failed.",
          details,
        },
      },
    } as const;

    expect(parseAgentEditorToolResultV4(result)).toEqual(result);
  });

  it("keeps the existing opaque clarification result compatible", () => {
    const result = {
      toolCallId: "nodes-find",
      name: "nodes.find",
      status: "needs_clarification",
      summary: "请选择节点。",
      data: {
        documentRevision: 7,
        candidates: [
          { candidateId: "candidate-1", targetId: "node-1", label: "1. Pump" },
          { candidateId: "candidate-2", targetId: "node-2", label: "2. Pump" },
        ],
      },
    } as const;

    expect(parseAgentEditorToolResult(result)).toEqual(result);
    expect(parseAgentEditorToolResultV4(result)).toEqual(result);
  });

  it("resolves an opaque port candidate back to its stable node and port identity", () => {
    const result = {
      toolCallId: "nodes-find-ports",
      name: "nodes.find",
      status: "noop",
      summary: "用户选择了 2. B 回路出水口。",
      data: {
        documentRevision: 7,
        targetIds: ["pump-1"],
        resolvedPorts: [{ nodeId: "pump-1", portId: "discharge-b" }],
      },
    } as const;

    expect(parseAgentEditorToolResult(result)).toEqual(result);
    expect(parseAgentEditorToolResultV4(result)).toEqual(result);
  });
});
