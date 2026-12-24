// @vitest-environment node
import { describe, expect, it } from "vitest";

import { createHeadlessEditor } from "../../headless";
import { PROJECT_PACKAGE_LIMIT } from "../../materials/projectPackage";
import { inspectSvg, SVG_DATA_PREFIX } from "../../materials/svgImport";
import type { DataDeviceRealtimeItem } from "../../data-sources/device-response";
import type { MaterialItem, MotionEntry, NodeInstance } from "../../types/schema";
import type { ReadingDiagnostic } from "../../types/runtime";
import { checkMotionPublish } from "../motionPublish";
import { auditMotionProjectForAgent } from "../motionAgentAudit";

const baseVisual = {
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
};

const cleanSvgPreview = inspectSvg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80"/></svg>',
).preview;

const pumpMaterial: MaterialItem = {
  type: "pump",
  name: "循环泵",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "svg", src: cleanSvgPreview },
  impeller: { partId: "impeller-1", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
};

function createConnection(
  id: string,
  name: string,
  baseUrl = "https://internal.example.local/api",
) {
  return {
    id,
    name,
    baseUrl,
    timeoutMs: 5000,
    auth: { kind: "bearer" as const, credentialRef: "SECRET_CREDENTIAL_REF_DO_NOT_LEAK" },
    headers: { "X-Internal-Secret": "HEADER_SECRET_DO_NOT_LEAK" },
    deviceEndpoints: {
      deviceList: {
        method: "GET" as const,
        readOnly: true as const,
        path: "/devices",
        parameters: [],
      },
      deviceRealtime: {
        method: "GET" as const,
        readOnly: true as const,
        path: "/realtime",
        parameters: [],
      },
    },
  };
}

const validBlink = {
  kind: "blink" as const,
  mode: "visibility" as const,
  color: "#ff9900",
  frequency: 1,
  count: 3,
  enabled: true,
};

function createDeviceRecord(overrides?: Partial<DataDeviceRealtimeItem>): DataDeviceRealtimeItem {
  return {
    deviceId: "dev-1",
    runningStatus: 42,
    runningStatusEnum: [
      { value: 42, desc: "运行" },
      { value: 17, desc: "停机" },
    ],
    data: [
      { key: "rpm", desc: "转速", valueType: "number", unit: "rpm", value: 1234.56 },
      { key: "temp", desc: "温度", valueType: "number", unit: "℃", value: 88.88 },
      { key: "divisor", desc: "分母", valueType: "number", unit: "℃", value: 0 },
      { key: "pressure", desc: "压力", valueType: "number", unit: "bar", value: 6.5 },
    ],
    ...overrides,
  };
}

function createAuditFixture() {
  const editor = createHeadlessEditor();
  const doc = editor.exportDocument();
  doc.dataSources.connections["conn-1"] = createConnection("conn-1", "冷站连接");
  doc.dataSources.bindings["pump-1"] = {
    nodeId: "pump-1",
    connectionId: "conn-1",
    deviceId: "dev-1",
  };

  const sharedTemplate: MotionEntry = {
    id: "tpl-pump",
    version: "2",
    name: "标准水泵模板",
    kind: "template",
    type: "pump",
    motion: {
      rotation: {
        enabled: true,
        rpm: 20,
        pivotX: 50,
        pivotY: 50,
        direction: "clockwise",
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
      },
    },
  };
  doc.canvas.motion = { purpose: "monitoring", library: [sharedTemplate] };

  doc.dataSources.bindings["rect-illus"] = {
    nodeId: "rect-illus",
    connectionId: "conn-1",
    deviceId: "dev-1",
  };

  const pump1: NodeInstance = {
    id: "pump-1",
    type: "pump",
    name: "循环泵A",
    visual: { ...baseVisual, zIndex: 1 },
    businessData: { dataBindings: [] },
    motionTemplate: { id: "tpl-pump", version: "1" },
    motion: {
      rotation: {
        enabled: true,
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        direction: "clockwise",
        target: { kind: "impeller", partId: "missing-impeller", version: "1" },
        feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
        parameter: {
          target: "rpm",
          source: "linear",
          propertyId: "missing_rpm",
          inputStart: 0,
          inputEnd: 1500,
          outputStart: 0,
          outputEnd: 60,
          followMs: 200,
        },
        fallback: {
          feedback: { expired: "hold" },
        },
      },
      emphasis: validBlink,
    },
  };

  const pump2: NodeInstance = {
    id: "pump-2",
    type: "missing_pump_mat",
    name: "备用泵B",
    visual: { ...baseVisual, x: 260, zIndex: 2 },
    businessData: { dataBindings: [] },
    motionTemplate: { id: "tpl-missing", version: "1" },
    motion: {
      emphasis: validBlink,
      custom: { id: "host.unregistered", version: "1", params: {} },
    },
  };

  const rectIllus: NodeInstance = {
    id: "rect-illus",
    type: "rect",
    name: "示意转块",
    visual: { ...baseVisual, x: 420, zIndex: 3 },
    businessData: { dataBindings: [] },
    motion: {
      rotation: { enabled: true, rpm: 15, pivotX: 50, pivotY: 50, direction: "clockwise" },
      styles: [
        {
          id: "hot-amber",
          name: "高温警告",
          enabled: true,
          priority: 80,
          propertyId: "temp",
          min: 70,
          max: 150,
          fill: "#f59e0b",
        },
        {
          id: "fault-red",
          name: "故障停机",
          enabled: true,
          priority: 100,
          propertyId: "temp",
          min: 80,
          max: 150,
          fill: "#ef4444",
        },
      ],
    },
  };

  doc.nodes.push(pump1, pump2, rectIllus);
  return { doc, materials: [pumpMaterial] };
}

describe("checkMotionPublish canRead guard", () => {
  it("prevents unauthorized live divisor oracle while still reporting literal division by zero and unit drift", () => {
    const editor = createHeadlessEditor();
    const doc = editor.exportDocument();
    doc.dataSources.connections["conn-1"] = createConnection("conn-1", "冷站连接");
    doc.dataSources.bindings["pump-1"] = {
      nodeId: "pump-1",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };
    doc.nodes.push({
      id: "pump-1",
      type: "pump",
      name: "泵1",
      visual: { ...baseVisual },
      businessData: { dataBindings: [] },
      motion: {
        rotation: {
          enabled: true,
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          direction: "clockwise",
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          conditions: {
            device: { connectionId: "conn-1", deviceId: "dev-1" },
            propertyId: "temp",
            op: "gt",
            type: "number",
            values: [1],
            calculation: {
              expression: "A / B",
              unit: "℃",
              inputs: [
                {
                  device: { connectionId: "conn-1", deviceId: "dev-1" },
                  propertyId: "divisor",
                  unit: "℃",
                },
              ],
            },
          },
        },
      },
    });
    const device = createDeviceRecord();
    const lookup = () => device;

    // Without canRead, live value 0 triggers division by zero (existing behavior preserved)
    const unrestricted = checkMotionPublish(doc, { materials: [pumpMaterial], lookup });
    expect(unrestricted.issues).toContainEqual(
      expect.objectContaining({
        code: "calculation",
        detail: expect.stringContaining("division by zero"),
      }),
    );

    // With canRead denying access, live value 0 must NOT be read (no oracle leak)
    const redacted = checkMotionPublish(doc, {
      materials: [pumpMaterial],
      lookup,
      canRead: () => false,
    });
    expect(redacted.issues.some((i) => i.detail.includes("division by zero"))).toBe(false);

    // Metadata unit drift must still be detected when canRead denies value access
    const unitDriftDevice = createDeviceRecord({
      data: [
        { key: "temp", desc: "温度", valueType: "number", unit: "bar", value: 88.88 },
        { key: "divisor", desc: "分母", valueType: "number", unit: "℃", value: 0 },
      ],
    });
    const drifted = checkMotionPublish(doc, {
      materials: [pumpMaterial],
      lookup: () => unitDriftDevice,
      canRead: () => false,
    });
    expect(drifted.issues.some((i) => i.code === "unit" && i.detail.includes("℃ → bar"))).toBe(
      true,
    );

    // Literal division by zero is caught symbolically even when canRead denies access
    const literalNode = doc.nodes[0]!;
    if (
      literalNode.motion?.rotation?.conditions &&
      !("children" in literalNode.motion.rotation.conditions)
    ) {
      literalNode.motion.rotation.conditions.calculation!.expression = "A / 0";
    }
    const literalCheck = checkMotionPublish(doc, {
      materials: [pumpMaterial],
      lookup,
      canRead: () => false,
    });
    expect(
      literalCheck.issues.some(
        (i) => i.code === "calculation" && i.detail.includes("division by zero"),
      ),
    ).toBe(true);
  });
});

describe("auditMotionProjectForAgent", () => {
  it("reports manager, publishCheck, projectPackage, and unmeasured estimated performance risks without mutating document", () => {
    const { doc, materials } = createAuditFixture();
    const before = structuredClone(doc);

    const result = auditMotionProjectForAgent({
      document: doc,
      materials,
      lookupDevice: () => createDeviceRecord(),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(doc).toEqual(before);

    const { data } = result;
    expect(data.readOnlyAudit).toEqual({
      mutatedDocument: false,
      modifiedPublishPolicy: false,
      repairRequiresWriteTool: true,
    });
    expect(data.privacy.credentialsIncluded).toBe(false);
    expect(data.publishCheck.policyModified).toBe(false);
    expect(data.publishCheck.canPublish).toBe(false);

    // Manager evidence (rotation + 2 styles + emphasis on pump-1, emphasis on pump-2)
    expect(data.manager.totalRules).toBeGreaterThanOrEqual(5);
    expect(data.manager.enabledRules).toBeGreaterThanOrEqual(5);
    expect(data.manager.flaggedRows.length).toBeGreaterThan(0);

    // Affected objects and core categories
    const categories = new Set(data.findings.map((f) => f.category));
    expect(categories.has("conflict")).toBe(true);
    expect(categories.has("static_alternative")).toBe(true);
    expect(categories.has("binding")).toBe(true);
    expect(categories.has("package_resource")).toBe(true);
    expect(categories.has("target")).toBe(true);
    expect(categories.has("safety")).toBe(true);
    expect(categories.has("illustration")).toBe(true);
    expect(categories.has("fallback")).toBe(true);

    // Affected nodes include both pump-1 and pump-2
    const affectedIds = data.affectedNodes.map((n) => n.nodeId);
    expect(affectedIds).toContain("pump-1");
    expect(affectedIds).toContain("pump-2");

    // Project package preflight catches missing material, missing part, custom effect, template mismatch & missing ref
    expect(data.projectPackage.readyForExport).toBe(false);
    expect(data.projectPackage.missingResourceCount).toBeGreaterThanOrEqual(1);
    expect(data.projectPackage.missingPartCount).toBeGreaterThanOrEqual(1);
    expect(data.projectPackage.missingExtensionCount).toBeGreaterThanOrEqual(1);
    expect(data.projectPackage.sizeIsEstimate).toBe(true);
    expect(
      data.projectPackage.preflightItems.some((item) => item.kind === "missing_material_resource"),
    ).toBe(true);
    expect(
      data.projectPackage.preflightItems.some((item) => item.kind === "missing_motion_part"),
    ).toBe(true);
    expect(
      data.projectPackage.preflightItems.some((item) => item.kind === "missing_custom_effect"),
    ).toBe(true);
    expect(
      data.projectPackage.preflightItems.some((item) => item.kind === "template_version_mismatch"),
    ).toBe(true);
    expect(
      data.projectPackage.preflightItems.some((item) => item.kind === "missing_template_reference"),
    ).toBe(true);

    // Performance without metrics MUST be marked as estimate, never claiming compliance
    expect(data.performance.evidenceBasis).toBe("estimated");
    expect(data.performance.isEstimate).toBe(true);
    expect(data.performance.hasMeasuredFrameTime).toBe(false);
    expect(data.performance.complianceStatus).toBe("unverified_estimate");
    expect(data.performance.measuredMetrics).toBeNull();
    expect(data.performance.disclaimer).toMatch(/估计/);
  });

  it("distinguishes null-frame-interval metrics as estimated, slow measured metrics as risk_detected, and healthy measured metrics honestly", () => {
    const editor = createHeadlessEditor();
    const doc = editor.exportDocument();
    doc.nodes.push({
      id: "n-1",
      type: "pump",
      name: "简单泵",
      visual: { ...baseVisual },
      businessData: { dataBindings: [] },
    });

    // Null frameIntervalMs -> still estimated
    const nullMetrics = auditMotionProjectForAgent({
      document: doc,
      materials: [pumpMaterial],
      getMotionMetrics: () => ({
        level: "high",
        reason: null,
        activeCount: 2,
        frameIntervalMs: null,
        updateLatencyMs: null,
        degradations: 0,
      }),
    });
    expect(nullMetrics.ok).toBe(true);
    if (nullMetrics.ok) {
      expect(nullMetrics.data.performance.evidenceBasis).toBe("estimated");
      expect(nullMetrics.data.performance.isEstimate).toBe(true);
      expect(nullMetrics.data.performance.hasMeasuredFrameTime).toBe(false);
      expect(nullMetrics.data.performance.complianceStatus).toBe("unverified_estimate");
    }

    // Slow measured metrics -> risk_detected with exact figures
    const slowMetrics = auditMotionProjectForAgent({
      document: doc,
      materials: [pumpMaterial],
      getMotionMetrics: () => ({
        level: "performance",
        reason: "slow",
        activeCount: 48,
        frameIntervalMs: 42.5,
        updateLatencyMs: 135,
        degradations: 2,
      }),
    });
    expect(slowMetrics.ok).toBe(true);
    if (slowMetrics.ok) {
      const perf = slowMetrics.data.performance;
      expect(perf.evidenceBasis).toBe("measured");
      expect(perf.isEstimate).toBe(false);
      expect(perf.hasMeasuredFrameTime).toBe(true);
      expect(perf.complianceStatus).toBe("risk_detected");
      const perfCodes = slowMetrics.data.findings
        .filter((f) => f.source === "performance_metrics")
        .map((f) => f.code);
      expect(perfCodes).toEqual(
        expect.arrayContaining(["slow_frame_interval", "quality_degraded", "high_update_latency"]),
      );
      const serialized = JSON.stringify(slowMetrics.data.findings);
      expect(serialized).toContain("42.5");
      expect(serialized).toContain("135");
    }

    // Healthy measured metrics -> single-session observation, NOT claimed as full scale/soak benchmark
    const healthyMetrics = auditMotionProjectForAgent({
      document: doc,
      materials: [pumpMaterial],
      getMotionMetrics: () => ({
        level: "high",
        reason: null,
        activeCount: 5,
        frameIntervalMs: 12.4,
        updateLatencyMs: 15,
        degradations: 0,
      }),
    });
    expect(healthyMetrics.ok).toBe(true);
    if (healthyMetrics.ok) {
      expect(healthyMetrics.data.performance.evidenceBasis).toBe("measured");
      expect(healthyMetrics.data.performance.complianceStatus).toBe(
        "observed_within_budget_not_benchmarked",
      );
      expect(healthyMetrics.data.performance.disclaimer).toMatch(/单次|五档|长稳/);
    }
  });

  it("detects unsafe SVG, underlay, connection URLs, endpoint query, and oversized packages without leaking secrets", () => {
    const editor = createHeadlessEditor();
    const doc = editor.exportDocument();
    doc.canvas.underlay = {
      kind: "pdf",
      src: "https://user:TOP_SECRET_UNDERLAY_PASS@example.com/plan.pdf?token=UNDERLAY_TOKEN",
      page: 1,
      pageSize: { width: 100, height: 100 },
      width: 100,
      height: 100,
      opacity: 1,
      visible: true,
    };
    doc.dataSources.connections["conn-bad"] = {
      id: "conn-bad",
      name: "异常连接",
      baseUrl: "https://user:TOP_SECRET_CONN_PASS@internal.example.local/api?key=CONN_KEY",
      timeoutMs: 5000,
      auth: { kind: "bearer", credentialRef: "SECRET_REF_XYZ" },
      headers: { Authorization: "Bearer HEADER_SECRET_XYZ" },
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices?raw=1", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
      },
    };
    const unsafeSvgMaterial: MaterialItem = {
      type: "unsafe-svg",
      name: "危险SVG",
      category: "hvac",
      thumbnail: "",
      defaultVisual: {
        width: 80,
        height: 80,
        renderType: "svg",
        src: `${SVG_DATA_PREFIX}${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')}`,
      },
    };
    doc.nodes.push({
      id: "node-unsafe",
      type: "unsafe-svg",
      name: "危险设备",
      visual: { ...baseVisual },
      businessData: { dataBindings: [] },
    });

    const result = auditMotionProjectForAgent({
      document: doc,
      materials: [unsafeSvgMaterial],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const kinds = new Set(result.data.projectPackage.preflightItems.map((i) => i.kind));
    expect(kinds.has("unsafe_svg_resource")).toBe(true);
    expect(kinds.has("unsafe_underlay_src")).toBe(true);
    expect(kinds.has("unsafe_connection_url")).toBe(true);
    expect(kinds.has("unsafe_endpoint_path")).toBe(true);

    const serialized = JSON.stringify(result.data);
    expect(serialized).not.toContain("TOP_SECRET_UNDERLAY_PASS");
    expect(serialized).not.toContain("UNDERLAY_TOKEN");
    expect(serialized).not.toContain("TOP_SECRET_CONN_PASS");
    expect(serialized).not.toContain("CONN_KEY");
    expect(serialized).not.toContain("SECRET_REF_XYZ");
    expect(serialized).not.toContain("HEADER_SECRET_XYZ");
    expect(serialized).not.toContain("internal.example.local");
    expect(result.data.projectPackage.packageLimitBytes).toBe(PROJECT_PACKAGE_LIMIT);
  });

  it("redacts raw values when unauthorized or authPaused and reveals them only when authorized", () => {
    const { doc, materials } = createAuditFixture();
    const readings: ReadingDiagnostic[] = [
      {
        connectionId: "conn-1",
        deviceId: "dev-1",
        propertyId: "temp",
        status: "ok",
        origin: "realtime",
        freshness: "fresh",
      },
      {
        connectionId: "conn-1",
        deviceId: "dev-1",
        propertyId: "runningStatus",
        status: "authPaused",
        origin: "realtime",
        freshness: "fresh",
      },
    ];

    // Default (no canRead) -> completely redacted
    const defaultRedacted = auditMotionProjectForAgent({
      document: doc,
      materials,
      readings,
      lookupDevice: () => createDeviceRecord(),
    });
    expect(defaultRedacted.ok).toBe(true);
    if (defaultRedacted.ok) {
      expect(defaultRedacted.data.privacy.rawValuesRedacted).toBe(true);
      expect(defaultRedacted.data.privacy.redactedInputCount).toBeGreaterThan(0);
      expect(defaultRedacted.data.privacy.authorizedInputCount).toBe(0);
      for (const item of defaultRedacted.data.bindingDiagnostics) {
        expect(item.valueVisible).toBe(false);
        expect("value" in item).toBe(false);
      }
      expect(JSON.stringify(defaultRedacted.data)).not.toContain("88.88");
      expect(JSON.stringify(defaultRedacted.data)).not.toContain("1234.56");
    }

    // Explicit canRead -> temp visible, authPaused runningStatus still redacted
    const authorized = auditMotionProjectForAgent({
      document: doc,
      materials,
      readings,
      canRead: () => true,
      lookupDevice: () => createDeviceRecord(),
    });
    expect(authorized.ok).toBe(true);
    if (authorized.ok) {
      const tempDiag = authorized.data.bindingDiagnostics.find((d) => d.propertyId === "temp");
      const statusDiag = authorized.data.bindingDiagnostics.find(
        (d) => d.propertyId === "runningStatus",
      );
      expect(tempDiag?.valueVisible).toBe(true);
      expect(tempDiag?.value).toBe(88.88);
      expect(statusDiag?.valueVisible).toBe(false);
      expect(statusDiag && "value" in statusDiag).toBe(false);
    }
  });

  it("supports targetIds, categories, severities, limit filters and rejects missing targetIds", () => {
    const { doc, materials } = createAuditFixture();

    const missing = auditMotionProjectForAgent(
      { document: doc, materials, lookupDevice: () => createDeviceRecord() },
      { targetIds: ["does-not-exist"] },
    );
    expect(missing).toMatchObject({
      ok: false,
      status: "failed",
      error: { code: "target_not_found", details: { missingTargetIds: ["does-not-exist"] } },
    });

    const filtered = auditMotionProjectForAgent(
      { document: doc, materials, lookupDevice: () => createDeviceRecord() },
      { targetIds: ["rect-illus"], categories: ["conflict"], severities: ["warning"], limit: 1 },
    );
    expect(filtered.ok).toBe(true);
    if (!filtered.ok) return;
    expect(filtered.data.findings.length).toBeLessThanOrEqual(1);
    for (const f of filtered.data.findings) {
      expect(f.nodeId).toBe("rect-illus");
      expect(f.category).toBe("conflict");
      expect(f.severity).toBe("warning");
    }
    expect(filtered.data.scope.limit).toBe(1);
  });

  it("flags >100 active rules budget and estimates performance risk when unmeasured", () => {
    const editor = createHeadlessEditor();
    const doc = editor.exportDocument();
    for (let i = 0; i < 105; i++) {
      doc.nodes.push({
        id: `p-${i}`,
        type: "rect",
        name: `矩形-${i}`,
        visual: { ...baseVisual, x: i * 10 },
        businessData: { dataBindings: [] },
        motion: {
          rotation: { enabled: true, rpm: 15, pivotX: 50, pivotY: 50, direction: "clockwise" },
        },
      });
    }
    const result = auditMotionProjectForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
      },
      { limit: 200 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.performance.staticLoad.budgetExceeded).toBe(true);
    expect(result.data.performance.evidenceBasis).toBe("estimated");
    expect(
      result.data.findings.some(
        (f) => f.source === "performance_estimate" && f.code === "estimated_performance_risk",
      ),
    ).toBe(true);
    expect(
      result.data.findings.filter((f) => f.source === "publish_check").map((f) => f.code),
    ).toContain("performance");
  });

  it("fails closed on live divisor oracle when canRead is omitted or authPaused, and attributes multi-node package findings", () => {
    const editor = createHeadlessEditor();
    const doc = editor.exportDocument();
    doc.dataSources.connections["conn-1"] = createConnection("conn-1", "冷站连接");
    doc.dataSources.bindings["pump-calc"] = {
      nodeId: "pump-calc",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };
    doc.nodes.push({
      id: "pump-calc",
      type: "pump",
      name: "计算泵",
      visual: { ...baseVisual },
      businessData: { dataBindings: [] },
      motion: {
        rotation: {
          enabled: true,
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          direction: "clockwise",
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          conditions: {
            device: { connectionId: "conn-1", deviceId: "dev-1" },
            propertyId: "temp",
            op: "gt",
            type: "number",
            values: [1],
            calculation: {
              expression: "A / B",
              unit: "℃",
              inputs: [
                {
                  device: { connectionId: "conn-1", deviceId: "dev-1" },
                  propertyId: "divisor",
                  unit: "℃",
                },
              ],
            },
          },
        },
      },
    });
    doc.nodes.push(
      {
        id: "shared-missing-1",
        type: "shared_missing_mat",
        name: "共享缺失1",
        visual: { ...baseVisual, x: 200 },
        businessData: { dataBindings: [] },
      },
      {
        id: "shared-missing-2",
        type: "shared_missing_mat",
        name: "共享缺失2",
        visual: { ...baseVisual, x: 320 },
        businessData: { dataBindings: [] },
      },
    );

    const omittedAuth = auditMotionProjectForAgent({
      document: doc,
      materials: [pumpMaterial],
      lookupDevice: () => createDeviceRecord(),
    });
    expect(omittedAuth.ok).toBe(true);
    if (omittedAuth.ok) {
      expect(omittedAuth.data.findings.some((f) => f.detail.includes("division by zero"))).toBe(
        false,
      );
      const missingMatFinding = omittedAuth.data.findings.find(
        (f) => f.code === "missing_material_resource" && f.detail === "shared_missing_mat",
      );
      expect(missingMatFinding?.affectedNodeIds).toEqual(["shared-missing-1", "shared-missing-2"]);
      const affectedIds = omittedAuth.data.affectedNodes.map((n) => n.nodeId);
      expect(affectedIds).toContain("shared-missing-1");
      expect(affectedIds).toContain("shared-missing-2");
    }

    const authPaused = auditMotionProjectForAgent({
      document: doc,
      materials: [pumpMaterial],
      lookupDevice: () => createDeviceRecord(),
      canRead: () => true,
      readings: [
        {
          connectionId: "conn-1",
          deviceId: "dev-1",
          propertyId: "divisor",
          status: "authPaused",
          origin: "realtime",
          freshness: "fresh",
        },
      ],
    });
    expect(authPaused.ok).toBe(true);
    if (authPaused.ok) {
      expect(authPaused.data.findings.some((f) => f.detail.includes("division by zero"))).toBe(
        false,
      );
    }

    const scopedMulti = auditMotionProjectForAgent(
      {
        document: doc,
        materials: [pumpMaterial],
        lookupDevice: () => createDeviceRecord(),
      },
      { targetIds: ["shared-missing-1"] },
    );
    expect(scopedMulti.ok).toBe(true);
    if (scopedMulti.ok) {
      expect(
        scopedMulti.data.findings.some(
          (f) => f.code === "missing_material_resource" && f.detail === "shared_missing_mat",
        ),
      ).toBe(true);
      expect(scopedMulti.data.affectedNodes.map((n) => n.nodeId)).toEqual(["shared-missing-1"]);
    }
  });

  it("reports accurate conflict tie-break, staticAlternative hints, template-only SVG safety, no nullness oracle, rawValuesRedacted flag, and event-storm risks", () => {
    const editor = createHeadlessEditor();
    const doc = editor.exportDocument();
    doc.dataSources.connections["conn-1"] = createConnection("conn-1", "冷站连接");
    doc.dataSources.bindings["rect-1"] = {
      nodeId: "rect-1",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };

    const unsafeTemplateSvg: MaterialItem = {
      type: "tpl-unsafe-svg",
      name: "模板危险SVG",
      category: "hvac",
      thumbnail: "",
      defaultVisual: {
        width: 80,
        height: 80,
        renderType: "svg",
        src: `${SVG_DATA_PREFIX}${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')}`,
      },
      impeller: { partId: "impeller-1", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
    };
    doc.canvas.motion = {
      purpose: "monitoring",
      library: [
        {
          id: "tpl-only",
          version: "1",
          name: "仅库引用模板",
          kind: "template",
          type: "tpl-unsafe-svg",
          motion: {
            rotation: {
              enabled: true,
              rpm: 15,
              pivotX: 50,
              pivotY: 50,
              direction: "clockwise",
              target: { kind: "impeller", partId: "impeller-1", version: "1" },
              feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
            },
          },
        },
      ],
    };

    doc.nodes.push({
      id: "rect-1",
      type: "rect",
      name: "规则与事件矩形",
      visual: { ...baseVisual },
      businessData: { dataBindings: [] },
      motion: {
        rotation: { enabled: true, rpm: 10, pivotX: 50, pivotY: 50, direction: "clockwise" },
        styles: [
          {
            id: "a",
            name: "A",
            enabled: true,
            priority: 100,
            propertyId: "temp",
            min: 10,
            max: 50,
            fill: "#111111",
          },
          {
            id: "b",
            name: "B",
            enabled: true,
            priority: 100,
            propertyId: "temp",
            min: 20,
            max: 60,
            fill: "#222222",
          },
        ],
        events: [
          {
            id: "ev-a",
            event: "start",
            color: "#ff9900",
            sourceId: "rect-1",
            sourceRuleId: "ev-b",
            retrigger: "queue",
            limit: 8,
          },
          {
            id: "ev-b",
            event: "start",
            color: "#ff9900",
            sourceId: "rect-1",
            sourceRuleId: "ev-a",
          },
        ],
      },
    });

    const nullDevice = createDeviceRecord({
      data: [{ key: "temp", desc: "温度", valueType: "number", unit: "℃", value: null }],
    });
    const result = auditMotionProjectForAgent({
      document: doc,
      materials: [unsafeTemplateSvg],
      canRead: () => false,
      lookupDevice: () => nullDevice,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // 1. Tie-break explanation says earlier wins, NOT later ("后序")
    const conflict = result.data.findings.find((f) => f.category === "conflict");
    expect(conflict?.explanation).toContain("同优先级靠前");
    expect(conflict?.explanation).not.toContain("后序");

    // 2. staticAlternative hint on non-device-state node does NOT claim motion.style.upsert adds signalText
    const staticRot = result.data.findings.find(
      (f) => f.category === "static_alternative" && f.ruleKind === "rotation",
    );
    expect(staticRot?.repairHint.actionKind).toBe("manual_repair");
    expect(staticRot?.repairHint.suggestedTool).toBeUndefined();

    // 3. Template-only unsafe SVG is caught even with zero referencing nodes
    expect(
      result.data.projectPackage.preflightItems.some(
        (item) =>
          item.kind === "unsafe_svg_resource" && item.resourceRef.includes("tpl-unsafe-svg"),
      ),
    ).toBe(true);

    // 4. Unauthorized absent reading does NOT probe prop.value === null ("empty" oracle blocked)
    expect(result.data.bindingDiagnostics.length).toBeGreaterThan(0);
    for (const diag of result.data.bindingDiagnostics) {
      expect(diag.valueVisible).toBe(false);
      expect(diag.quality).toBe("waiting");
      expect("value" in diag).toBe(false);
    }

    // 5. Event-storm burst and cycle are detected on rect-1
    expect(
      result.data.findings.some((f) => f.code === "event_storm_risk" && f.nodeId === "rect-1"),
    ).toBe(true);
    expect(
      result.data.findings.some((f) => f.code === "event_cycle" && f.nodeId === "rect-1"),
    ).toBe(true);

    // 6. rawValuesRedacted is true even when 0 inputs are in scope under deny-all canRead
    const emptyDoc = createHeadlessEditor().exportDocument();
    const emptyRes = auditMotionProjectForAgent({
      document: emptyDoc,
      materials: [],
      canRead: () => false,
    });
    expect(emptyRes.ok).toBe(true);
    if (emptyRes.ok) {
      expect(emptyRes.data.privacy.rawValuesRedacted).toBe(true);
    }
  });
});
