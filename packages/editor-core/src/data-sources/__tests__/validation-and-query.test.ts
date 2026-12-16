import { describe, expect, it } from "vitest";

import {
  DATA_QUERY_PROBLEM_MESSAGE_KEYS,
  DATA_QUERY_RUN_STATUS_MESSAGE_KEYS,
  DEFAULT_API_KEY_HEADER_NAME,
  DEFAULT_DATA_CONNECTION_TIMEOUT_MS,
  PARAMETER_TYPE_MESSAGE_KEYS,
  buildDataConfigProblems,
  buildDataConnectionReferenceModel,
  buildDataQueryRequest,
  buildDataSourcesWorkspaceModel,
  classifyDataConfigProblems,
  collectQueryOverrides,
  countDataConnectionReferences,
  createDataConnectionId,
  createEmptyDataSources,
  createQueryParameterForm,
  createUniqueDataConnectionName,
  dataQueryProblemMessageValues,
  filterDataConnectionItems,
  findBoundNodeIdsByDevice,
  findDataHeaderName,
  getNodeDeviceBinding,
  isBindableDeviceNode,
  isDataConfigProblemCode,
  isDataConnectionNameTaken,
  isValidDataHeaderName,
  listNodeDeviceBindings,
  parseParameterText,
  queryParameterFormsFromDrafts,
  reservedDataHeaderNames,
  resolveDataParameterLocations,
  resolveDataQueryParameters,
  toQueryParameterDrafts,
  validateDataConnectionDraft,
  validateDataDeviceEndpointRequest,
  validateDataHeaders,
  validateDataSources,
  validateNodeDeviceBindingInput,
  type DataConnection,
  type DataQueryProblemCode,
  type DataReferenceIssue,
  type EditorDataSources,
} from "../index";
import type { NodeInstance } from "../../types/schema";

function buildNode(id: string, type = "rect"): NodeInstance {
  return {
    id,
    type,
    name: `Node ${id}`,
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#000000",
      strokeWidth: 1,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildConnection(overrides: Partial<DataConnection> = {}): DataConnection {
  return {
    id: "conn-1",
    name: "Plant Telemetry",
    baseUrl: "https://iot.example.com/v1",
    auth: { kind: "none" },
    headers: { "X-Tenant": "factory-1" },
    timeoutMs: DEFAULT_DATA_CONNECTION_TIMEOUT_MS,
    deviceEndpoints: {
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
    },
    ...overrides,
  };
}

describe("data source validation, headers & defaults", () => {
  it("normalizes names and generates unique connection IDs and names", () => {
    const empty = createEmptyDataSources();
    expect(empty).toEqual({ connections: {}, bindings: {} });

    const id1 = createDataConnectionId();
    const id2 = createDataConnectionId({ [id1]: buildConnection({ id: id1 }) });
    expect(id1).toMatch(/^connection-/);
    expect(id2).not.toBe(id1);

    expect(isDataConnectionNameTaken([{ id: "c1", name: "Plant API" }], "  plant api  ")).toBe(
      true,
    );
    expect(
      isDataConnectionNameTaken([{ id: "c1", name: "Plant API" }], "plant api", {
        connectionId: "c1",
      }),
    ).toBe(false);
    expect(createUniqueDataConnectionName(["Plant", "Plant 2"], "Plant")).toBe("Plant 3");
  });

  it("validates headers and blocks reserved authentication headers and control chars", () => {
    expect(isValidDataHeaderName("X-Custom-Header")).toBe(true);
    expect(isValidDataHeaderName("Bad Header")).toBe(false);
    expect(findDataHeaderName({ "Content-Type": "application/json" }, "content-type")).toBe(
      "Content-Type",
    );

    const reserved = reservedDataHeaderNames({
      kind: "api-key",
      credentialRef: "cred-1",
      headerName: DEFAULT_API_KEY_HEADER_NAME,
    });
    expect(reserved.has("authorization")).toBe(true);
    expect(reserved.has("x-api-key")).toBe(true);

    const bad = validateDataHeaders(
      {
        Authorization: "Bearer leak",
        "x-api-key": "secret",
        "X-Good": "ok",
        "X-Evil": "line1\r\nline2",
        __proto__: "pollute",
      },
      { reserved },
    );
    expect(bad.headers).toBeNull();
    expect(bad.problems.map((p) => p.code)).toContain("reserved");
    expect(bad.problems.map((p) => p.code)).toContain("invalid");
  });

  it.each([
    ["blank name", { name: "   " }, "name-required"],
    ["duplicate name", { name: "Existing" }, "name-duplicate"],
    ["missing baseUrl", { baseUrl: "" }, "base-url-required"],
    ["non-http baseUrl", { baseUrl: "ftp://example.com" }, "base-url-invalid"],
    ["embedded creds", { baseUrl: "https://user:pass@example.com" }, "base-url-credentials"],
    ["query string", { baseUrl: "https://example.com/api?foo=1" }, "base-url-query"],
    ["fragment", { baseUrl: "https://example.com/api#hash" }, "base-url-query"],
    ["whitespace in url", { baseUrl: "https://example.com/my api" }, "base-url-invalid"],
    ["zero timeout", { timeoutMs: 0 }, "timeout-invalid"],
    ["fractional timeout", { timeoutMs: 10.5 }, "timeout-invalid"],
    [
      "bearer missing ref",
      { auth: { kind: "bearer" as const, credentialRef: " " } },
      "credential-required",
    ],
    [
      "api-key reserved header",
      {
        auth: {
          kind: "api-key" as const,
          credentialRef: "k1",
          headerName: "Authorization",
        },
      },
      "header-reserved",
    ],
    [
      "api-key __proto__ header",
      {
        auth: {
          kind: "api-key" as const,
          credentialRef: "k1",
          headerName: "__proto__",
        },
      },
      "auth-invalid",
    ],
    [
      "api-key constructor header (case-insensitive)",
      {
        auth: {
          kind: "api-key" as const,
          credentialRef: "k1",
          headerName: "Constructor",
        },
      },
      "auth-invalid",
    ],
    [
      "api-key prototype header",
      {
        auth: {
          kind: "api-key" as const,
          credentialRef: "k1",
          headerName: "prototype",
        },
      },
      "auth-invalid",
    ],
    ["reserved public header", { headers: { Cookie: "a=b" } }, "header-reserved"],
  ])("rejects connection draft with %s", (_label, patch, expectedCode) => {
    const snapshot = {
      dataSources: {
        connections: { existing: buildConnection({ id: "existing", name: "Existing" }) },
        bindings: {},
      },
    };
    const draft = {
      name: "New Source",
      baseUrl: "https://iot.example.com/api/",
      auth: { kind: "none" as const },
      headers: {},
      timeoutMs: 10_000,
      ...patch,
    };
    const result = validateDataConnectionDraft(snapshot, draft);
    expect(result.ok).toBe(false);
    expect(result.problems.some((problem) => problem.code === expectedCode)).toBe(true);
  });

  it("strips trailing slashes on baseUrl and preserves existing endpoints when updating", () => {
    const existing = buildConnection();
    const result = validateDataConnectionDraft(
      { dataSources: { connections: { "conn-1": existing }, bindings: {} } },
      {
        name: "  Plant Telemetry  ",
        baseUrl: "https://iot.example.com/v1///",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000,
      },
      { connectionId: "conn-1" },
    );
    expect(result.ok).toBe(true);
    expect(result.value?.baseUrl).toBe("https://iot.example.com/v1");
    expect(result.value?.deviceEndpoints).toEqual(existing.deviceEndpoints);
  });

  it("validates snapshot dataSources and reports dangling references separately", () => {
    const conn = buildConnection({ deviceEndpoints: undefined });
    const errors: string[] = [];
    const dangling: DataReferenceIssue[] = [];
    validateDataSources(
      {
        connections: { "conn-1": conn },
        bindings: {
          "n-1": { nodeId: "n-1", connectionId: "conn-1", deviceId: "dev-1" },
          "n-2": { nodeId: "n-2", connectionId: "conn-missing", deviceId: "dev-2" },
          "pipe-1": { nodeId: "pipe-1", connectionId: "conn-1", deviceId: "dev-3" },
        },
      },
      [buildNode("n-1", "rect"), buildNode("n-2", "rect"), buildNode("pipe-1", "pipe_path")],
      errors,
      dangling,
    );
    expect(dangling.map((d) => d.code)).toEqual([
      "connection-endpoints-incomplete",
      "connection-missing",
      "connection-endpoints-incomplete",
      "target-not-model",
    ]);
  });

  it("rejects POST endpoints without readOnly: true", () => {
    const conn = buildConnection();
    const invalid = validateDataDeviceEndpointRequest(
      { method: "POST", readOnly: false, path: "/query", parameters: [] },
      conn,
    );
    expect(invalid.ok).toBe(false);

    const valid = validateDataDeviceEndpointRequest(
      {
        method: "POST",
        readOnly: true,
        path: "/query/{tenant}",
        parameters: [
          { name: "tenant", type: "string", defaultValue: "plant-a" },
          { name: "limit", type: "number", defaultValue: 0 },
        ],
      },
      conn,
    );
    expect(valid.ok).toBe(true);
  });
});

describe("buildDataQueryRequest SSRF, path traversal & parameter resolution", () => {
  const snapshot = {
    dataSources: {
      connections: {
        "conn-1": buildConnection({
          baseUrl: "https://iot.example.com/tenant-a",
          auth: { kind: "api-key", credentialRef: "k1", headerName: "X-API-Key" },
          headers: { "X-Env": "prod" },
        }),
      },
      bindings: {},
    },
  };

  it("resolves path, query, and POST body parameters with falsy defaults preserved", () => {
    const getResult = buildDataQueryRequest(snapshot, {
      connectionId: "conn-1",
      method: "GET",
      readOnly: true,
      path: "/sites/{site}/devices",
      parameters: [
        { name: "site", type: "string", defaultValue: "north-1" },
        { name: "page", type: "number", defaultValue: 0 },
        { name: "active", type: "boolean", defaultValue: false },
      ],
    });
    expect(getResult.ok).toBe(true);
    if (!getResult.ok) return;
    expect(getResult.summary.url).toBe(
      "https://iot.example.com/tenant-a/sites/north-1/devices?page=0&active=false",
    );
    expect(getResult.summary.body).toBeNull();
    expect(getResult.summary.auth).toEqual({
      kind: "api-key",
      credentialRef: "k1",
      headerName: "X-API-Key",
    });

    const postResult = buildDataQueryRequest(
      snapshot,
      {
        connectionId: "conn-1",
        method: "POST",
        readOnly: true,
        path: "/sites/{site}/query",
        parameters: [
          { name: "site", type: "string", defaultValue: "north-1" },
          { name: "includeOffline", type: "boolean", defaultValue: false },
          { name: "filter", type: "string", defaultValue: "", location: "query" },
        ],
      },
      { overrides: { includeOffline: true } },
    );
    expect(postResult.ok).toBe(true);
    if (!postResult.ok) return;
    expect(postResult.summary.url).toBe(
      "https://iot.example.com/tenant-a/sites/north-1/query?filter=",
    );
    expect(postResult.summary.body).toEqual({ includeOffline: true });
    expect(postResult.summary.headers["Content-Type"]).toBe("application/json");
  });

  it.each([
    ["empty path", "", "path-required"],
    ["absolute URL", "https://evil.example.com/steal", "path-absolute"],
    ["protocol-relative", "//evil.example.com/steal", "path-protocol-relative"],
    ["dot-dot traversal", "/../admin", "path-traversal"],
    ["encoded traversal", "/%2e%2e/admin", "path-traversal"],
    ["embedded query", "/devices?secret=1", "path-invalid"],
    ["embedded fragment", "/devices#frag", "path-invalid"],
    ["backslash", "/devices\\admin", "path-invalid"],
    ["bad percent encoding", "/devices/%ZZ", "path-invalid"],
    ["missing path param", "/devices/{unknown}", "path-parameter-missing"],
  ])("blocks unsafe path: %s", (_label, path, expectedCode) => {
    const result = buildDataQueryRequest(snapshot, {
      connectionId: "conn-1",
      method: "GET",
      readOnly: true,
      path,
      parameters: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems[0]?.code).toBe(expectedCode);
  });

  it("blocks path traversal injected through parameter value and invalid parameter locations", () => {
    const traversalParam = buildDataQueryRequest(
      snapshot,
      {
        connectionId: "conn-1",
        method: "GET",
        readOnly: true,
        path: "/devices/{id}",
        parameters: [{ name: "id", type: "string" }],
      },
      { overrides: { id: ".." } },
    );
    expect(traversalParam.ok).toBe(false);
    if (!traversalParam.ok) expect(traversalParam.problems[0]?.code).toBe("path-traversal");

    const bodyOnGet = resolveDataParameterLocations(
      [{ name: "q", type: "string", location: "body" }],
      "GET",
      "/devices",
      "conn-1",
    );
    expect(bodyOnGet.ok).toBe(false);
    expect(bodyOnGet.problems[0]?.code).toBe("parameter-location-invalid");

    const missingValue = resolveDataQueryParameters([{ name: "id", type: "number" }], {}, "conn-1");
    expect(missingValue.ok).toBe(false);
    expect(missingValue.problems[0]?.code).toBe("parameter-missing");
  });

  it("converts query parameter form rows round-trip", () => {
    const row = createQueryParameterForm();
    row.name = "limit";
    row.type = "number";
    row.defaultText = "20";
    row.override = true;
    row.overrideText = "50";

    const drafts = toQueryParameterDrafts([row]);
    expect(drafts).toEqual([{ name: "limit", type: "number", location: "auto", defaultValue: 20 }]);
    expect(collectQueryOverrides([row])).toEqual({ limit: 50 });
    expect(queryParameterFormsFromDrafts(drafts)[0]).toMatchObject({
      name: "limit",
      type: "number",
      useDefault: true,
      defaultText: "20",
    });
    expect(Number.isNaN(parseParameterText("number", " "))).toBe(true);
    expect(parseParameterText("boolean", "true")).toBe(true);
    expect(parseParameterText("boolean", "false")).toBe(false);
  });
});

describe("workspace, references, config problems & message keys", () => {
  it("computes workspace model, filters, reference model, and config restore outcomes", () => {
    const readyConn = buildConnection({
      id: "conn-ready",
      name: "Alpha Plant",
      auth: { kind: "bearer", credentialRef: "cred-alpha" },
    });
    const incompleteConn = buildConnection({
      id: "conn-incomplete",
      name: "Beta Plant",
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      },
    });
    const dataSources: EditorDataSources = {
      connections: { "conn-ready": readyConn, "conn-incomplete": incompleteConn },
      bindings: {
        "n-1": { nodeId: "n-1", connectionId: "conn-ready", deviceId: "pump-1" },
        "n-2": { nodeId: "n-2", connectionId: "conn-incomplete", deviceId: "pump-2" },
        "n-3": { nodeId: "n-3", connectionId: "conn-gone", deviceId: "pump-3" },
      },
    };
    const nodes = [
      buildNode("n-1", "rect"),
      buildNode("n-2", "rect"),
      buildNode("n-3", "pipe_path"),
    ];
    const snapshot = { dataSources, nodes };

    const workspace = buildDataSourcesWorkspaceModel(snapshot, {
      credentials: [{ ref: "cred-alpha", label: "Alpha Token", available: false }],
    });
    expect(workspace.totalCount).toBe(2);
    expect(workspace.referencedCount).toBe(2);
    expect(workspace.missingCredentialCount).toBe(1);
    expect(filterDataConnectionItems(workspace.connections, { query: "alpha" })).toHaveLength(1);
    expect(countDataConnectionReferences(dataSources, "conn-ready")).toEqual({
      bindingCount: 1,
      dataDisplayCount: 0,
    });

    expect(getNodeDeviceBinding(snapshot, "n-1")?.deviceId).toBe("pump-1");
    expect(listNodeDeviceBindings(snapshot).map((b) => b.nodeId)).toEqual(["n-1", "n-2", "n-3"]);
    expect(findBoundNodeIdsByDevice(snapshot, "conn-ready", "pump-1")).toEqual(["n-1"]);
    expect(buildDataConnectionReferenceModel(snapshot, "conn-ready").bindings).toEqual([
      {
        nodeId: "n-1",
        nodeName: "Node n-1",
        nodeType: "rect",
        connectionId: "conn-ready",
        deviceId: "pump-1",
      },
    ]);

    expect(isBindableDeviceNode(nodes[0])).toBe(true);
    expect(isBindableDeviceNode(nodes[2])).toBe(false);
    expect(
      validateNodeDeviceBindingInput(snapshot, {
        nodeId: "n-3",
        connectionId: "conn-ready",
        deviceId: "pump-1",
      }).problems[0]?.code,
    ).toBe("target-unsupported");

    const problems = buildDataConfigProblems(snapshot);
    expect(problems.map((p) => p.code)).toEqual([
      "config-connection-endpoints-incomplete",
      "config-connection-missing",
      "config-target-not-model",
    ]);
    expect(isDataConfigProblemCode("config-connection-missing")).toBe(true);
    expect(isDataConfigProblemCode("unknown")).toBe(false);

    const errorOutcome = classifyDataConfigProblems(snapshot, []);
    expect(errorOutcome.kind).toBe("config-error");
    expect(errorOutcome.missingCredentialCount).toBe(1);

    const reconnectOutcome = classifyDataConfigProblems(
      { dataSources: { connections: { "conn-ready": readyConn }, bindings: {} }, nodes: [] },
      [],
    );
    expect(reconnectOutcome.kind).toBe("reconnect");
    expect(reconnectOutcome.missingCredentialCount).toBe(1);

    const cleanOutcome = classifyDataConfigProblems(
      { dataSources: { connections: { "conn-ready": readyConn }, bindings: {} }, nodes: [] },
      [{ ref: "cred-alpha", label: "Alpha Token", available: true }],
    );
    expect(cleanOutcome.kind).toBe("none");

    const sampleCode: DataQueryProblemCode = "response-device-contract";
    expect(DATA_QUERY_PROBLEM_MESSAGE_KEYS[sampleCode]).toBe(
      "dataSources.request.problem.deviceContract",
    );
    expect(DATA_QUERY_RUN_STATUS_MESSAGE_KEYS.success).toBe("dataSources.request.status.success");
    expect(PARAMETER_TYPE_MESSAGE_KEYS.boolean).toBe("dataSources.request.type.boolean");
    expect(
      dataQueryProblemMessageValues({
        code: "response-device-contract",
        field: "response",
        connectionId: "conn-1",
        responsePath: "$[0].data",
        message: "bad",
      }),
    ).toMatchObject({ path: "$[0].data", detail: "bad" });
  });
});
