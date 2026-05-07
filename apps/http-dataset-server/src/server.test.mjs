import assert from "node:assert/strict";
import test from "node:test";

import { createRuntimeDatasetServer } from "./server.mjs";

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Unexpected server address"));
        return;
      }
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

test("returns protocol v1 values filtered by requested keys", async (t) => {
  const server = createRuntimeDatasetServer({ now: () => 1773814800000 });
  t.after(() => close(server));
  const baseUrl = await listen(server);

  const response = await fetch(`${baseUrl}/api/runtime/acme`, {
    method: "POST",
    headers: {
      authorization: "Bearer demo-token",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      scope: "playground",
      keys: ["DEMO_1:temp_in", "UNKNOWN:key"],
    }),
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  const message = await response.json();
  assert.equal(message.v, 1);
  assert.equal(message.kind, "snapshot");
  assert.equal(typeof message.values["DEMO_1:temp_in"], "number");
  assert.equal(message.values["UNKNOWN:key"], null);
});

test("returns object and array mapping demo shapes", async (t) => {
  const server = createRuntimeDatasetServer({ now: () => 1773814800000 });
  t.after(() => close(server));
  const baseUrl = await listen(server);

  const objectResponse = await fetch(`${baseUrl}/api/runtime/acme/object?keys=DEMO_1:temp_out`);
  const objectPayload = await objectResponse.json();
  assert.equal(objectResponse.status, 200);
  assert.equal(objectPayload.meta.tenant, "acme");
  assert.equal(typeof objectPayload.values["DEMO_1:temp_out"], "number");

  const arrayResponse = await fetch(
    `${baseUrl}/api/runtime/acme/array?keys=DEMO_1:temp_in,DEMO_1:temp_out`,
  );
  const arrayPayload = await arrayResponse.json();
  assert.equal(arrayResponse.status, 200);
  assert.equal(arrayPayload.points.length, 2);
  assert.deepEqual(
    arrayPayload.points.map((point) => point.key),
    ["DEMO_1:temp_in", "DEMO_1:temp_out"],
  );
});

test("supports simulated HTTP and protocol failures", async (t) => {
  const server = createRuntimeDatasetServer({ now: () => 1773814800000 });
  t.after(() => close(server));
  const baseUrl = await listen(server);

  const httpFailure = await fetch(`${baseUrl}/api/runtime/acme?status=503`);
  assert.equal(httpFailure.status, 503);

  const protocolFailure = await fetch(`${baseUrl}/api/runtime/acme/error`);
  const message = await protocolFailure.json();
  assert.equal(protocolFailure.status, 200);
  assert.equal(message.kind, "error");
  assert.equal(message.code, "DEMO_RUNTIME_ERROR");
});
