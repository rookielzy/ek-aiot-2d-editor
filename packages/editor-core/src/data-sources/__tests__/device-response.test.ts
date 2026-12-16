import { describe, expect, it } from "vitest";

import {
  evaluateDataResponse,
  formatDataDisplayText,
  formatDeviceRealtimeField,
  freezeDeviceRealtimeRecords,
  parseDataIsoDateTime,
  projectDeviceRealtimeDeviceState,
  validateDeviceEndpointResponse,
  type DataDeviceRealtimeItem,
  type DataDeviceRealtimeState,
} from "../index";

describe("evaluateDataResponse", () => {
  it("parses valid JSON, handles +json media types, and classifies empty 204 responses", () => {
    const ok = evaluateDataResponse(
      { status: 200, contentType: "application/vnd.iot+json; charset=utf-8", body: '[{"a":1}]' },
      { receivedAt: 1000, maxResponseBytes: 1024 },
    );
    expect(ok.kind).toBe("success");
    if (ok.kind === "success") {
      expect(ok.json).toEqual([{ a: 1 }]);
    }

    const empty = evaluateDataResponse(
      { status: 204, contentType: null, body: "" },
      { receivedAt: 1000, maxResponseBytes: 1024 },
    );
    expect(empty.kind).toBe("empty");
  });

  it("classifies HTTP auth and retryable statuses before enforcing response size limit", () => {
    const oversizedAuth = evaluateDataResponse(
      { status: 401, contentType: "application/json", body: "x".repeat(500) },
      { receivedAt: 1000, maxResponseBytes: 64 },
    );
    expect(oversizedAuth.kind).toBe("failure");
    if (oversizedAuth.kind === "failure") {
      expect(oversizedAuth.failure.code).toBe("response-auth");
      expect(oversizedAuth.failure.status).toBe(401);
      expect(oversizedAuth.failure.retryable).toBe(false);
    }

    const retryable503 = evaluateDataResponse(
      { status: 503, contentType: "application/json", body: "unavailable" },
      { receivedAt: 1000, maxResponseBytes: 1024 },
    );
    expect(retryable503.kind).toBe("failure");
    if (retryable503.kind === "failure") {
      expect(retryable503.failure.code).toBe("response-http");
      expect(retryable503.failure.retryable).toBe(true);
    }

    const oversizedOk = evaluateDataResponse(
      { status: 200, contentType: "application/json", body: `"${"x".repeat(200)}"` },
      { receivedAt: 1000, maxResponseBytes: 64 },
    );
    expect(oversizedOk.kind).toBe("failure");
    if (oversizedOk.kind === "failure") {
      expect(oversizedOk.failure.code).toBe("response-too-large");
    }

    const nonJson = evaluateDataResponse(
      { status: 200, contentType: "text/html", body: "<html></html>" },
      { receivedAt: 1000, maxResponseBytes: 1024 },
    );
    expect(nonJson.kind).toBe("failure");
    if (nonJson.kind === "failure") {
      expect(nonJson.failure.code).toBe("response-not-json");
    }

    const badJson = evaluateDataResponse(
      { status: 200, contentType: "application/json", body: "{broken" },
      { receivedAt: 1000, maxResponseBytes: 1024 },
    );
    expect(badJson.kind).toBe("failure");
    if (badJson.kind === "failure") {
      expect(badJson.failure.code).toBe("response-json-invalid");
    }
  });
});

describe("parseDataIsoDateTime", () => {
  it("accepts strict ISO 8601 timestamps with timezone including basic and comma-fractional forms", () => {
    expect(parseDataIsoDateTime("2026-11-20T14:00:00Z")).toBe(Date.parse("2026-11-20T14:00:00Z"));
    expect(parseDataIsoDateTime("2026-11-20T14:00:00,5+01:00")).toBe(
      Date.parse("2026-11-20T14:00:00.5+01:00"),
    );
    expect(parseDataIsoDateTime("20261120T140000+0100")).toBe(
      Date.parse("2026-11-20T14:00:00+01:00"),
    );
    expect(parseDataIsoDateTime("2024-02-29T12:00:00Z")).toBe(Date.parse("2024-02-29T12:00:00Z"));
  });

  it("rejects missing timezone and impossible calendar rollover dates", () => {
    expect(parseDataIsoDateTime("2026-11-20T14:00:00")).toBeNull();
    expect(parseDataIsoDateTime("2026-02-29T12:00:00Z")).toBeNull();
    expect(parseDataIsoDateTime("2026-02-30T00:00:00Z")).toBeNull();
    expect(parseDataIsoDateTime("2026-04-31T00:00:00Z")).toBeNull();
    expect(parseDataIsoDateTime(12345)).toBeNull();
  });
});

describe("validateDeviceEndpointResponse & formatting", () => {
  it("validates standard deviceList contract", () => {
    expect(validateDeviceEndpointResponse("deviceList", [])).toEqual({ ok: true, count: 0 });
    expect(
      validateDeviceEndpointResponse("deviceList", [
        { deviceId: "pump-1", deviceName: "Pump 1", ext: { floor: 1 } },
        { deviceId: "pump-2", deviceName: "Pump 2" },
      ]),
    ).toEqual({ ok: true, count: 2 });

    expect(
      validateDeviceEndpointResponse("deviceList", [
        { deviceId: "pump-1", deviceName: "Pump 1" },
        { deviceId: "pump-1", deviceName: "Duplicate" },
      ]),
    ).toEqual({ ok: false, path: "$[1].deviceId" });

    expect(validateDeviceEndpointResponse("deviceList", [{ deviceId: "pump-1" }])).toEqual({
      ok: false,
      path: "$[0].deviceName",
    });

    expect(
      validateDeviceEndpointResponse("deviceList", [
        { deviceId: "pump-1", deviceName: "Pump 1", ext: [] },
      ]),
    ).toEqual({ ok: false, path: "$[0].ext" });
  });

  it("validates standard deviceRealtime contract including enum containment, unit restriction & ISO observedAt", () => {
    const validItem: DataDeviceRealtimeItem = {
      deviceId: "pump-1",
      runningStatus: 42,
      runningStatusEnum: [
        { value: 17, desc: "离线" },
        { value: 42, desc: "运行中" },
      ],
      observedAt: "2026-11-20T14:00:00+08:00",
      data: [
        { key: "temperature", desc: "温度", valueType: "number", value: 26.4, unit: "°C" },
        {
          key: "power",
          desc: "电源",
          valueType: "boolean",
          value: true,
          valueEnum: [
            { value: true, desc: "开启" },
            { value: false, desc: "关闭" },
          ],
        },
        { key: "mode", desc: "模式", valueType: "string", value: null },
      ],
    };

    expect(validateDeviceEndpointResponse("deviceRealtime", [validItem as never])).toEqual({
      ok: true,
      count: 1,
    });

    // runningStatus must exist inside runningStatusEnum
    expect(
      validateDeviceEndpointResponse("deviceRealtime", [
        { ...validItem, runningStatus: 99 } as never,
      ]),
    ).toEqual({ ok: false, path: "$[0].runningStatusEnum" });

    // invalid calendar day in observedAt
    expect(
      validateDeviceEndpointResponse("deviceRealtime", [
        { ...validItem, observedAt: "2026-02-29T12:00:00Z" } as never,
      ]),
    ).toEqual({ ok: false, path: "$[0].observedAt" });

    // string value for number valueType
    expect(
      validateDeviceEndpointResponse("deviceRealtime", [
        {
          ...validItem,
          data: [{ key: "temp", desc: "温度", valueType: "number", value: "26.4" }],
        } as never,
      ]),
    ).toEqual({ ok: false, path: "$[0].data[0].value" });

    // unit only allowed when valueType === "number"
    expect(
      validateDeviceEndpointResponse("deviceRealtime", [
        {
          ...validItem,
          data: [{ key: "flag", desc: "开关", valueType: "boolean", value: true, unit: "on" }],
        } as never,
      ]),
    ).toEqual({ ok: false, path: "$[0].data[0].unit" });

    // formatting helpers
    expect(formatDeviceRealtimeField(validItem, null)).toBe("运行中");
    expect(formatDeviceRealtimeField(validItem, "temperature")).toBe("26.4 °C");
    expect(formatDeviceRealtimeField(validItem, "temperature", { includeUnit: false })).toBe(
      "26.4",
    );
    expect(formatDeviceRealtimeField(validItem, "power")).toBe("开启");
    expect(formatDeviceRealtimeField(validItem, "mode")).toBeNull();
    expect(formatDataDisplayText({ prefix: "Status: ", suffix: "!" }, "运行中")).toBe(
      "Status: 运行中!",
    );
    expect(formatDataDisplayText({}, null)).toBe("—");
  });

  it("indexes __proto__ deviceId safely without mutating prototype chain", () => {
    const record: DataDeviceRealtimeItem = {
      deviceId: "__proto__",
      runningStatus: 1,
      runningStatusEnum: [{ value: 1, desc: "OK" }],
      data: [{ key: "temp", desc: "Temp", valueType: "number", value: 25 }],
    };
    const frozen = freezeDeviceRealtimeRecords([record]);
    expect(Object.getPrototypeOf(frozen.recordsByDeviceId)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(frozen.recordsByDeviceId, "__proto__")).toBe(true);
    expect(frozen.recordsByDeviceId["__proto__"]?.deviceId).toBe("__proto__");

    const channelState: DataDeviceRealtimeState = {
      connectionId: "conn-1",
      status: "ready",
      phase: "idle",
      refreshing: false,
      method: "GET",
      records: frozen.records,
      recordsByDeviceId: frozen.recordsByDeviceId,
      receivedAt: 1000,
      lastAttemptAt: 1000,
      lastCompletedAt: 1000,
      nextRefreshAt: null,
      retryBackoffMs: null,
      paused: null,
      problems: [],
      subscriberCount: 1,
      authRevision: 1,
    };
    const projected = projectDeviceRealtimeDeviceState(channelState, "__proto__");
    expect(projected.status).toBe("ready");
    expect(projected.device?.deviceId).toBe("__proto__");
  });
});
