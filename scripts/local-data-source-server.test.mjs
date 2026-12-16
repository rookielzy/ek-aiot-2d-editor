import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_API_KEY,
  DEFAULT_BEARER_TOKEN,
  DEFAULT_HOST,
  DEFAULT_PORT,
  createLocalDataSourceServer,
  startLocalDataSourceServer,
} from "./local-data-source-server.mjs";

const FIXED_NOW = Date.parse("2026-12-15T08:00:00.000Z");
const ISO_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function isPlainRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validateEnumValues(input, validateValue) {
  if (!Array.isArray(input)) return null;
  const values = new Set();
  for (const entry of input) {
    if (
      !isPlainRecord(entry) ||
      !nonEmptyText(entry.desc) ||
      !validateValue(entry.value) ||
      values.has(entry.value)
    ) {
      return null;
    }
    values.add(entry.value);
  }
  return values;
}

/**
 * Mirrors 3D `validateDeviceEndpointResponse` invariants from `device-response.ts`,
 * returning `{ ok: true, count }` or `{ ok: false, path }` with exact JSONPath pointer.
 */
function validateDeviceEndpointResponse(kind, json) {
  if (!Array.isArray(json)) return { ok: false, path: "$" };

  const deviceIds = new Set();
  for (const [index, device] of json.entries()) {
    const path = `$[${index}]`;
    if (!isPlainRecord(device)) return { ok: false, path };
    if (!nonEmptyText(device.deviceId) || deviceIds.has(device.deviceId)) {
      return { ok: false, path: `${path}.deviceId` };
    }
    deviceIds.add(device.deviceId);

    if (kind === "deviceList") {
      if (!nonEmptyText(device.deviceName)) return { ok: false, path: `${path}.deviceName` };
      if (device.ext !== undefined && !isPlainRecord(device.ext)) {
        return { ok: false, path: `${path}.ext` };
      }
      if ("runningStatus" in device) {
        return { ok: false, path: `${path}.runningStatus` };
      }
      continue;
    }

    if (!Number.isInteger(device.runningStatus)) {
      return { ok: false, path: `${path}.runningStatus` };
    }
    const statusValues = validateEnumValues(device.runningStatusEnum, Number.isInteger);
    if (!statusValues?.has(device.runningStatus)) {
      return { ok: false, path: `${path}.runningStatusEnum` };
    }
    if (
      device.observedAt !== undefined &&
      (typeof device.observedAt !== "string" ||
        !ISO_UTC_REGEX.test(device.observedAt) ||
        Number.isNaN(Date.parse(device.observedAt)))
    ) {
      return { ok: false, path: `${path}.observedAt` };
    }
    if (!Array.isArray(device.data)) {
      return { ok: false, path: `${path}.data` };
    }

    const keys = new Set();
    for (const [fieldIndex, property] of device.data.entries()) {
      const fieldPath = `${path}.data[${fieldIndex}]`;
      if (!isPlainRecord(property)) return { ok: false, path: fieldPath };
      if (!nonEmptyText(property.key) || keys.has(property.key)) {
        return { ok: false, path: `${fieldPath}.key` };
      }
      keys.add(property.key);
      if (
        property.valueType !== "number" &&
        property.valueType !== "boolean" &&
        property.valueType !== "string"
      ) {
        return { ok: false, path: `${fieldPath}.valueType` };
      }
      const matchesType = (value) =>
        typeof value === property.valueType &&
        (property.valueType !== "number" || Number.isFinite(value));
      if (property.value !== null && !matchesType(property.value)) {
        return { ok: false, path: `${fieldPath}.value` };
      }
      if (!nonEmptyText(property.desc)) {
        return { ok: false, path: `${fieldPath}.desc` };
      }
      if (
        property.unit !== undefined &&
        (typeof property.unit !== "string" || property.valueType !== "number")
      ) {
        return { ok: false, path: `${fieldPath}.unit` };
      }
      if (
        property.valueEnum !== undefined &&
        !validateEnumValues(property.valueEnum, matchesType)
      ) {
        return { ok: false, path: `${fieldPath}.valueEnum` };
      }
      if (property.ext !== undefined && !isPlainRecord(property.ext)) {
        return { ok: false, path: `${fieldPath}.ext` };
      }
    }
  }

  return { ok: true, count: json.length };
}

function assertCorsHeaders(response) {
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("access-control-allow-methods"), "GET, POST, OPTIONS");
  assert.equal(
    response.headers.get("access-control-allow-headers"),
    "Content-Type, Authorization, X-API-Key",
  );
}

async function startTestServer(t, options = {}) {
  const started = await startLocalDataSourceServer({
    host: "127.0.0.1",
    port: 0,
    now: () => FIXED_NOW,
    slowDelayMs: 60,
    ...options,
  });
  t.after(() => started.close());
  return started;
}

test("exports expected default host and port constants", () => {
  assert.equal(DEFAULT_HOST, "127.0.0.1");
  assert.equal(DEFAULT_PORT, 4310);
});

test("handles CORS preflight OPTIONS requests without auth or scenario failures", async (t) => {
  const { baseUrl } = await startTestServer(t);

  for (const path of [
    "/api/devices",
    "/api/devices/realtime?scenario=auth-required",
    "/api/query?scenario=http-500",
  ]) {
    const response = await fetch(`${baseUrl}${path}`, { method: "OPTIONS" });
    assert.equal(response.status, 204);
    assertCorsHeaders(response);
    assert.equal(await response.text(), "");
  }
});

test("GET /health returns service metadata and CORS headers", async (t) => {
  const { baseUrl } = await startTestServer(t);

  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assertCorsHeaders(response);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-type") ?? "", /application\/json/i);

  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.status, "ok");
  assert.equal(payload.service, "local-data-source-server");
  assert.ok(Array.isArray(payload.endpoints));
  assert.ok(Array.isArray(payload.scenarios));
});

test("GET /api/devices satisfies exact 3D deviceList contract with no runningStatus", async (t) => {
  const { baseUrl } = await startTestServer(t);

  const response = await fetch(`${baseUrl}/api/devices`);
  assert.equal(response.status, 200);
  assertCorsHeaders(response);

  const payload = await response.json();
  assert.deepEqual(validateDeviceEndpointResponse("deviceList", payload), { ok: true, count: 3 });
  assert.deepEqual(
    payload.map((item) => item.deviceId),
    ["pump-1", "pump-2", "chiller-1"],
  );
  for (const item of payload) {
    assert.equal("runningStatus" in item, false);
  }
  assert.deepEqual(payload[0].ext, { location: "North Pump Room" });
  assert.equal("ext" in payload[1], false);

  const filteredResponse = await fetch(`${baseUrl}/api/devices?deviceId=pump-2`);
  assert.equal(filteredResponse.status, 200);
  const filteredPayload = await filteredResponse.json();
  assert.deepEqual(validateDeviceEndpointResponse("deviceList", filteredPayload), {
    ok: true,
    count: 1,
  });
  assert.equal(filteredPayload[0].deviceId, "pump-2");
});

test("GET /api/devices/realtime satisfies exact 3D deviceRealtime contract and supports live vs deterministic mode", async (t) => {
  const liveServer = await startTestServer(t, { deterministic: false });
  const firstRes = await fetch(`${liveServer.baseUrl}/api/devices/realtime`);
  const secondRes = await fetch(`${liveServer.baseUrl}/api/devices/realtime`);
  assert.equal(firstRes.status, 200);
  assert.equal(secondRes.status, 200);
  assertCorsHeaders(firstRes);

  const first = await firstRes.json();
  const second = await secondRes.json();
  assert.deepEqual(validateDeviceEndpointResponse("deviceRealtime", first), { ok: true, count: 3 });
  assert.deepEqual(validateDeviceEndpointResponse("deviceRealtime", second), {
    ok: true,
    count: 3,
  });

  const pump1First = first.find((d) => d.deviceId === "pump-1");
  const pump1Second = second.find((d) => d.deviceId === "pump-1");
  const pump2First = first.find((d) => d.deviceId === "pump-2");
  assert.ok(pump1First && pump1Second && pump2First);

  // Verify observedAt timestamps (online = now, offline = now - 15m)
  assert.equal(pump1First.observedAt, "2026-12-15T08:00:00.000Z");
  assert.equal(pump2First.observedAt, "2026-12-15T07:45:00.000Z");

  // Verify unit is strictly only present on number fields and null boolean value is preserved
  for (const device of first) {
    for (const field of device.data) {
      if (field.valueType === "number") {
        assert.equal(typeof field.unit, "string");
      } else {
        assert.equal("unit" in field, false);
      }
    }
  }
  const pump2Power = pump2First.data.find((f) => f.key === "power");
  assert.equal(pump2Power?.value, null);

  // Live mode subtly varies running device numeric readings across calls
  const temp1 = pump1First.data.find((f) => f.key === "temperature")?.value;
  const temp2 = pump1Second.data.find((f) => f.key === "temperature")?.value;
  assert.notEqual(temp1, temp2);

  // Deterministic mode returns exact identical payloads across repeated calls
  const deterministicServer = await startTestServer(t, { deterministic: true });
  const detFirst = await (
    await fetch(`${deterministicServer.baseUrl}/api/devices/realtime`)
  ).json();
  const detSecond = await (
    await fetch(`${deterministicServer.baseUrl}/api/devices/realtime`)
  ).json();
  assert.deepEqual(validateDeviceEndpointResponse("deviceRealtime", detFirst), {
    ok: true,
    count: 3,
  });
  assert.deepEqual(detFirst, detSecond);
  assert.equal(detFirst[0].data.find((f) => f.key === "temperature")?.value, 26.4);
});

test("GET /api/devices/:id returns single device detail or 404", async (t) => {
  const { baseUrl } = await startTestServer(t, { deterministic: true });

  const foundResponse = await fetch(`${baseUrl}/api/devices/pump-1`);
  assert.equal(foundResponse.status, 200);
  assertCorsHeaders(foundResponse);
  const device = await foundResponse.json();
  assert.equal(device.deviceId, "pump-1");
  assert.equal(device.deviceName, "Pump 1");
  assert.equal(device.runningStatus, 42);
  assert.equal(device.observedAt, "2026-12-15T08:00:00.000Z");
  assert.deepEqual(validateDeviceEndpointResponse("deviceRealtime", [device]), {
    ok: true,
    count: 1,
  });

  const missingResponse = await fetch(`${baseUrl}/api/devices/nonexistent-device`);
  assert.equal(missingResponse.status, 404);
  assertCorsHeaders(missingResponse);
  const missing = await missingResponse.json();
  assert.equal(missing.error, "device-not-found");
});

test("POST /api/query supports deviceList, deviceRealtime, filtering, and validates JSON input", async (t) => {
  const { baseUrl } = await startTestServer(t, { deterministic: true });

  // Empty body defaults to full deviceRealtime array
  const defaultRes = await fetch(`${baseUrl}/api/query`, { method: "POST" });
  assert.equal(defaultRes.status, 200);
  assertCorsHeaders(defaultRes);
  const defaultPayload = await defaultRes.json();
  assert.deepEqual(validateDeviceEndpointResponse("deviceRealtime", defaultPayload), {
    ok: true,
    count: 3,
  });

  // Explicit deviceList with deviceId filter
  const listRes = await fetch(`${baseUrl}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: "deviceList", deviceId: "chiller-1" }),
  });
  assert.equal(listRes.status, 200);
  const listPayload = await listRes.json();
  assert.deepEqual(validateDeviceEndpointResponse("deviceList", listPayload), {
    ok: true,
    count: 1,
  });
  assert.equal(listPayload[0].deviceId, "chiller-1");

  // Explicit deviceRealtime with deviceIds array filter
  const realtimeRes = await fetch(`${baseUrl}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: "deviceRealtime", deviceIds: ["pump-1", "pump-2"] }),
  });
  assert.equal(realtimeRes.status, 200);
  const realtimePayload = await realtimeRes.json();
  assert.deepEqual(validateDeviceEndpointResponse("deviceRealtime", realtimePayload), {
    ok: true,
    count: 2,
  });
  assert.deepEqual(
    realtimePayload.map((item) => item.deviceId),
    ["pump-1", "pump-2"],
  );

  // Invalid JSON syntax
  const badJsonRes = await fetch(`${baseUrl}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not-valid-json",
  });
  assert.equal(badJsonRes.status, 400);
  assert.equal((await badJsonRes.json()).error, "invalid-json");

  // Non-object JSON body
  const arrayBodyRes = await fetch(`${baseUrl}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(["pump-1"]),
  });
  assert.equal(arrayBodyRes.status, 400);
  assert.equal((await arrayBodyRes.json()).error, "invalid-json-body");

  // Invalid endpoint name
  const badEndpointRes = await fetch(`${baseUrl}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: "unknownKind" }),
  });
  assert.equal(badEndpointRes.status, 400);
  assert.equal((await badEndpointRes.json()).error, "invalid-endpoint");
});

test("supports ?scenario=slow, http-500, auth-required, empty, missing-field, and business-error", async (t) => {
  const { baseUrl } = await startTestServer(t, { deterministic: true, slowDelayMs: 60 });

  // 1. slow
  const slowStart = performance.now();
  const slowRes = await fetch(`${baseUrl}/api/devices?scenario=slow`);
  const elapsedMs = performance.now() - slowStart;
  assert.equal(slowRes.status, 200);
  assert.ok(elapsedMs >= 45, `expected slow scenario delay >= 45ms, got ${elapsedMs}ms`);
  assert.deepEqual(validateDeviceEndpointResponse("deviceList", await slowRes.json()), {
    ok: true,
    count: 3,
  });

  // 2. http-500
  const err500Res = await fetch(`${baseUrl}/api/devices/realtime?scenario=http-500`);
  assert.equal(err500Res.status, 500);
  assertCorsHeaders(err500Res);
  assert.equal((await err500Res.json()).error, "simulated-server-error");

  // 3. auth-required (missing / invalid / valid X-API-Key / valid Bearer)
  const noAuthRes = await fetch(`${baseUrl}/api/devices?scenario=auth-required`);
  assert.equal(noAuthRes.status, 401);
  assertCorsHeaders(noAuthRes);
  assert.equal((await noAuthRes.json()).error, "unauthorized");

  const badApiKeyRes = await fetch(`${baseUrl}/api/devices?scenario=auth-required`, {
    headers: { "X-API-Key": "wrong-key" },
  });
  assert.equal(badApiKeyRes.status, 401);

  const badBearerRes = await fetch(`${baseUrl}/api/devices?scenario=auth-required`, {
    headers: { Authorization: "Bearer wrong-token" },
  });
  assert.equal(badBearerRes.status, 401);

  const validApiKeyRes = await fetch(`${baseUrl}/api/devices?scenario=auth-required`, {
    headers: { "X-API-Key": DEFAULT_API_KEY },
  });
  assert.equal(validApiKeyRes.status, 200);
  assert.deepEqual(validateDeviceEndpointResponse("deviceList", await validApiKeyRes.json()), {
    ok: true,
    count: 3,
  });

  const validBearerRes = await fetch(`${baseUrl}/api/devices/realtime?scenario=auth-required`, {
    headers: { Authorization: `Bearer ${DEFAULT_BEARER_TOKEN}` },
  });
  assert.equal(validBearerRes.status, 200);
  assert.deepEqual(validateDeviceEndpointResponse("deviceRealtime", await validBearerRes.json()), {
    ok: true,
    count: 3,
  });

  // 4. empty
  for (const [path, init, kind] of [
    ["/api/devices?scenario=empty", { method: "GET" }, "deviceList"],
    ["/api/devices/realtime?scenario=empty", { method: "GET" }, "deviceRealtime"],
    [
      "/api/query?scenario=empty",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: "deviceRealtime" }),
      },
      "deviceRealtime",
    ],
  ]) {
    const emptyRes = await fetch(`${baseUrl}${path}`, init);
    assert.equal(emptyRes.status, 200);
    const emptyPayload = await emptyRes.json();
    assert.deepEqual(emptyPayload, []);
    assert.deepEqual(validateDeviceEndpointResponse(kind, emptyPayload), { ok: true, count: 0 });
  }

  // 5. missing-field (produces exact 3D validator error pointers)
  const invalidListRes = await fetch(`${baseUrl}/api/devices?scenario=missing-field`);
  assert.equal(invalidListRes.status, 200);
  assert.deepEqual(validateDeviceEndpointResponse("deviceList", await invalidListRes.json()), {
    ok: false,
    path: "$[0].deviceName",
  });

  const invalidRealtimeRes = await fetch(`${baseUrl}/api/devices/realtime?scenario=missing-field`);
  assert.equal(invalidRealtimeRes.status, 200);
  assert.deepEqual(
    validateDeviceEndpointResponse("deviceRealtime", await invalidRealtimeRes.json()),
    {
      ok: false,
      path: "$[0].data",
    },
  );

  const invalidPostListRes = await fetch(`${baseUrl}/api/query?scenario=missing-field`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: "deviceList" }),
  });
  assert.equal(invalidPostListRes.status, 200);
  assert.deepEqual(validateDeviceEndpointResponse("deviceList", await invalidPostListRes.json()), {
    ok: false,
    path: "$[0].deviceName",
  });

  // 6. business-error (HTTP 422 JSON error)
  for (const [path, init] of [
    ["/api/devices?scenario=business-error", { method: "GET" }],
    ["/api/devices/realtime?scenario=business-error", { method: "GET" }],
    ["/api/devices/pump-1?scenario=business-error", { method: "GET" }],
    [
      "/api/query?scenario=business-error",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: "deviceRealtime" }),
      },
    ],
  ]) {
    const bizErrRes = await fetch(`${baseUrl}${path}`, init);
    assert.equal(bizErrRes.status, 422);
    assertCorsHeaders(bizErrRes);
    const body = await bizErrRes.json();
    assert.equal(body.error, "simulated-business-error");
    assert.equal(body.code, "BUSINESS_RULE_VIOLATION");
  }
});

test("returns 404 for unknown routes and 405 for unsupported methods", async (t) => {
  const { baseUrl } = await startTestServer(t);

  const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(notFoundRes.status, 404);
  assertCorsHeaders(notFoundRes);
  assert.equal((await notFoundRes.json()).error, "route-not-found");

  const wrongMethodDevices = await fetch(`${baseUrl}/api/devices`, { method: "POST" });
  assert.equal(wrongMethodDevices.status, 405);
  assert.equal(wrongMethodDevices.headers.get("allow"), "GET, OPTIONS");

  const wrongMethodQuery = await fetch(`${baseUrl}/api/query`, { method: "GET" });
  assert.equal(wrongMethodQuery.status, 405);
  assert.equal(wrongMethodQuery.headers.get("allow"), "POST, OPTIONS");
});

test("createLocalDataSourceServer can be mounted directly on ephemeral port 0", async (t) => {
  const server = createLocalDataSourceServer({ deterministic: true });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(
    () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const response = await fetch(`http://127.0.0.1:${address.port}/health`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
});

test("CLI entrypoint starts with HOST/PORT env vars and shuts down on SIGTERM", async (t) => {
  const scriptPath = fileURLToPath(new URL("./local-data-source-server.mjs", import.meta.url));
  const child = spawn(process.execPath, [scriptPath], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => {
    if (child.exitCode === null && !child.killed) {
      child.kill("SIGKILL");
    }
  });

  const baseUrl = await new Promise((resolveUrl, rejectUrl) => {
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      rejectUrl(new Error(`Timed out waiting for server startup. stderr=${stderr}`));
    }, 5000);

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      const match = stdout.match(/listening at (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timer);
        resolveUrl(match[1]);
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      rejectUrl(new Error(`Server exited early with code ${code}: ${stderr}`));
    });
  });

  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  assert.equal((await healthRes.json()).service, "local-data-source-server");

  const exitCode = await new Promise((resolveExit) => {
    child.once("exit", (code) => resolveExit(code));
    child.kill("SIGTERM");
  });
  assert.equal(exitCode, 0);
});
