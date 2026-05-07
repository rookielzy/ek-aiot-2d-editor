import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 5177;

const MAX_BODY_BYTES = 1_000_000;
const RUNTIME_VARIANTS = new Set(["v1", "object", "array", "error"]);
const DEFAULT_RUNTIME_KEYS = [
  "DEMO_1:temp_in",
  "DEMO_1:temp_out",
  "CHILLER_01:temp_in",
  "CHILLER_01:temp_out",
  "PUMP_01:running",
  "PUMP_01:frequency",
  "TANK_01:level",
  "ALARM_01:active",
];

const KEY_UNITS = {
  "DEMO_1:temp_in": "degC",
  "DEMO_1:temp_out": "degC",
  "CHILLER_01:temp_in": "degC",
  "CHILLER_01:temp_out": "degC",
  "PUMP_01:frequency": "Hz",
  "TANK_01:level": "%",
};

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function uniqueStrings(values) {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))];
}

function hashText(text) {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function round(value, digits = 1) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function normalizeTenant(rawTenant) {
  const tenant = typeof rawTenant === "string" ? rawTenant.trim() : "";
  return tenant.length > 0 ? tenant : "demo";
}

function parseInteger(rawValue, fallback) {
  if (typeof rawValue !== "string" || rawValue.trim().length === 0) return fallback;
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed)) return fallback;
  return parsed;
}

function readQueryKeys(searchParams) {
  return uniqueStrings(searchParams.getAll("keys").flatMap((value) => value.split(",")));
}

function readBodyKeys(body) {
  if (!isRecord(body) || !Array.isArray(body.keys)) return [];
  return uniqueStrings(body.keys.filter((value) => typeof value === "string"));
}

function readScope(body) {
  if (!isRecord(body)) return "default";
  return typeof body.scope === "string" && body.scope.trim().length > 0
    ? body.scope.trim()
    : "default";
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    request.on("data", (chunk) => {
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error("Request body is too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });

    request.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });

    request.on("error", reject);
  });
}

async function readJsonBody(request) {
  const text = await readRequestBody(request);
  if (text.trim().length === 0) return {};

  const parsed = JSON.parse(text);
  if (!isRecord(parsed)) {
    throw new Error("JSON body must be an object");
  }
  return parsed;
}

function writeCorsHeaders(response) {
  response.setHeader("access-control-allow-origin", "*");
  response.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  response.setHeader("access-control-allow-headers", "authorization,content-type,x-runtime-token");
  response.setHeader("access-control-max-age", "86400");
}

function respondJson(response, statusCode, payload) {
  writeCorsHeaders(response);
  response.writeHead(statusCode, {
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
  });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function respondMethodNotAllowed(response) {
  writeCorsHeaders(response);
  response.writeHead(405, {
    allow: "GET,POST,OPTIONS",
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
  });
  response.end(
    `${JSON.stringify({ error: "Method not allowed", allowedMethods: ["GET", "POST"] })}\n`,
  );
}

function parseRuntimeRoute(pathname) {
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== "api" || parts[1] !== "runtime") return null;

  if (parts.length === 2) {
    return { tenant: "demo", variant: "v1" };
  }

  if (parts.length === 3 && RUNTIME_VARIANTS.has(parts[2])) {
    return { tenant: "demo", variant: parts[2] };
  }

  const tenant = normalizeTenant(parts[2]);
  const variant = RUNTIME_VARIANTS.has(parts[3]) ? parts[3] : "v1";
  return { tenant, variant };
}

function shouldRejectAuthorization(request) {
  const authorization = request.headers.authorization ?? "";
  return /\b(expired|invalid|forbidden)\b/i.test(authorization);
}

function createRuntimeValues({ tenant, scope, keys, now }) {
  const tenantShift = hashText(tenant) % 17;
  const scopeShift = hashText(scope) % 11;
  const seconds = now / 1000;
  const pumpRunning = Math.floor(seconds / 12 + tenantShift) % 2 === 0;
  const alarmActive = Math.floor(seconds / 20 + scopeShift) % 3 === 0;

  const allValues = {
    "DEMO_1:temp_in": round(12 + Math.sin(seconds / 9 + tenantShift) * 2 + scopeShift / 10),
    "DEMO_1:temp_out": round(7 + Math.cos(seconds / 11 + tenantShift) * 1.2),
    "CHILLER_01:temp_in": round(13 + Math.sin(seconds / 15 + tenantShift) * 1.8),
    "CHILLER_01:temp_out": round(6.5 + Math.cos(seconds / 13 + tenantShift) * 1.1),
    "PUMP_01:running": pumpRunning,
    "PUMP_01:frequency": pumpRunning ? round(42 + Math.sin(seconds / 7) * 5) : 0,
    "TANK_01:level": round(54 + Math.sin(seconds / 18 + scopeShift) * 18),
    "ALARM_01:active": alarmActive,
    "TENANT:code": tenant,
    "REQUEST:scope": scope,
  };

  const requestedKeys = keys.length > 0 ? keys : DEFAULT_RUNTIME_KEYS;
  const values = {};
  for (const key of requestedKeys) {
    values[key] = Object.prototype.hasOwnProperty.call(allValues, key) ? allValues[key] : null;
  }
  return values;
}

function toArrayMappingPoints(values) {
  return Object.entries(values).map(([key, value]) => ({
    key,
    value,
    unit: KEY_UNITS[key] ?? "",
  }));
}

async function handleRuntimeRequest({ request, response, url, route, now }) {
  if (request.method !== "GET" && request.method !== "POST") {
    respondMethodNotAllowed(response);
    return;
  }

  const body = request.method === "POST" ? await readJsonBody(request) : {};
  const delayMs = Math.min(Math.max(parseInteger(url.searchParams.get("delayMs"), 0), 0), 10000);
  if (delayMs > 0) await delay(delayMs);

  const forcedStatus = parseInteger(url.searchParams.get("status"), 0);
  if (forcedStatus >= 400 && forcedStatus <= 599) {
    respondJson(response, forcedStatus, {
      error: "Forced HTTP status for dataset testing",
      status: forcedStatus,
    });
    return;
  }

  if (shouldRejectAuthorization(request)) {
    respondJson(response, 401, {
      error: "Authorization header intentionally rejected by demo server",
      hint: "Use any token except values containing expired, invalid, or forbidden.",
    });
    return;
  }

  const ts = now();
  if (route.variant === "error" || url.searchParams.get("kind") === "error") {
    respondJson(response, 200, {
      v: 1,
      kind: "error",
      ts,
      code: "DEMO_RUNTIME_ERROR",
      message: "Demo protocol error from HTTP dataset server",
    });
    return;
  }

  const keys = uniqueStrings([...readBodyKeys(body), ...readQueryKeys(url.searchParams)]);
  const scope = readScope(body);
  const values = createRuntimeValues({ tenant: route.tenant, scope, keys, now: ts });
  const meta = {
    tenant: route.tenant,
    scope,
    requestedKeys: keys,
    ts,
  };

  if (route.variant === "object") {
    respondJson(response, 200, { meta, values });
    return;
  }

  if (route.variant === "array") {
    respondJson(response, 200, { meta, points: toArrayMappingPoints(values) });
    return;
  }

  respondJson(response, 200, {
    v: 1,
    kind: url.searchParams.get("kind") === "patch" ? "patch" : "snapshot",
    ts,
    values,
  });
}

export function createRequestHandler(options = {}) {
  const now = typeof options.now === "function" ? options.now : Date.now;

  return async function requestHandler(request, response) {
    writeCorsHeaders(response);

    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }

    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

    try {
      if (url.pathname === "/" || url.pathname === "/health") {
        respondJson(response, 200, {
          ok: true,
          service: "@ek-aiot/http-dataset-server-example",
          endpoints: [
            "POST /api/runtime/:tenant",
            "GET /api/runtime/:tenant",
            "GET /api/runtime/:tenant/object",
            "GET /api/runtime/:tenant/array",
            "GET /api/runtime/:tenant/error",
          ],
        });
        return;
      }

      const route = parseRuntimeRoute(url.pathname);
      if (!route) {
        respondJson(response, 404, { error: "Not found" });
        return;
      }

      await handleRuntimeRequest({ request, response, url, route, now });
    } catch (error) {
      respondJson(response, 400, {
        error: error instanceof Error ? error.message : "Bad request",
      });
    }
  };
}

export function createRuntimeDatasetServer(options = {}) {
  return http.createServer(createRequestHandler(options));
}

function parsePort(rawValue) {
  const value = parseInteger(rawValue, DEFAULT_PORT);
  return value > 0 && value <= 65535 ? value : DEFAULT_PORT;
}

function isMainModule() {
  return process.argv[1] === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  const port = parsePort(process.env.PORT);
  const host = process.env.HOST ?? DEFAULT_HOST;
  const server = createRuntimeDatasetServer();

  server.listen(port, host, () => {
    const baseUrl = `http://${host}:${port}`;
    console.log(`HTTP dataset server listening on ${baseUrl}`);
    console.log(`v1 protocol: POST ${baseUrl}/api/runtime/demo`);
    console.log(`object mapping: GET ${baseUrl}/api/runtime/demo/object`);
    console.log(`array mapping: GET ${baseUrl}/api/runtime/demo/array`);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      server.close(() => {
        process.exit(0);
      });
    });
  }
}
