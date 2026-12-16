import { describe, expect, it } from "vitest";
import {
  CanvasSizeMode,
  CommandManager,
  DataSourceCommandErrorCode,
  EditorSchemaVersion,
  buildDeleteDataConnectionCommand,
  buildDeleteNodeDeviceBindingCommand,
  buildDuplicateDataConnectionCommand,
  buildSaveDataConnectionCommand,
  buildSaveDataDeviceEndpointCommand,
  buildSaveNodeDeviceBindingCommand,
  collectClipboardDataSourcesForNodes,
  createClearNodeDeviceBindingCommand,
  createCreateDataConnectionCommand,
  createDeleteDataConnectionCommand,
  createDeleteNodesCommand,
  createDuplicateDataConnectionCommand,
  createEmptyDataSources,
  createHeadlessEditor,
  createPasteNodesCommand,
  createSaveDataDeviceEndpointCommand,
  createSetNodeDeviceBindingCommand,
  createSetNodeDeviceInfoCommand,
  createUpdateDataConnectionCommand,
  type DataConnection,
  type DataDeviceEndpointRequest,
  type EditorDocument,
  type NodeInstance,
} from "../../index";

const FULL_ENDPOINTS: {
  deviceList: DataDeviceEndpointRequest;
  deviceRealtime: DataDeviceEndpointRequest;
} = {
  deviceList: {
    method: "GET",
    readOnly: true,
    path: "/devices",
    parameters: [],
  },
  deviceRealtime: {
    method: "GET",
    readOnly: true,
    path: "/devices/realtime",
    parameters: [],
  },
};

function createDeviceNode(id: string, overrides: Partial<NodeInstance> = {}): NodeInstance {
  return {
    id,
    type: "rect",
    name: `Device ${id}`,
    visual: {
      x: 100,
      y: 120,
      width: 120,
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
          id: "rule-1",
          propertyId: "runningStatus",
          target: "stroke",
          mode: "enum",
          cases: [{ when: 1, value: "#22c55e" }],
        },
      ],
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [
        {
          id: "bind-1",
          propertyId: "temp",
          propertyName: "Temp",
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
            unit: "°C",
            precision: 1,
          },
        },
      ],
    },
    ...overrides,
  };
}

function createPipeNode(id: string): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: "Pipe 1",
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 20,
      rotation: 0,
      zIndex: 2,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#38bdf8",
      strokeWidth: 4,
    },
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
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createBaseDocument(nodes: NodeInstance[] = [createDeviceNode("node-1")]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: CanvasSizeMode.FIXED,
      fixedSize: { width: 1200, height: 800 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 20,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes,
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}

function createSampleConnection(overrides: Partial<DataConnection> = {}): DataConnection {
  return {
    id: "conn-1",
    name: "Plant API",
    baseUrl: "https://iot.example.com/api",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 10_000,
    deviceEndpoints: {
      deviceList: { ...FULL_ENDPOINTS.deviceList },
      deviceRealtime: { ...FULL_ENDPOINTS.deviceRealtime },
    },
    ...overrides,
  };
}

describe("Data source document commands", () => {
  it("supports create, update, duplicate, endpoint save, bind, clear, and delete with full undo/redo", () => {
    const manager = new CommandManager(createBaseDocument());

    // Create connection (auto-allocated ID)
    const createResult = manager.execute(
      createCreateDataConnectionCommand({
        connection: {
          name: "Plant API",
          baseUrl: "https://iot.example.com/api",
          auth: { kind: "none" },
          headers: { "X-Env": "prod" },
          timeoutMs: 8000,
        },
      }),
    );
    expect(createResult.status).toBe("changed");
    if (createResult.status !== "changed") return;
    const connectionId = createResult.output!.connectionId;
    expect(connectionId).toBeTruthy();
    expect(manager.getSnapshot().document.dataSources.connections[connectionId]?.name).toBe(
      "Plant API",
    );

    // Update connection
    const updateResult = manager.execute(
      createUpdateDataConnectionCommand({
        connectionId,
        connection: {
          name: "Plant API Updated",
          baseUrl: "https://iot.example.com/v2",
          auth: { kind: "bearer", credentialRef: "cred-plant" },
          headers: { "X-Env": "staging" },
          timeoutMs: 12_000,
        },
      }),
    );
    expect(updateResult.status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.connections[connectionId]?.name).toBe(
      "Plant API Updated",
    );

    // Save endpoints
    expect(
      manager.execute(
        createSaveDataDeviceEndpointCommand({
          connectionId,
          kind: "deviceList",
          request: FULL_ENDPOINTS.deviceList,
        }),
      ).status,
    ).toBe("changed");
    expect(
      manager.execute(
        createSaveDataDeviceEndpointCommand({
          connectionId,
          kind: "deviceRealtime",
          request: FULL_ENDPOINTS.deviceRealtime,
        }),
      ).status,
    ).toBe("changed");

    // Duplicate connection
    const dupResult = manager.execute(
      createDuplicateDataConnectionCommand({
        connectionId,
      }),
    );
    expect(dupResult.status).toBe("changed");
    if (dupResult.status !== "changed") return;
    const duplicateId = dupResult.output!.connectionId;
    expect(duplicateId).not.toBe(connectionId);
    expect(manager.getSnapshot().document.dataSources.connections[duplicateId]?.name).toBe(
      "Plant API Updated copy",
    );

    // Bind node -> syncs deviceInfo without persisting deviceName
    const bindResult = manager.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "node-1",
        connectionId,
        deviceId: "pump-01",
      }),
    );
    expect(bindResult.status).toBe("changed");
    const boundDoc = manager.getSnapshot().document;
    expect(boundDoc.dataSources.bindings["node-1"]).toEqual({
      nodeId: "node-1",
      connectionId,
      deviceId: "pump-01",
    });
    expect(Object.keys(boundDoc.dataSources.bindings["node-1"]!).sort()).toEqual([
      "connectionId",
      "deviceId",
      "nodeId",
    ]);
    expect(boundDoc.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "pump-01",
    });

    // Clear binding -> resets deviceInfo while preserving dataBindings and visualRules
    const clearResult = manager.execute(createClearNodeDeviceBindingCommand({ nodeId: "node-1" }));
    expect(clearResult.status).toBe("changed");
    const clearedDoc = manager.getSnapshot().document;
    expect(clearedDoc.dataSources.bindings["node-1"]).toBeUndefined();
    expect(clearedDoc.nodes[0]?.businessData.deviceInfo).toEqual({ isBound: false });
    expect(clearedDoc.nodes[0]?.businessData.dataBindings).toHaveLength(1);
    expect(clearedDoc.nodes[0]?.runtimeStyle?.visualRules).toHaveLength(1);

    // Undo clear restores binding and deviceInfo
    expect(manager.undo().status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.bindings["node-1"]?.deviceId).toBe("pump-01");
    expect(manager.getSnapshot().document.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "pump-01",
    });

    // Redo clear removes binding again
    expect(manager.redo().status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.bindings["node-1"]).toBeUndefined();

    // Delete unused connection succeeds and undo restores it
    const deleteResult = manager.execute(
      createDeleteDataConnectionCommand({ connectionId: duplicateId }),
    );
    expect(deleteResult.status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.connections[duplicateId]).toBeUndefined();

    expect(manager.undo().status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.connections[duplicateId]).toBeDefined();
  });

  it("blocks deleting an in-use connection with data-connection-in-use domainError and zero history entry", () => {
    const doc = createBaseDocument();
    doc.dataSources.connections["conn-1"] = createSampleConnection();
    doc.dataSources.bindings["node-1"] = {
      nodeId: "node-1",
      connectionId: "conn-1",
      deviceId: "pump-01",
    };
    const manager = new CommandManager(doc);

    const beforeRevision = manager.getSnapshot().documentRevision;
    const beforeCanUndo = manager.getSnapshot().canUndo;
    const deleteBlocked = manager.execute(
      createDeleteDataConnectionCommand({ connectionId: "conn-1" }),
    );
    expect(deleteBlocked.status).toBe("failed");
    if (deleteBlocked.status !== "failed") return;
    expect(deleteBlocked.domainError?.code).toBe(DataSourceCommandErrorCode.CONNECTION_IN_USE);
    expect(deleteBlocked.domainError?.details.bindingCount).toBe(1);
    expect(manager.getSnapshot().document.dataSources.connections["conn-1"]).toBeDefined();
    expect(manager.getSnapshot().documentRevision).toBe(beforeRevision);
    expect(manager.getSnapshot().canUndo).toBe(beforeCanUndo);

    // After clearing binding, delete succeeds
    expect(manager.execute(createClearNodeDeviceBindingCommand({ nodeId: "node-1" })).status).toBe(
      "changed",
    );
    expect(
      manager.execute(createDeleteDataConnectionCommand({ connectionId: "conn-1" })).status,
    ).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.connections["conn-1"]).toBeUndefined();
  });

  it("rejects binding pipe_path, missing nodes, missing connections, or incomplete endpoints", () => {
    const incompleteConn = createSampleConnection({
      id: "conn-incomplete",
      name: "Incomplete",
      deviceEndpoints: { deviceList: FULL_ENDPOINTS.deviceList },
    });
    const doc = createBaseDocument([createDeviceNode("node-1"), createPipeNode("pipe-1")]);
    doc.dataSources.connections["conn-1"] = createSampleConnection();
    doc.dataSources.connections["conn-incomplete"] = incompleteConn;
    const manager = new CommandManager(doc);

    const pipeRes = manager.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "pipe-1",
        connectionId: "conn-1",
        deviceId: "pump-01",
      }),
    );
    expect(pipeRes.status).toBe("failed");
    if (pipeRes.status === "failed") {
      expect(pipeRes.domainError?.code).toBe(DataSourceCommandErrorCode.BINDING_TARGET_UNSUPPORTED);
    }

    const missingNodeRes = manager.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "missing-node",
        connectionId: "conn-1",
        deviceId: "pump-01",
      }),
    );
    expect(missingNodeRes.status).toBe("failed");
    if (missingNodeRes.status === "failed") {
      expect(missingNodeRes.domainError?.code).toBe(
        DataSourceCommandErrorCode.BINDING_TARGET_NOT_FOUND,
      );
    }

    const missingConnRes = manager.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "node-1",
        connectionId: "missing-conn",
        deviceId: "pump-01",
      }),
    );
    expect(missingConnRes.status).toBe("failed");
    if (missingConnRes.status === "failed") {
      expect(missingConnRes.domainError?.code).toBe(
        DataSourceCommandErrorCode.CONNECTION_NOT_FOUND,
      );
    }

    const incompleteRes = manager.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "node-1",
        connectionId: "conn-incomplete",
        deviceId: "pump-01",
      }),
    );
    expect(incompleteRes.status).toBe("failed");
    if (incompleteRes.status === "failed") {
      expect(incompleteRes.domainError?.code).toBe(
        DataSourceCommandErrorCode.CONNECTION_ENDPOINTS_INCOMPLETE,
      );
    }
  });

  it("removes dataSources.bindings[nodeId] when createSetNodeDeviceInfoCommand runs (even with same deviceId)", () => {
    const doc = createBaseDocument();
    doc.dataSources.connections["conn-1"] = createSampleConnection();
    doc.dataSources.bindings["node-1"] = {
      nodeId: "node-1",
      connectionId: "conn-1",
      deviceId: "pump-01",
    };
    doc.nodes[0]!.businessData.deviceInfo = { isBound: true, deviceId: "pump-01" };

    const manager = new CommandManager(doc);
    const result = manager.execute(
      createSetNodeDeviceInfoCommand({
        nodeId: "node-1",
        deviceId: "pump-01",
        deviceName: "",
      }),
    );
    expect(result.status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.bindings["node-1"]).toBeUndefined();
    expect(manager.getSnapshot().document.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "pump-01",
    });

    // Undo restores the connection binding
    expect(manager.undo().status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.bindings["node-1"]).toEqual({
      nodeId: "node-1",
      connectionId: "conn-1",
      deviceId: "pump-01",
    });
  });

  it("cascades node deletion to dataSources.bindings and restores binding on undo", () => {
    const doc = createBaseDocument([createDeviceNode("node-1"), createDeviceNode("node-2")]);
    doc.dataSources.connections["conn-1"] = createSampleConnection();
    doc.dataSources.bindings["node-1"] = {
      nodeId: "node-1",
      connectionId: "conn-1",
      deviceId: "pump-01",
    };
    doc.dataSources.bindings["node-2"] = {
      nodeId: "node-2",
      connectionId: "conn-1",
      deviceId: "pump-02",
    };

    const manager = new CommandManager(doc);
    const deleteRes = manager.execute(createDeleteNodesCommand({ targetIds: ["node-1"] }));
    expect(deleteRes.status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.bindings["node-1"]).toBeUndefined();
    expect(manager.getSnapshot().document.dataSources.bindings["node-2"]).toBeDefined();

    expect(manager.undo().status).toBe("changed");
    expect(manager.getSnapshot().document.dataSources.bindings["node-1"]).toEqual({
      nodeId: "node-1",
      connectionId: "conn-1",
      deviceId: "pump-01",
    });
  });

  it("rejects __proto__ headers in create/update connection commands without prototype pollution", () => {
    const manager = new CommandManager(createBaseDocument());
    const maliciousHeaders = JSON.parse('{"__proto__":"pollute","X-Ok":"1"}') as Record<
      string,
      string
    >;
    const result = manager.execute(
      createCreateDataConnectionCommand({
        connection: {
          name: "Bad Headers API",
          baseUrl: "https://iot.example.com/api",
          auth: { kind: "none" },
          headers: maliciousHeaders,
          timeoutMs: 10_000,
        },
      }),
    );
    expect(result.status).toBe("failed");
    if (result.status === "failed") {
      expect(result.domainError?.code).toBe(DataSourceCommandErrorCode.CONNECTION_INVALID);
    }
    expect(Object.keys(manager.getSnapshot().document.dataSources.connections)).toHaveLength(0);
    expect(({} as Record<string, unknown>)["X-Ok"]).toBeUndefined();
  });

  it("rejects control characters at the edges of deviceId instead of trimming them away", () => {
    const doc = createBaseDocument();
    doc.dataSources.connections["conn-1"] = createSampleConnection();
    const manager = new CommandManager(doc);

    const result = manager.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "node-1",
        connectionId: "conn-1",
        deviceId: "\npump-01\r",
      }),
    );
    expect(result.status).toBe("failed");
    if (result.status === "failed") {
      expect(result.domainError?.code).toBe(DataSourceCommandErrorCode.BINDING_INVALID);
    }
    expect(manager.getSnapshot().document.dataSources.bindings["node-1"]).toBeUndefined();
  });
});

describe("Clipboard dataSources copy/paste/duplicate deduplication & remapping", () => {
  it("reuses identical connection on same-doc copy+paste and reports copiedBoundDeviceIds", () => {
    const doc = createBaseDocument([createDeviceNode("node-1"), createDeviceNode("node-2")]);
    doc.dataSources.connections["conn-1"] = createSampleConnection();
    doc.dataSources.connections["conn-unused"] = createSampleConnection({
      id: "conn-unused",
      name: "Unused API",
      baseUrl: "https://unused.example.com",
    });
    doc.dataSources.bindings["node-1"] = {
      nodeId: "node-1",
      connectionId: "conn-1",
      deviceId: "pump-01",
    };
    doc.nodes[0]!.businessData.deviceInfo = { isBound: true, deviceId: "pump-01" };

    const editor = createHeadlessEditor({ initialDocument: doc });
    editor.setSelectedNodeIds(["node-1"]);
    const copyRes = editor.copySelectedNodes();
    expect(copyRes.status).toBe("copied");

    const pasteResult = editor.pasteClipboard();
    expect(pasteResult.status).toBe("changed");
    if (pasteResult.status !== "changed") return;

    const pastedNodeIds = pasteResult.output!.nodeIds;
    expect(pastedNodeIds).toHaveLength(1);
    expect(pasteResult.output!.copiedBoundDeviceIds).toEqual(["pump-01"]);

    const nextDoc = editor.exportDocument();
    // Connection reused without duplication
    expect(Object.keys(nextDoc.dataSources.connections).sort()).toEqual(["conn-1", "conn-unused"]);
    const pastedId = pastedNodeIds[0]!;
    expect(nextDoc.dataSources.bindings[pastedId]).toEqual({
      nodeId: pastedId,
      connectionId: "conn-1",
      deviceId: "pump-01",
    });
    const pastedNode = nextDoc.nodes.find((node) => node.id === pastedId);
    expect(pastedNode?.businessData.deviceInfo).toEqual({ isBound: true, deviceId: "pump-01" });
  });

  it("extracts only referenced connections, reuses structurally equal cross-doc connections, and duplicates diverged IDs", () => {
    const sourceDoc = createBaseDocument([createDeviceNode("src-node")]);
    sourceDoc.dataSources.connections["conn-1"] = createSampleConnection({
      id: "conn-1",
      name: "Plant API",
      baseUrl: "https://plant-a.example.com/api",
    });
    sourceDoc.dataSources.connections["conn-ignored"] = createSampleConnection({
      id: "conn-ignored",
      name: "Ignored API",
      baseUrl: "https://ignored.example.com/api",
    });
    sourceDoc.dataSources.bindings["src-node"] = {
      nodeId: "src-node",
      connectionId: "conn-1",
      deviceId: "pump-99",
    };

    const clipboardDataSources = collectClipboardDataSourcesForNodes(sourceDoc, ["src-node"]);
    expect(Object.keys(clipboardDataSources.connections)).toEqual(["conn-1"]);
    expect(Object.keys(clipboardDataSources.bindings)).toEqual(["src-node"]);

    // Case 1: Target has structurally equal connection under a different ID -> reuses target ID
    const targetReuseDoc = createBaseDocument();
    targetReuseDoc.dataSources.connections["existing-conn"] = createSampleConnection({
      id: "existing-conn",
      name: "Different Name",
      baseUrl: "https://plant-a.example.com/api",
    });
    const reuseManager = new CommandManager(targetReuseDoc);
    const reusePaste = reuseManager.execute(
      createPasteNodesCommand({
        nodes: [sourceDoc.nodes[0]!],
        dataSources: clipboardDataSources,
        pasteCount: 0,
      }),
    );
    expect(reusePaste.status).toBe("changed");
    if (reusePaste.status !== "changed") return;
    const reusedNodeId = reusePaste.output!.nodeIds[0]!;
    expect(Object.keys(reuseManager.getSnapshot().document.dataSources.connections)).toEqual([
      "existing-conn",
    ]);
    expect(reuseManager.getSnapshot().document.dataSources.bindings[reusedNodeId]).toEqual({
      nodeId: reusedNodeId,
      connectionId: "existing-conn",
      deviceId: "pump-99",
    });

    // Case 2: Target has same connection ID with different config -> allocates fresh ID + unique name
    const targetDivergedDoc = createBaseDocument();
    targetDivergedDoc.dataSources.connections["conn-1"] = createSampleConnection({
      id: "conn-1",
      name: "Plant API",
      baseUrl: "https://plant-b.example.com/api",
    });
    const divergedManager = new CommandManager(targetDivergedDoc);
    const divergedPaste = divergedManager.execute(
      createPasteNodesCommand({
        nodes: [sourceDoc.nodes[0]!],
        dataSources: clipboardDataSources,
        pasteCount: 0,
      }),
    );
    expect(divergedPaste.status).toBe("changed");
    if (divergedPaste.status !== "changed") return;
    const divergedNodeId = divergedPaste.output!.nodeIds[0]!;
    const finalConns = divergedManager.getSnapshot().document.dataSources.connections;
    expect(Object.keys(finalConns)).toHaveLength(2);
    const remappedBinding =
      divergedManager.getSnapshot().document.dataSources.bindings[divergedNodeId];
    expect(remappedBinding).toBeDefined();
    expect(remappedBinding?.connectionId).not.toBe("conn-1");
    expect(finalConns[remappedBinding!.connectionId]?.baseUrl).toBe(
      "https://plant-a.example.com/api",
    );
    expect(finalConns[remappedBinding!.connectionId]?.name).not.toBe("Plant API");
  });
});

describe("3D-aligned data-sources draft command builders", () => {
  it("builds validated commands or returns structured field-level problems", () => {
    const manager = new CommandManager(
      createBaseDocument([createDeviceNode("node-1"), createDeviceNode("node-unbound")]),
    );

    // Invalid draft returns structured problems
    const badSave = buildSaveDataConnectionCommand(manager.getSnapshot().document, {
      name: "",
      baseUrl: "https://user:pass@iot.example.com/api",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 0,
    });
    expect(badSave.ok).toBe(false);
    if (!badSave.ok) {
      expect(badSave.problems.map((p) => p.code)).toContain("name-required");
      expect(badSave.problems.map((p) => p.code)).toContain("base-url-credentials");
      expect(badSave.problems.map((p) => p.code)).toContain("timeout-invalid");
    }

    // Valid save -> execute
    const goodSave = buildSaveDataConnectionCommand(manager.getSnapshot().document, {
      id: "conn-main",
      name: "Main Plant",
      baseUrl: "https://iot.example.com",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
    });
    expect(goodSave.ok).toBe(true);
    if (!goodSave.ok) return;
    expect(manager.execute(goodSave.command).status).toBe("changed");

    // Save endpoints
    const saveList = buildSaveDataDeviceEndpointCommand(
      manager.getSnapshot().document,
      "conn-main",
      "deviceList",
      FULL_ENDPOINTS.deviceList,
    );
    expect(saveList.ok).toBe(true);
    if (saveList.ok) expect(manager.execute(saveList.command).status).toBe("changed");

    const saveRealtime = buildSaveDataDeviceEndpointCommand(
      manager.getSnapshot().document,
      "conn-main",
      "deviceRealtime",
      FULL_ENDPOINTS.deviceRealtime,
    );
    expect(saveRealtime.ok).toBe(true);
    if (saveRealtime.ok) expect(manager.execute(saveRealtime.command).status).toBe("changed");

    // Duplicate
    const dup = buildDuplicateDataConnectionCommand(manager.getSnapshot().document, "conn-main");
    expect(dup.ok).toBe(true);
    if (dup.ok) expect(manager.execute(dup.command).status).toBe("changed");

    // Bind node
    const bind = buildSaveNodeDeviceBindingCommand(manager.getSnapshot().document, {
      nodeId: "node-1",
      connectionId: "conn-main",
      deviceId: "pump-01",
    });
    expect(bind.ok).toBe(true);
    if (bind.ok) expect(manager.execute(bind.command).status).toBe("changed");

    // Delete in-use connection blocked by builder
    const blockedDelete = buildDeleteDataConnectionCommand(
      manager.getSnapshot().document,
      "conn-main",
    );
    expect(blockedDelete.ok).toBe(false);
    if (!blockedDelete.ok) {
      expect(blockedDelete.problems[0]?.code).toBe("connection-in-use");
    }

    // Delete binding then delete connection
    const unbind = buildDeleteNodeDeviceBindingCommand(manager.getSnapshot().document, "node-1");
    expect(unbind.ok).toBe(true);
    if (unbind.ok) expect(manager.execute(unbind.command).status).toBe("changed");

    const allowedDelete = buildDeleteDataConnectionCommand(
      manager.getSnapshot().document,
      "conn-main",
    );
    expect(allowedDelete.ok).toBe(true);
    if (allowedDelete.ok) expect(manager.execute(allowedDelete.command).status).toBe("changed");

    // Unbinding an unbound node returns binding-not-found
    const missingUnbind = buildDeleteNodeDeviceBindingCommand(
      manager.getSnapshot().document,
      "node-unbound",
    );
    expect(missingUnbind.ok).toBe(false);
    if (!missingUnbind.ok) {
      expect(missingUnbind.problems[0]?.code).toBe("binding-not-found");
    }
  });
});
