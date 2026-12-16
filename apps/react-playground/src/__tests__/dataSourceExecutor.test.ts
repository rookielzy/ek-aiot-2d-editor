import { describe, expect, it, vi } from "vitest";

import {
  PLAYGROUND_CREDENTIAL_SECRETS,
  createFetchDataRequestExecutor,
} from "../dataSourceExecutor";

describe("react playground fetch DataRequestExecutor", () => {
  it("injects bearer and api-key secrets onto cloned headers without mutating request headers", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      return new Response(JSON.stringify([{ deviceId: "pump-1", deviceName: "Pump 1" }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const executor = createFetchDataRequestExecutor({
      credentials: PLAYGROUND_CREDENTIAL_SECRETS,
      fetch: fetchMock,
    });
    const controller = new AbortController();
    const requestHeaders = Object.freeze({ "X-Trace": "trace-1" });

    const bearerResponse = await executor({
      method: "GET",
      readOnly: true,
      url: "http://127.0.0.1:4310/api/devices",
      headers: requestHeaders,
      body: null,
      auth: { kind: "bearer", credentialRef: "local-bearer" },
      credentialRef: "local-bearer",
      timeoutMs: 10_000,
      maxResponseBytes: 1_048_576,
      signal: controller.signal,
    });

    expect(bearerResponse.status).toBe(200);
    expect(bearerResponse.contentType).toContain("application/json");
    expect(bearerResponse.body).toContain("pump-1");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://127.0.0.1:4310/api/devices",
      expect.objectContaining({
        method: "GET",
        headers: {
          "X-Trace": "trace-1",
          Authorization: "Bearer local-fixture-token",
        },
        signal: controller.signal,
      }),
    );
    expect(requestHeaders).toEqual({ "X-Trace": "trace-1" });

    await executor({
      method: "POST",
      readOnly: true,
      url: "http://127.0.0.1:4310/api/query",
      headers: requestHeaders,
      body: { endpoint: "deviceList" },
      auth: { kind: "api-key", credentialRef: "local-api-key", headerName: "X-API-Key" },
      credentialRef: "local-api-key",
      timeoutMs: 10_000,
      maxResponseBytes: 1_048_576,
      signal: controller.signal,
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://127.0.0.1:4310/api/query",
      expect.objectContaining({
        method: "POST",
        headers: {
          "X-Trace": "trace-1",
          "X-API-Key": "local-fixture-key",
          "Content-Type": "application/json",
        },
        body: '{"endpoint":"deviceList"}',
      }),
    );
  });
});
