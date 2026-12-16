import http from "node:http";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 4310;
export const DEFAULT_API_KEY = "local-fixture-key";
export const DEFAULT_BEARER_TOKEN = "local-fixture-token";
export const DEFAULT_SLOW_DELAY_MS = 1500;

const MAX_BODY_BYTES = 1_048_576;
const OFFLINE_AGE_MS = 15 * 60_000;

const PUMP_RUNNING_STATUS_ENUM = Object.freeze([
  Object.freeze({ value: 17, desc: "离线" }),
  Object.freeze({ value: 42, desc: "运行中" }),
]);

const CHILLER_RUNNING_STATUS_ENUM = Object.freeze([
  Object.freeze({ value: 17, desc: "离线" }),
  Object.freeze({ value: 42, desc: "运行中" }),
  Object.freeze({ value: 99, desc: "告警" }),
]);

const POWER_VALUE_ENUM = Object.freeze([
  Object.freeze({ value: true, desc: "开启" }),
  Object.freeze({ value: false, desc: "关闭" }),
]);

const MODE_VALUE_ENUM = Object.freeze([
  Object.freeze({ value: "auto", desc: "自动" }),
  Object.freeze({ value: "manual", desc: "手动" }),
]);

const ALARM_LEVEL_VALUE_ENUM = Object.freeze([
  Object.freeze({ value: "normal", desc: "正常" }),
  Object.freeze({ value: "warning", desc: "预警" }),
  Object.freeze({ value: "critical", desc: "严重" }),
]);

const SEED_DEVICES = Object.freeze([
  Object.freeze({
    deviceId: "pump-1",
    deviceName: "Pump 1",
    ext: Object.freeze({ location: "North Pump Room" }),
    running: true,
    runningStatus: 42,
    runningStatusEnum: PUMP_RUNNING_STATUS_ENUM,
    points: Object.freeze([
      Object.freeze({
        key: "temperature",
        valueType: "number",
        baseValue: 26.4,
        amplitude: 0.4,
        digits: 1,
        desc: "温度",
        unit: "°C",
        ext: Object.freeze({ sensorChannel: "T1" }),
      }),
      Object.freeze({
        key: "pressure",
        valueType: "number",
        baseValue: 0.42,
        amplitude: 0.03,
        digits: 2,
        minValue: 0,
        desc: "压力",
        unit: "MPa",
      }),
      Object.freeze({
        key: "power",
        valueType: "boolean",
        baseValue: true,
        desc: "开关状态",
        valueEnum: POWER_VALUE_ENUM,
      }),
      Object.freeze({
        key: "mode",
        valueType: "string",
        baseValue: "auto",
        desc: "工作模式",
        valueEnum: MODE_VALUE_ENUM,
      }),
    ]),
  }),
  Object.freeze({
    deviceId: "pump-2",
    deviceName: "Pump 2",
    running: false,
    runningStatus: 17,
    runningStatusEnum: PUMP_RUNNING_STATUS_ENUM,
    points: Object.freeze([
      Object.freeze({
        key: "temperature",
        valueType: "number",
        baseValue: 24.8,
        amplitude: 0,
        digits: 1,
        desc: "温度",
        unit: "°C",
      }),
      Object.freeze({
        key: "pressure",
        valueType: "number",
        baseValue: 0,
        amplitude: 0,
        digits: 2,
        minValue: 0,
        desc: "压力",
        unit: "MPa",
      }),
      Object.freeze({
        key: "power",
        valueType: "boolean",
        baseValue: null,
        desc: "开关状态",
        valueEnum: POWER_VALUE_ENUM,
      }),
      Object.freeze({
        key: "mode",
        valueType: "string",
        baseValue: "manual",
        desc: "工作模式",
        valueEnum: MODE_VALUE_ENUM,
      }),
    ]),
  }),
  Object.freeze({
    deviceId: "chiller-1",
    deviceName: "Chiller 1",
    ext: Object.freeze({ location: "Central Plant" }),
    running: true,
    runningStatus: 42,
    runningStatusEnum: CHILLER_RUNNING_STATUS_ENUM,
    points: Object.freeze([
      Object.freeze({
        key: "supplyTemp",
        valueType: "number",
        baseValue: 7.2,
        amplitude: 0.3,
        digits: 1,
        desc: "供水温度",
        unit: "°C",
      }),
      Object.freeze({
        key: "returnTemp",
        valueType: "number",
        baseValue: 12.1,
        amplitude: 0.4,
        digits: 1,
        desc: "回水温度",
        unit: "°C",
      }),
      Object.freeze({
        key: "power",
        valueType: "boolean",
        baseValue: true,
        desc: "开关状态",
        valueEnum: POWER_VALUE_ENUM,
      }),
      Object.freeze({
        key: "alarmLevel",
        valueType: "string",
        baseValue: "normal",
        desc: "告警等级",
        valueEnum: ALARM_LEVEL_VALUE_ENUM,
      }),
    ]),
  }),
]);

function isPlainRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function round(value, digits = 1) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function parsePort(rawValue, fallback, { allowZero = false } = {}) {
  if (rawValue === undefined || rawValue === null) return fallback;
  if (typeof rawValue === "number") {
    if (Number.isInteger(rawValue) && rawValue >= (allowZero ? 0 : 1) && rawValue <= 65535) {
      return rawValue;
    }
    return fallback;
  }
  if (typeof rawValue !== "string" || rawValue.trim().length === 0) return fallback;
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed)) return fallback;
  return parsed >= (allowZero ? 0 : 1) && parsed <= 65535 ? parsed : fallback;
}

function writeCorsHeaders(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key");
  response.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(response, statusCode, payload, extraHeaders = {}) {
  if (response.destroyed || response.writableEnded) return;
  writeCorsHeaders(response);
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  response.end(JSON.stringify(payload));
}

function sendMethodNotAllowed(response, allowedMethods) {
  const allow = [...allowedMethods, "OPTIONS"].join(", ");
  sendJson(
    response,
    405,
    { error: "method-not-allowed", allowedMethods },
    {
      Allow: allow,
    },
  );
}

function sendBusinessError(response) {
  sendJson(response, 422, {
    error: "simulated-business-error",
    code: "BUSINESS_RULE_VIOLATION",
    message: "Simulated business error from local data source server.",
  });
}

function isAuthorized(request, { apiKey, bearerToken }) {
  const rawApiKey = request.headers["x-api-key"];
  if (typeof rawApiKey === "string" && rawApiKey === apiKey) {
    return true;
  }
  const rawAuthorization = request.headers.authorization;
  if (typeof rawAuthorization === "string") {
    const match = rawAuthorization.trim().match(/^Bearer\s+(\S+)$/i);
    if (match && match[1] === bearerToken) {
      return true;
    }
  }
  return false;
}

function collectDeviceIdFilter(searchParams, body) {
  const ids = new Set();

  for (const raw of searchParams.getAll("deviceId")) {
    const trimmed = raw.trim();
    if (trimmed.length > 0) ids.add(trimmed);
  }
  for (const raw of searchParams.getAll("deviceIds")) {
    for (const part of raw.split(",")) {
      const trimmed = part.trim();
      if (trimmed.length > 0) ids.add(trimmed);
    }
  }

  if (isPlainRecord(body)) {
    if (typeof body.deviceId === "string" && body.deviceId.trim().length > 0) {
      ids.add(body.deviceId.trim());
    }
    if (Array.isArray(body.deviceIds)) {
      for (const item of body.deviceIds) {
        if (typeof item === "string" && item.trim().length > 0) {
          ids.add(item.trim());
        }
      }
    }
  }

  return ids.size > 0 ? ids : null;
}

function filterSeedDevices(deviceIds) {
  if (!deviceIds) return SEED_DEVICES;
  return SEED_DEVICES.filter((device) => deviceIds.has(device.deviceId));
}

function buildDeviceList(devices) {
  return devices.map((device) => {
    const item = {
      deviceId: device.deviceId,
      deviceName: device.deviceName,
    };
    if (device.ext) {
      item.ext = { ...device.ext };
    }
    return item;
  });
}

function buildRealtimePoint(point, { running, deterministic, step, deviceIndex, pointIndex }) {
  let value = point.baseValue;
  if (
    !deterministic &&
    running &&
    point.valueType === "number" &&
    typeof point.baseValue === "number" &&
    point.amplitude > 0
  ) {
    const delta = Math.sin(step * 0.8 + deviceIndex * 1.1 + pointIndex * 0.7) * point.amplitude;
    const raw = point.baseValue + delta;
    const bounded = point.minValue !== undefined ? Math.max(point.minValue, raw) : raw;
    value = round(bounded, point.digits ?? 1);
  }

  const field = {
    key: point.key,
    valueType: point.valueType,
    value,
    desc: point.desc,
  };
  if (point.valueType === "number" && point.unit !== undefined) {
    field.unit = point.unit;
  }
  if (point.valueEnum !== undefined) {
    field.valueEnum = point.valueEnum.map((entry) => ({ value: entry.value, desc: entry.desc }));
  }
  if (point.ext !== undefined) {
    field.ext = { ...point.ext };
  }
  return field;
}

function buildRealtimeItem(device, deviceIndex, { nowMs, deterministic, step }) {
  const observedAt = new Date(device.running ? nowMs : nowMs - OFFLINE_AGE_MS).toISOString();
  return {
    deviceId: device.deviceId,
    runningStatus: device.runningStatus,
    runningStatusEnum: device.runningStatusEnum.map((entry) => ({
      value: entry.value,
      desc: entry.desc,
    })),
    observedAt,
    data: device.points.map((point, pointIndex) =>
      buildRealtimePoint(point, {
        running: device.running,
        deterministic,
        step,
        deviceIndex,
        pointIndex,
      }),
    ),
  };
}

function buildDeviceDetail(device, deviceIndex, context) {
  const realtime = buildRealtimeItem(device, deviceIndex, context);
  const detail = {
    deviceId: realtime.deviceId,
    deviceName: device.deviceName,
    runningStatus: realtime.runningStatus,
    runningStatusEnum: realtime.runningStatusEnum,
    observedAt: realtime.observedAt,
    data: realtime.data,
  };
  if (device.ext) {
    detail.ext = { ...device.ext };
  }
  return detail;
}

function buildMissingFieldPayload(endpointKind) {
  const first = SEED_DEVICES[0];
  if (endpointKind === "deviceList") {
    return [{ deviceId: first.deviceId }];
  }
  return [
    {
      deviceId: first.deviceId,
      runningStatus: first.runningStatus,
      runningStatusEnum: first.runningStatusEnum.map((entry) => ({
        value: entry.value,
        desc: entry.desc,
      })),
    },
  ];
}

function readRequestBody(request) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      rejectBody(error);
    };

    request.on("data", (chunk) => {
      if (settled) return;
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      totalBytes += buffer.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        const error = new Error("Request body exceeds maximum size");
        error.code = "PAYLOAD_TOO_LARGE";
        fail(error);
        request.resume();
        return;
      }
      chunks.push(buffer);
    });

    request.on("end", () => {
      if (settled) return;
      settled = true;
      resolveBody(Buffer.concat(chunks).toString("utf8"));
    });

    request.on("error", fail);
  });
}

async function readJsonObjectBody(request) {
  const rawText = await readRequestBody(request);
  if (rawText.trim().length === 0) {
    return { ok: true, value: {} };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, status: 400, error: "invalid-json" };
  }
  if (!isPlainRecord(parsed)) {
    return { ok: false, status: 400, error: "invalid-json-body" };
  }
  return { ok: true, value: parsed };
}

async function waitForSlowScenario(response, slowDelayMs) {
  if (slowDelayMs <= 0) return true;
  const controller = new AbortController();
  const onClose = () => {
    if (!response.writableEnded) {
      controller.abort();
    }
  };
  response.once("close", onClose);
  try {
    await delay(slowDelayMs, undefined, { signal: controller.signal });
    return !response.destroyed && !response.writableEnded;
  } catch (error) {
    if (error && typeof error === "object" && error.name === "AbortError") {
      return false;
    }
    throw error;
  } finally {
    response.off("close", onClose);
  }
}

export function createRequestHandler(options = {}) {
  const now = typeof options.now === "function" ? options.now : Date.now;
  const deterministic = options.deterministic === true;
  const slowDelayMs =
    typeof options.slowDelayMs === "number" &&
    Number.isFinite(options.slowDelayMs) &&
    options.slowDelayMs >= 0
      ? options.slowDelayMs
      : DEFAULT_SLOW_DELAY_MS;
  const apiKey =
    typeof options.apiKey === "string" && options.apiKey.length > 0
      ? options.apiKey
      : DEFAULT_API_KEY;
  const bearerToken =
    typeof options.bearerToken === "string" && options.bearerToken.length > 0
      ? options.bearerToken
      : DEFAULT_BEARER_TOKEN;

  let realtimeStep = 0;

  return async function handleRequest(request, response) {
    writeCorsHeaders(response);

    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }

    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const scenario = url.searchParams.get("scenario");

    try {
      if (scenario === "slow") {
        const stillOpen = await waitForSlowScenario(response, slowDelayMs);
        if (!stillOpen) return;
      }

      if (scenario === "http-500") {
        sendJson(response, 500, { error: "simulated-server-error", status: 500 });
        return;
      }

      if (scenario === "auth-required" && !isAuthorized(request, { apiKey, bearerToken })) {
        sendJson(
          response,
          401,
          {
            error: "unauthorized",
            message: "Missing or invalid Authorization Bearer token or X-API-Key header.",
          },
          { "WWW-Authenticate": 'Bearer realm="local-data-source-server"' },
        );
        return;
      }

      if (url.pathname === "/health") {
        if (request.method !== "GET") {
          sendMethodNotAllowed(response, ["GET"]);
          return;
        }
        sendJson(response, 200, {
          ok: true,
          status: "ok",
          service: "local-data-source-server",
          endpoints: [
            "GET /health",
            "GET /api/devices",
            "GET /api/devices/realtime",
            "GET /api/devices/:id",
            "POST /api/query",
          ],
          scenarios: [
            "slow",
            "http-500",
            "auth-required",
            "empty",
            "missing-field",
            "business-error",
          ],
        });
        return;
      }

      if (url.pathname === "/api/devices" || url.pathname === "/api/devices/realtime") {
        if (request.method !== "GET") {
          sendMethodNotAllowed(response, ["GET"]);
          return;
        }
        if (scenario === "business-error") {
          sendBusinessError(response);
          return;
        }

        const endpointKind = url.pathname === "/api/devices" ? "deviceList" : "deviceRealtime";
        if (scenario === "empty") {
          sendJson(response, 200, []);
          return;
        }
        if (scenario === "missing-field") {
          sendJson(response, 200, buildMissingFieldPayload(endpointKind));
          return;
        }

        const deviceIds = collectDeviceIdFilter(url.searchParams, null);
        const matched = filterSeedDevices(deviceIds);
        if (endpointKind === "deviceList") {
          sendJson(response, 200, buildDeviceList(matched));
          return;
        }

        const step = realtimeStep;
        realtimeStep += 1;
        const nowMs = now();
        sendJson(
          response,
          200,
          matched.map((device) =>
            buildRealtimeItem(device, SEED_DEVICES.indexOf(device), {
              nowMs,
              deterministic,
              step,
            }),
          ),
        );
        return;
      }

      const deviceMatch = url.pathname.match(/^\/api\/devices\/([^/]+)$/);
      if (deviceMatch) {
        if (request.method !== "GET") {
          sendMethodNotAllowed(response, ["GET"]);
          return;
        }
        if (scenario === "business-error") {
          sendBusinessError(response);
          return;
        }

        let targetId;
        try {
          targetId = decodeURIComponent(deviceMatch[1]);
        } catch {
          sendJson(response, 400, { error: "invalid-device-id" });
          return;
        }

        const deviceIndex = SEED_DEVICES.findIndex((device) => device.deviceId === targetId);
        if (deviceIndex === -1) {
          sendJson(response, 404, { error: "device-not-found", deviceId: targetId });
          return;
        }

        const device = SEED_DEVICES[deviceIndex];
        if (scenario === "missing-field") {
          sendJson(response, 200, {
            deviceId: device.deviceId,
            runningStatus: device.runningStatus,
            runningStatusEnum: device.runningStatusEnum.map((entry) => ({
              value: entry.value,
              desc: entry.desc,
            })),
          });
          return;
        }

        const step = realtimeStep;
        realtimeStep += 1;
        sendJson(
          response,
          200,
          buildDeviceDetail(device, deviceIndex, { nowMs: now(), deterministic, step }),
        );
        return;
      }

      if (url.pathname === "/api/query") {
        if (request.method !== "POST") {
          sendMethodNotAllowed(response, ["POST"]);
          return;
        }

        const parsedBody = await readJsonObjectBody(request);
        if (!parsedBody.ok) {
          sendJson(response, parsedBody.status, { error: parsedBody.error });
          return;
        }
        if (scenario === "business-error") {
          sendBusinessError(response);
          return;
        }

        const body = parsedBody.value;
        const rawEndpoint =
          body.endpoint !== undefined ? body.endpoint : url.searchParams.get("endpoint");
        const endpointKind =
          rawEndpoint === undefined || rawEndpoint === null ? "deviceRealtime" : rawEndpoint;
        if (endpointKind !== "deviceList" && endpointKind !== "deviceRealtime") {
          sendJson(response, 400, {
            error: "invalid-endpoint",
            message: "endpoint must be 'deviceList' or 'deviceRealtime'.",
          });
          return;
        }

        if (scenario === "empty") {
          sendJson(response, 200, []);
          return;
        }
        if (scenario === "missing-field") {
          sendJson(response, 200, buildMissingFieldPayload(endpointKind));
          return;
        }

        const deviceIds = collectDeviceIdFilter(url.searchParams, body);
        const matched = filterSeedDevices(deviceIds);
        if (endpointKind === "deviceList") {
          sendJson(response, 200, buildDeviceList(matched));
          return;
        }

        const step = realtimeStep;
        realtimeStep += 1;
        const nowMs = now();
        sendJson(
          response,
          200,
          matched.map((device) =>
            buildRealtimeItem(device, SEED_DEVICES.indexOf(device), {
              nowMs,
              deterministic,
              step,
            }),
          ),
        );
        return;
      }

      sendJson(response, 404, { error: "route-not-found" });
    } catch (error) {
      if (error && typeof error === "object" && error.code === "PAYLOAD_TOO_LARGE") {
        sendJson(response, 413, { error: "payload-too-large" });
        return;
      }
      sendJson(response, 500, {
        error: "internal-server-error",
        message: error instanceof Error ? error.message : "Unexpected server error",
      });
    }
  };
}

export function createLocalDataSourceServer(options = {}) {
  return http.createServer(createRequestHandler(options));
}

export function startLocalDataSourceServer(options = {}) {
  const host =
    typeof options.host === "string" && options.host.trim().length > 0
      ? options.host.trim()
      : DEFAULT_HOST;
  const port = parsePort(options.port, DEFAULT_PORT, { allowZero: true });
  const server = createLocalDataSourceServer(options);

  return new Promise((resolveStart, rejectStart) => {
    const onError = (error) => {
      rejectStart(error);
    };
    server.once("error", onError);
    server.listen(port, host, () => {
      server.off("error", onError);
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => {
          rejectStart(new Error("Unexpected local data source server address"));
        });
        return;
      }
      const boundPort = address.port;
      const formattedHost = host.includes(":") ? `[${host}]` : host;
      const baseUrl = `http://${formattedHost}:${boundPort}`;
      resolveStart({
        server,
        host,
        port: boundPort,
        baseUrl,
        close() {
          return new Promise((resolveClose, rejectClose) => {
            server.close((error) => {
              if (error) rejectClose(error);
              else resolveClose();
            });
          });
        },
      });
    });
  });
}

function isMainModule() {
  return Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  const host = process.env.HOST ?? process.env.DATA_SOURCE_HOST ?? DEFAULT_HOST;
  const port = parsePort(process.env.PORT ?? process.env.DATA_SOURCE_PORT, DEFAULT_PORT, {
    allowZero: true,
  });

  const started = await startLocalDataSourceServer({ host, port });
  console.log(`Local data source server listening at ${started.baseUrl}`);
  console.log("Standard endpoints: GET /api/devices, GET /api/devices/realtime, POST /api/query");
  console.log("Detail endpoint: GET /api/devices/:id | Health: GET /health");
  console.log(
    "Scenarios: ?scenario=slow|http-500|auth-required|empty|missing-field|business-error",
  );
  console.log(
    `Auth fixtures: X-API-Key: ${DEFAULT_API_KEY} | Authorization: Bearer ${DEFAULT_BEARER_TOKEN}`,
  );

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      void started.close().finally(() => {
        process.exit(0);
      });
    });
  }
}
