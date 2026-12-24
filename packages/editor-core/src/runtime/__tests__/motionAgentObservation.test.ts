// @vitest-environment node
import { describe, expect, it } from "vitest";

import { createHeadlessEditor } from "../../headless";
import { saveMotionEntry } from "../../commands";
import type { DataDeviceRealtimeItem } from "../../data-sources/device-response";
import type { MaterialItem, MotionEntry, NodeInstance } from "../../types/schema";
import { inspectMotion, type MotionSources } from "../motionDiagnostics";
import { evaluateStyleRules } from "../styleRules";
import {
  findMotionRulesForAgent,
  inspectNodeMotionForAgent,
  listMotionFieldsForAgent,
  listMotionTemplatesForAgent,
} from "../motionAgentObservation";

const pumpMaterial: MaterialItem = {
  type: "pump",
  name: "循环泵",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "svg" },
  impeller: { partId: "impeller-1", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
};

const valveMaterial: MaterialItem = {
  type: "valve",
  name: "调节阀",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 60, height: 60, renderType: "svg" },
  valveHandle: { partId: "handle-1", version: "1", pivotX: 50, pivotY: 50, radius: 25 },
};

function createPumpDocument() {
  const editor = createHeadlessEditor();
  const doc = editor.exportDocument();
  doc.dataSources.connections["conn-1"] = {
    id: "conn-1",
    name: "冷站实时连接",
    baseUrl: "https://internal.example.local/api",
    timeoutMs: 5000,
    auth: { kind: "bearer", credentialRef: "SECRET_CREDENTIAL_REF_DO_NOT_LEAK" },
    headers: { "X-Internal-Secret": "HEADER_SECRET_DO_NOT_LEAK" },
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };
  const pump: NodeInstance = {
    id: "pump-1",
    type: "pump",
    name: "循环泵",
    visual: {
      x: 100,
      y: 120,
      width: 80,
      height: 80,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#3b82f6",
      stroke: "#1d4ed8",
      strokeWidth: 1,
    },
    businessData: { dataBindings: [] },
    motion: {
      rotation: {
        enabled: true,
        rpm: 30,
        pivotX: 48,
        pivotY: 52,
        direction: "clockwise",
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
        parameter: {
          target: "rpm",
          source: "linear",
          followMs: 0,
          propertyId: "rpm",
          inputStart: 0,
          inputEnd: 100,
          outputStart: 0,
          outputEnd: 60,
        },
      },
      styles: [
        {
          id: "run-green",
          name: "运行绿",
          enabled: true,
          priority: 50,
          propertyId: "runningStatus",
          equals: 42,
          fill: "#16a34a",
        },
        {
          id: "high-temp",
          name: "高温橙",
          enabled: true,
          priority: 80,
          propertyId: "temp",
          min: 80,
          max: 120,
          fill: "#f97316",
        },
        {
          id: "fault-red",
          name: "故障红",
          enabled: true,
          priority: 100,
          propertyId: "fault",
          equals: true,
          fill: "#dc2626",
        },
      ],
    },
  };
  doc.nodes = [pump];
  doc.dataSources.bindings["pump-1"] = {
    nodeId: "pump-1",
    connectionId: "conn-1",
    deviceId: "dev-p1",
  };
  return doc;
}

const sampleDevice: DataDeviceRealtimeItem = {
  deviceId: "dev-p1",
  runningStatus: 42,
  runningStatusEnum: [
    { value: 42, desc: "运行" },
    { value: 17, desc: "离线" },
  ],
  data: [
    { key: "rpm", desc: "实测转速", value: null, valueType: "number", unit: "rpm" },
    { key: "temp", desc: "温度", value: 92, valueType: "number", unit: "℃" },
    { key: "fault", desc: "故障", value: true, valueType: "boolean" },
  ],
};

describe("motionAgentObservation", () => {
  it("distinguishes missing speed, overridden style rules, and paused playback without leaking credentials", () => {
    const doc = createPumpDocument();
    const pump = doc.nodes[0]!;
    const bindings = doc.dataSources.bindings;
    const sources: MotionSources = {
      bindings,
      readings: [
        {
          connectionId: "conn-1",
          deviceId: "dev-p1",
          propertyId: "runningStatus",
          status: "ok",
          origin: "realtime",
          freshness: "fresh",
          sampledAt: 1000,
          receivedAt: 1050,
        },
        {
          connectionId: "conn-1",
          deviceId: "dev-p1",
          propertyId: "rpm",
          status: "empty",
          origin: "realtime",
          freshness: "fresh",
          sampledAt: 1000,
          receivedAt: 1050,
        },
      ],
      canRead: () => true,
    };

    const paint = evaluateStyleRules(pump.motion!.styles!, {
      runningStatus: 42,
      temp: 92,
      fault: true,
    });
    const missingSpeedReport = inspectMotion(
      pump,
      {
        target: {
          value: 42,
          issue: undefined,
          numeric: null,
          numericIssue: "missingField",
          directionValue: undefined,
          part: true,
          delayed: false,
        },
        body: undefined,
      },
      paint,
      {
        runningStatus: 42,
        temp: 92,
        fault: true,
      },
      {},
      sources,
      "live",
      false,
      "full",
    );

    const inspected = inspectNodeMotionForAgent(
      {
        document: doc,
        materials: [pumpMaterial, valveMaterial],
        inspectMotion: (id) => (id === "pump-1" ? missingSpeedReport : undefined),
        readings: sources.readings,
        canRead: sources.canRead,
        lookupDevice: () => sampleDevice,
        getDeviceName: () => "1号循环泵",
      },
      "pump-1",
    );

    expect(inspected).not.toBeNull();
    expect(inspected!.resolvedTarget).toMatchObject({
      id: "pump-1",
      name: "循环泵",
      type: "pump",
      materialType: "pump",
    });
    expect(inspected!.parts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "body", available: true }),
        expect.objectContaining({ kind: "marker", available: true }),
        expect.objectContaining({
          kind: "impeller",
          partId: "impeller-1",
          version: "1",
          available: true,
          pivotX: 48,
          pivotY: 52,
        }),
      ]),
    );
    expect(inspected!.diagnostics.reasons.map((reason) => reason.code)).toEqual(
      expect.arrayContaining(["missing_speed", "rule_overridden"]),
    );
    expect(inspected!.diagnostics.reasons.map((reason) => reason.code)).not.toContain(
      "playback_paused",
    );
    const overriddenReason = inspected!.diagnostics.reasons.find(
      (reason) => reason.code === "rule_overridden" && reason.ruleId === "high-temp",
    );
    expect(overriddenReason).toMatchObject({
      overriddenBy: "priority",
      winnerRuleId: "fault-red",
      winnerRuleName: "故障红",
      property: "fill",
    });
    expect(inspected!.diagnostics.suggestions.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(inspected);
    expect(serialized).not.toContain("SECRET_CREDENTIAL_REF_DO_NOT_LEAK");
    expect(serialized).not.toContain("HEADER_SECRET_DO_NOT_LEAK");
    expect(serialized).not.toContain("internal.example.local");

    const pausedSources: MotionSources = {
      ...sources,
      readings: [
        {
          connectionId: "conn-1",
          deviceId: "dev-p1",
          propertyId: "runningStatus",
          status: "ok",
          origin: "realtime",
          freshness: "fresh",
        },
        {
          connectionId: "conn-1",
          deviceId: "dev-p1",
          propertyId: "rpm",
          status: "ok",
          origin: "realtime",
          freshness: "fresh",
        },
      ],
    };
    const pausedReport = inspectMotion(
      pump,
      {
        target: {
          value: 42,
          issue: undefined,
          numeric: 60,
          numericIssue: undefined,
          directionValue: undefined,
          part: true,
          delayed: false,
        },
        body: {
          moving: false,
          angle: true,
          degrees: 12,
          current: 30,
          elapsedMs: 500,
          ended: undefined,
        },
      },
      paint,
      {
        runningStatus: 42,
        temp: 92,
        fault: true,
      },
      {},
      pausedSources,
      "live",
      true,
      "full",
    );
    const pausedInspected = inspectNodeMotionForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
        inspectMotion: () => pausedReport,
        readings: pausedSources.readings,
        canRead: pausedSources.canRead,
      },
      "pump-1",
    );
    expect(pausedInspected!.diagnostics.reasons.map((reason) => reason.code)).toContain(
      "playback_paused",
    );
    expect(pausedInspected!.diagnostics.reasons.map((reason) => reason.code)).not.toContain(
      "missing_speed",
    );
  });

  it("redacts unauthorized raw values and returns authorized summaries without leaking secrets", () => {
    const doc = createPumpDocument();
    const pump = doc.nodes[0]!;
    const secretTempValue = 97.531;
    const sources: MotionSources = {
      bindings: doc.dataSources.bindings,
      readings: [
        {
          connectionId: "conn-1",
          deviceId: "dev-p1",
          propertyId: "runningStatus",
          status: "ok",
          origin: "realtime",
          freshness: "fresh",
        },
        {
          connectionId: "conn-1",
          deviceId: "dev-p1",
          propertyId: "rpm",
          status: "authPaused",
          origin: "realtime",
          freshness: "unknown",
        },
      ],
      canRead: () => false,
    };
    const report = inspectMotion(
      pump,
      {
        target: {
          value: 42,
          issue: undefined,
          numeric: 55.25,
          numericIssue: undefined,
          directionValue: undefined,
          part: true,
          delayed: false,
        },
        body: {
          moving: true,
          angle: true,
          degrees: 18,
          current: 33.15,
          elapsedMs: 300,
          ended: undefined,
        },
      },
      undefined,
      {
        runningStatus: 42,
        temp: secretTempValue,
      },
      {},
      sources,
      "live",
      false,
      "full",
    );

    const inspected = inspectNodeMotionForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
        inspectMotion: () => report,
        readings: sources.readings,
        canRead: () => false,
        lookupDevice: () => ({
          ...sampleDevice,
          data: [
            { key: "rpm", desc: "实测转速", value: 55.25, valueType: "number", unit: "rpm" },
            {
              key: "temp",
              desc: "温度",
              value: secretTempValue,
              valueType: "number",
              unit: "℃",
            },
          ],
        }),
      },
      "pump-1",
    )!;

    expect(inspected.diagnostics.redactedInputCount).toBeGreaterThan(0);
    expect(inspected.diagnostics.rotation?.degrees).toBeUndefined();
    expect(inspected.diagnostics.rotation?.current).toBeUndefined();
    expect(inspected.diagnostics.rotation?.parameter?.value).toBeUndefined();
    for (const input of inspected.effectiveSources.inputs) {
      expect(input.valueVisible).toBe(false);
      expect("value" in input).toBe(false);
      expect(input.authorizedSummary.length).toBeGreaterThan(0);
    }
    expect(inspected.diagnostics.reasons.map((r) => r.code)).toEqual(
      expect.arrayContaining(["auth_paused", "value_redacted"]),
    );

    const serialized = JSON.stringify(inspected);
    expect(serialized).not.toContain(String(secretTempValue));
    expect(serialized).not.toContain("55.25");
    expect(serialized).not.toContain("33.15");
    expect(inspected.diagnostics.reasons.map((r) => r.code)).not.toContain("missing_speed");

    // Fail-closed when canRead is omitted even if a synthetic report marks inputs visible.
    const omittedAuthReport = inspectMotion(
      pump,
      {
        target: {
          value: 42,
          issue: undefined,
          numeric: 55.25,
          numericIssue: undefined,
          directionValue: undefined,
          part: true,
          delayed: false,
        },
        body: {
          moving: true,
          angle: true,
          degrees: 18,
          current: 33.15,
          elapsedMs: 300,
          ended: undefined,
        },
      },
      undefined,
      { runningStatus: 42, temp: secretTempValue },
      {},
      { ...sources, canRead: () => true },
      "live",
      false,
      "full",
    );
    const omittedAuth = inspectNodeMotionForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
        inspectMotion: () => omittedAuthReport,
        readings: sources.readings,
      },
      "pump-1",
    )!;
    for (const input of omittedAuth.effectiveSources.inputs) {
      expect(input.valueVisible).toBe(false);
      expect("value" in input).toBe(false);
    }
    expect(omittedAuth.diagnostics.rotation?.degrees).toBeUndefined();
    expect(omittedAuth.diagnostics.rotation?.current).toBeUndefined();

    const fieldsResult = listMotionFieldsForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
        readings: sources.readings,
        canRead: () => false,
        lookupDevice: () => ({
          ...sampleDevice,
          data: [
            {
              key: "temp",
              desc: "温度",
              value: secretTempValue,
              valueType: "number",
              unit: "℃",
            },
          ],
        }),
      },
      { nodeId: "pump-1", includeConnections: true },
    );
    expect(fieldsResult.connections).toEqual([
      { id: "conn-1", name: "冷站实时连接", enabled: true },
    ]);
    for (const field of fieldsResult.fields) {
      expect(field.valueVisible).toBe(false);
      expect("value" in field).toBe(false);
      expect(field.authorizedSummary.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(fieldsResult)).not.toContain(String(secretTempValue));
    expect(JSON.stringify(fieldsResult)).not.toContain("SECRET_CREDENTIAL_REF_DO_NOT_LEAK");
  });

  it("reports missing configured parts accurately", () => {
    const doc = createPumpDocument();
    doc.nodes[0]!.motion!.rotation!.target = {
      kind: "impeller",
      partId: "missing-impeller",
      version: "9",
    };

    const inspected = inspectNodeMotionForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
      },
      "pump-1",
    )!;

    expect(inspected.parts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "impeller",
          partId: "missing-impeller",
          version: "9",
          available: false,
          source: "configured_missing",
        }),
      ]),
    );
  });

  it("supports reverse rule lookup and template/preset reference listing", () => {
    const templateDoc = createPumpDocument();
    delete templateDoc.nodes[0]!.motion!.styles;
    const editor = createHeadlessEditor({ initialDocument: templateDoc });
    expect(editor.execute(saveMotionEntry("pump-1", "标准水泵", "template")).status).toBe(
      "changed",
    );
    const saved = editor.exportDocument();
    const tpl = saved.canvas.motion?.library?.[0] as MotionEntry;
    expect(tpl).toBeDefined();
    saved.nodes.push({
      ...saved.nodes[0]!,
      id: "pump-missing-tpl",
      name: "缺模板泵",
      motionTemplate: { id: "tpl-missing", version: "1" },
    });

    const foundByField = findMotionRulesForAgent(
      { document: saved, materials: [pumpMaterial] },
      { propertyId: "rpm", templateId: tpl.id },
    );
    expect(foundByField.length).toBeGreaterThanOrEqual(1);
    expect(foundByField.every((row) => row.nodeId === "pump-1")).toBe(true);

    const templates = listMotionTemplatesForAgent(
      { document: saved, materials: [pumpMaterial] },
      { kind: "template" },
    );
    expect(templates.items).toEqual([
      expect.objectContaining({
        id: tpl.id,
        version: tpl.version,
        name: "标准水泵",
        kind: "template",
        referenceCount: 1,
        referencedBy: [
          expect.objectContaining({
            nodeId: "pump-1",
            nodeName: "循环泵",
            version: tpl.version,
            versionMismatch: false,
          }),
        ],
      }),
    ]);
    expect(templates.missingReferences).toEqual([
      {
        nodeId: "pump-missing-tpl",
        nodeName: "缺模板泵",
        templateId: "tpl-missing",
        version: "1",
      },
    ]);
  });

  it("emits rule_overridden for partially overridden multi-property style rules and worst source quality", () => {
    const doc = createPumpDocument();
    const pump = doc.nodes[0]!;
    pump.motion!.styles = [
      {
        id: "mixed",
        name: "高温双属性",
        enabled: true,
        priority: 80,
        propertyId: "temp",
        min: 80,
        max: 120,
        fill: "#f97316",
        stroke: "#ea580c",
      },
      {
        id: "fault-fill",
        name: "故障填充",
        enabled: true,
        priority: 100,
        propertyId: "fault",
        equals: true,
        fill: "#dc2626",
      },
    ];
    const paint = evaluateStyleRules(pump.motion!.styles, { temp: 92, fault: true });
    const readings = [
      {
        connectionId: "conn-1",
        deviceId: "dev-p1",
        propertyId: "runningStatus",
        status: "ok" as const,
        origin: "realtime" as const,
        freshness: "fresh" as const,
      },
      {
        connectionId: "conn-1",
        deviceId: "dev-p1",
        propertyId: "rpm",
        status: "empty" as const,
        origin: "host" as const,
        freshness: "unknown" as const,
      },
    ];
    const report = inspectMotion(
      pump,
      { target: undefined, body: undefined },
      paint,
      { temp: 92, fault: true },
      {},
      { bindings: doc.dataSources.bindings, readings, canRead: () => true },
      "live",
      false,
      "full",
    );
    const inspected = inspectNodeMotionForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
        inspectMotion: () => report,
        readings,
        canRead: () => true,
      },
      "pump-1",
    )!;
    expect(inspected.diagnostics.styles.find((s) => s.id === "mixed")?.status).toBe("active");
    expect(inspected.diagnostics.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "rule_overridden",
          ruleId: "mixed",
          property: "fill",
          winnerRuleId: "fault-fill",
        }),
      ]),
    );

    const fields = listMotionFieldsForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
        readings,
        canRead: () => true,
      },
      { nodeId: "pump-1" },
    );
    expect(fields.effectiveSources[0]).toMatchObject({ quality: "empty" });
    expect(fields.effectiveSources[0]?.origin).toBeUndefined();
  });
});
