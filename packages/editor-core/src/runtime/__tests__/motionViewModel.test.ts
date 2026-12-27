// @vitest-environment node
import { describe, expect, it } from "vitest";

import { validateEditorDocument } from "../../commands/documentValue";
import { createHeadlessEditor } from "../../headless";
import type { EditorDocument, MaterialItem, NodeInstance } from "../../types/schema";
import { registerMotionEffect } from "../customEffect";
import { inspectMotion } from "../motionDiagnostics";
import {
  areCopyPlanRowsEqual,
  buildRedirectedEventRules,
  clearSequenceStepPredecessor,
  collectMotionManagerFilterOptions,
  collectSelectionRebindGroups,
  countMotionManagerTriggerIssues,
  countMotionOrchestrationIssues,
  decodeEventRedirectValue,
  encodeEventRedirectValue,
  filterMotionManagerRows,
  filterMotionManagerSequenceSteps,
  groupMotionManagerRows,
  listEventRedirectCandidates,
  listMotionRules,
  listSceneMotionRules,
  listSequenceOrchestrationItems,
  listTravelMotionRules,
  motionKey,
  projectMotionManagerSequenceSteps,
  projectSelectionMotionNotice,
  resolveMotionManagerBatchScope,
  summarizeMotionManagerRows,
  summarizeMotionPublishIssues,
} from "../motionManager";
import { motionRuleKeyToTargetRuleId } from "../motionUiHelpers";
import {
  createDefaultMotionRule,
  motionPickerCatalog,
  type MotionPickerChoice,
} from "../motionPicker";
import { evaluateNodeMotionHealth, projectNodeMotionSummary } from "../motionViewModel";
import { DEFAULT_PIPE_FLOW_SPEED } from "../pipeFlow";
import {
  buildSceneEventRules,
  createSceneEventDraft,
  sceneTransitionTargets,
} from "../sceneEditorState";
import {
  buildSequenceStep,
  createSequenceStepDraft,
  resolveSequenceDraftVisibility,
} from "../sequenceEditorState";
import type { SimulationRow } from "../simulation";
import { buildTravelRule, createTravelDraft, listTravelEditorOptions } from "../travelEditorState";

const pumpMaterial: MaterialItem = {
  type: "pump",
  name: "循环泵",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "svg" },
  impeller: {
    partId: "impeller-1",
    version: "1",
    pivotX: 50,
    pivotY: 50,
    radius: 30,
    rpm: 30,
    direction: "clockwise",
  },
};

function createBaseDoc(
  purpose: NonNullable<EditorDocument["canvas"]["motion"]>["purpose"] = "monitoring",
): EditorDocument {
  const doc = createHeadlessEditor().exportDocument();
  doc.canvas.motion = { purpose };
  doc.dataSources.connections["conn-1"] = {
    id: "conn-1",
    name: "冷站连接",
    baseUrl: "https://example.local/api",
    timeoutMs: 5000,
    auth: { kind: "none" },
    headers: {},
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };
  return doc;
}

function makeNode(
  overrides: Partial<NodeInstance> & Pick<NodeInstance, "id" | "type">,
): NodeInstance {
  return {
    name: overrides.id,
    visual: {
      x: 0,
      y: 0,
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
      strokeWidth: 2,
    },
    businessData: { dataBindings: [] },
    ...overrides,
  };
}

describe("projectNodeMotionSummary", () => {
  it("returns an empty summary with empty health when node has no motion", () => {
    const doc = createBaseDoc("monitoring");
    const node = makeNode({ id: "pump-1", type: "pump", name: "1# 循环泵" });
    doc.nodes.push(node);

    const summary = projectNodeMotionSummary(node, {
      document: doc,
      materials: [pumpMaterial],
      locale: "zh",
    });

    expect(summary.nodeId).toBe("pump-1");
    expect(summary.nodeType).toBe("pump");
    expect(summary.hasMotion).toBe(false);
    expect(summary.totalCount).toBe(0);
    expect(summary.entries).toEqual([]);
    expect(summary.styleGroup).toBeNull();
    expect(summary.items).toEqual([]);
    expect(summary.health.status).toBe("empty");
    expect(summary.health.guidance).toEqual([]);
  });

  it("projects aggregated styles sorted by priority descending with color previews and independent rotation/transform items", () => {
    const doc = createBaseDoc("process");
    const rect = makeNode({
      id: "rect-1",
      type: "rect",
      name: "状态块",
      motion: {
        styles: [
          {
            id: "run-ok",
            name: "正常运行",
            enabled: true,
            priority: 50,
            propertyId: "run",
            equals: true,
            fill: "#16a34a",
          },
          {
            id: "fault-red",
            name: "故障告警",
            enabled: true,
            priority: 100,
            propertyId: "fault",
            equals: true,
            device: { connectionId: "conn-1", deviceId: "dev-2" },
            fill: "#dc2626",
            alternateWith: "#991b1b",
            periodMs: 800,
            fallback: { expired: "alert" },
          },
          {
            id: "temp-high",
            name: "温度偏高",
            enabled: false,
            priority: 50,
            propertyId: "temp",
            min: 60,
            max: 100,
            stroke: "#f59e0b",
          },
        ],
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
        },
        transform: {
          kind: "breathe",
          enabled: true,
          target: "body",
          periodMs: 1200,
          alternate: true,
          additional: [
            {
              kind: "scale",
              enabled: true,
              target: "whole",
              periodMs: 2000,
              alternate: true,
              uniform: true,
              x: 1.2,
              y: 1.2,
              pivotX: 25,
              pivotY: 50,
              composition: "replace",
              priority: 10,
            },
          ],
        },
      },
    });
    doc.nodes.push(rect);
    doc.dataSources.bindings["rect-1"] = {
      nodeId: "rect-1",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };

    const summary = projectNodeMotionSummary(rect, {
      document: doc,
      locale: "zh",
    });

    expect(summary.hasMotion).toBe(true);
    expect(summary.totalCount).toBe(6);
    expect(summary.entries.map((e) => e.id)).toEqual([
      "styles",
      "rotation",
      "transform:0",
      "transform:1",
    ]);

    expect(summary.styleGroup).not.toBeNull();
    expect(summary.styleGroup?.count).toBe(3);
    expect(summary.styleGroup?.enabledCount).toBe(2);
    expect(summary.styleGroup?.status).toBe("live");
    expect(summary.styleGroup?.rules.map((r) => r.ruleId)).toEqual([
      "fault-red",
      "run-ok",
      "temp-high",
    ]);
    expect(summary.styleGroup?.rules[0]).toMatchObject({
      id: "styles:fault-red",
      sourceIndex: 1,
      title: "故障告警",
      priority: 100,
      conditionSummary: "fault = true",
      driveSummary: "跨设备 · conn-1/dev-2.fault",
      colorPreview: "#dc2626",
      secondaryColor: "#991b1b",
      status: "live",
      advancedCount: 3, // cross-device + fallback + alternating color
    });
    expect(summary.styleGroup?.rules[1]).toMatchObject({
      id: "styles:run-ok",
      sourceIndex: 0,
      conditionSummary: "run = true",
      driveSummary: "当前设备 · run",
      colorPreview: "#16a34a",
      status: "live",
      advancedCount: 0,
    });
    expect(summary.styleGroup?.rules[2]).toMatchObject({
      id: "styles:temp-high",
      sourceIndex: 2,
      conditionSummary: "temp ∈ [60, 100]",
      colorPreview: "#f59e0b",
      status: "disabled",
      advancedCount: 0,
    });

    const rotation = summary.items.find((i) => i.id === "rotation");
    expect(rotation).toMatchObject({
      slot: "rotation",
      kind: "rotation",
      driveSummary: "示意 · 30 rpm",
      status: "simulated",
      canToggle: true,
      canPreview: true,
      advancedCount: 0,
    });

    const t0 = summary.items.find((i) => i.id === "transform:0");
    const t1 = summary.items.find((i) => i.id === "transform:1");
    expect(t0).toMatchObject({
      slot: "transform",
      kind: "transform",
      subKind: "breathe",
      ruleIndex: 0,
      status: "simulated",
      canToggle: true,
      canPreview: true,
      advancedCount: 0,
    });
    expect(t1).toMatchObject({
      slot: "transform",
      kind: "transform",
      subKind: "scale",
      ruleIndex: 1,
      status: "simulated",
      advancedCount: 4, // composition replace + priority 10 + target whole + non-default pivotX 25
    });
  });

  it("projects all remaining motion kinds (rangeFill, mechanical, emphasis, trace, travel, events, flow, custom)", () => {
    const unregister = registerMotionEffect({
      id: "spark",
      version: "1.0",
      label: "火花特效",
      targets: ["rect"],
      fields: [{ key: "intensity", label: "强度", min: 0, max: 1, initial: 0.5, bindable: true }],
      create: () => ({ frame: () => null, dispose: () => {} }),
      staticFrame: () => null,
    });
    try {
      const doc = createBaseDoc("process");
      const pipe = makeNode({
        id: "pipe-1",
        type: "pipe_path",
        name: "主供水管",
        geometryData: {
          kind: "pipe_path",
          points: [
            { x: 0, y: 0 },
            { x: 200, y: 0 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: false,
          flowEnabled: true,
          flowBinding: { connectionId: "conn-1", deviceId: "dev-p", propertyId: "flow_on" },
          flowSpeedMode: "value",
          flowSpeedBinding: { connectionId: "conn-1", deviceId: "dev-p", propertyId: "rate" },
          flowReverseValues: [-1],
          flowStyle: { kind: "arrows", color: "#22c55e", width: 4, spacing: 24, reverse: true },
        },
        motion: {
          trace: {
            enabled: true,
            color: "#06b6d4",
            width: 3,
            start: 10,
            progress: 90,
            length: 25,
            reverse: true,
          },
        },
      });
      const rich = makeNode({
        id: "rect-all",
        type: "rect",
        name: "综合节点",
        motion: {
          rangeFill: {
            kind: "level",
            enabled: true,
            propertyId: "level",
            min: 0,
            max: 100,
            unit: "%",
            amplitude: 3,
            speed: 1,
            reverse: true,
            fallback: { empty: "hold" },
            parts: { wave: { kind: "rect", data: "0 0 100 100" } },
          },
          mechanical: {
            kind: "belt",
            enabled: true,
            propertyId: "run",
            speedPropertyId: "beltSpeed",
            axis: "x",
            texture: "bars",
            spacing: 20,
            reverse: false,
            speed: 40,
            device: { connectionId: "conn-1", deviceId: "dev-belt" },
          },
          emphasis: {
            enabled: true,
            kind: "glow",
            target: "outline",
            radius: 10,
            intensity: 0.8,
            frequency: 1.5,
            count: 5,
            color: "#f97316",
          },
          travel: {
            enabled: true,
            mode: "demo",
            pathId: "pipe-1",
            follow: false,
            offset: 12,
            end: 80,
            durationMs: 4000,
            loop: true,
          },
          events: [
            {
              id: "ev-click",
              event: "click",
              color: "#3b82f6",
              durationMs: 500,
              retrigger: "restart",
              limit: 2,
            },
            {
              id: "ev-sweep",
              event: "scene-enter",
              effect: "sweep",
              color: "#ffffff",
              delayMs: 300,
              durationMs: 1200,
              maskLeft: 10,
              maskRight: 10,
            },
          ],
          custom: {
            id: "spark",
            version: "1.0",
            params: { intensity: { propertyId: "sparkLevel" } },
          },
        },
      });
      doc.nodes.push(pipe, rich);
      doc.dataSources.bindings["rect-all"] = {
        nodeId: "rect-all",
        connectionId: "conn-1",
        deviceId: "dev-1",
      };

      const pipeSummary = projectNodeMotionSummary(pipe, { document: doc, locale: "zh" });
      expect(pipeSummary.items.map((item) => item.id)).toEqual(["flow", "trace"]);
      expect(pipeSummary.items[0]).toMatchObject({
        id: "flow",
        slot: "flow",
        kind: "flow",
        subKind: "arrows",
        driveSummary: "跨设备 · conn-1/dev-p.flow_on",
        status: "live",
        canToggle: true,
        canPreview: false,
        advancedCount: 3, // flowSpeedBinding + flowReverseValues + flowStyle.reverse
      });
      expect(pipeSummary.items[1]).toMatchObject({
        id: "trace",
        slot: "trace",
        kind: "trace",
        driveSummary: "示意 · 10%→90%",
        status: "simulated",
        canToggle: true,
        canPreview: false,
        advancedCount: 3, // non-default start/progress + length>0 + reverse
      });

      const richSummary = projectNodeMotionSummary(rich, { document: doc, locale: "zh" });
      expect(richSummary.items.map((item) => item.id)).toEqual([
        "rangeFill",
        "mechanical",
        "emphasis",
        "travel",
        "events:ev-click",
        "events:ev-sweep",
        "custom",
      ]);

      expect(richSummary.items[0]).toMatchObject({
        id: "rangeFill",
        subKind: "level",
        status: "live",
        canPreview: true,
        advancedCount: 3, // fallback + parts + reverse
      });
      expect(richSummary.items[1]).toMatchObject({
        id: "mechanical",
        subKind: "belt",
        driveSummary: "跨设备 · conn-1/dev-belt.run / beltSpeed",
        status: "live",
        canPreview: true,
        advancedCount: 2, // device + speedPropertyId
      });
      expect(richSummary.items[2]).toMatchObject({
        id: "emphasis",
        subKind: "glow",
        status: "simulated",
        canPreview: false,
        advancedCount: 2, // non-default target outline + count != 3
      });
      expect(richSummary.items[3]).toMatchObject({
        id: "travel",
        subKind: "demo",
        driveSummary: "示意 · 4000 ms",
        status: "simulated",
        canPreview: false,
        advancedCount: 3, // offset + end + !follow
      });
      expect(richSummary.items[4]).toMatchObject({
        id: "events:ev-click",
        ruleId: "ev-click",
        ruleIndex: 0,
        status: "live",
        advancedCount: 2, // retrigger + limit
      });
      expect(richSummary.items[5]).toMatchObject({
        id: "events:ev-sweep",
        ruleId: "ev-sweep",
        ruleIndex: 1,
        status: "simulated",
        advancedCount: 2, // delayMs>0 + sweep masks
      });
      expect(richSummary.items[6]).toMatchObject({
        id: "custom",
        title: "火花特效",
        driveSummary: "当前设备 · sparkLevel",
        status: "live",
        supportsToggle: false,
        canToggle: false,
        canPreview: false,
        advancedCount: 0,
      });
    } finally {
      unregister();
    }
  });

  it("enforces status precedence error > pending > disabled > simulated / live", () => {
    const doc = createBaseDoc("process");

    // 1. error beats pending and disabled (missing impeller part + empty feedback + enabled:false)
    const pumpError = makeNode({
      id: "pump-err",
      type: "pump",
      motion: {
        rotation: {
          enabled: false,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "missing-part", version: "99" },
          feedback: {},
        },
      },
    });
    doc.nodes.push(pumpError);
    const errSummary = projectNodeMotionSummary(pumpError, {
      document: doc,
      materials: [pumpMaterial],
    });
    expect(errSummary.items[0]?.status).toBe("error");
    expect(errSummary.items[0]?.statusReasonCode).toBe("missing_part");
    expect(errSummary.items[0]?.canToggle).toBe(false);

    // 2. pending beats disabled (unbound device + enabled:false)
    const pumpPending = makeNode({
      id: "pump-pending",
      type: "pump",
      motion: {
        rotation: {
          enabled: false,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: { propertyId: "run", running: true },
        },
      },
    });
    doc.nodes.push(pumpPending);
    const pendingSummary = projectNodeMotionSummary(pumpPending, {
      document: doc,
      materials: [pumpMaterial],
    });
    expect(pendingSummary.items[0]?.status).toBe("pending");
    expect(pendingSummary.items[0]?.statusReasonCode).toBe("missing_device_binding");
    expect(pendingSummary.items[0]?.canToggle).toBe(false);

    // 3. disabled beats live/simulated when fully configured & enabled:false
    doc.dataSources.bindings["pump-pending"] = {
      nodeId: "pump-pending",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };
    const disabledSummary = projectNodeMotionSummary(pumpPending, {
      document: doc,
      materials: [pumpMaterial],
    });
    expect(disabledSummary.items[0]?.status).toBe("disabled");
    expect(disabledSummary.items[0]?.canToggle).toBe(true);

    // 4. live when enabled & bound, simulated when diagnostic report is in simulation context
    const pumpLive: NodeInstance = {
      ...pumpPending,
      motion: {
        rotation: {
          ...pumpPending.motion!.rotation!,
          enabled: true,
        },
      },
    };
    const liveSummary = projectNodeMotionSummary(pumpLive, {
      document: doc,
      materials: [pumpMaterial],
    });
    expect(liveSummary.items[0]?.status).toBe("live");
    expect(liveSummary.items[0]?.driveSummary).toBe("当前设备 · run");

    const simReport = inspectMotion(
      pumpLive,
      { target: undefined, body: undefined },
      undefined,
      undefined,
      {},
      { bindings: doc.dataSources.bindings },
      "simulation",
      false,
      "full",
    );
    const simSummary = projectNodeMotionSummary(pumpLive, {
      document: doc,
      materials: [pumpMaterial],
      report: simReport,
    });
    expect(simSummary.items[0]?.status).toBe("simulated");
    expect(simSummary.items[0]?.statusReasonCode).toBe("ok_simulated");
  });

  it("evaluates health guidance for missing bindings, purpose-blocked illustration, broken refs, and unregistered custom effects", () => {
    const doc = createBaseDoc("monitoring");
    const node = makeNode({
      id: "rect-health",
      type: "rect",
      motion: {
        styles: [
          {
            id: "s1",
            name: "运行态",
            enabled: false,
            priority: 50,
            propertyId: "run",
            equals: true,
            fill: "#16a34a",
          },
        ],
        transform: {
          kind: "breathe",
          enabled: true,
          target: "body",
          periodMs: 1200,
          alternate: true,
        },
        travel: {
          enabled: true,
          mode: "demo",
          pathId: "non-existent-pipe",
          follow: true,
          offset: 0,
          end: 100,
          durationMs: 3000,
          loop: false,
        },
        events: [
          {
            id: "e1",
            event: "click",
            sourceId: "deleted-node",
            color: "#3b82f6",
          },
        ],
        custom: {
          id: "unknown-fx",
          version: "2.0",
          params: { speed: 1 },
        },
      },
    });
    doc.nodes.push(node);

    const health = evaluateNodeMotionHealth(node, { document: doc, locale: "en" });

    expect(health.status).toBe("error");
    expect(health.hasError).toBe(true);
    expect(health.hasPending).toBe(true);
    expect(health.missingDeviceBinding).toBe(true);
    expect(health.illustrationBlockedByPurpose).toBe(true);
    expect(health.hasBrokenReference).toBe(true);
    expect(health.hasUnregisteredCustomEffect).toBe(true);
    expect(health.allowsIllustration).toBe(false);

    const codes = health.guidance.map((g) => g.code);
    expect(codes).toContain("broken_path_ref");
    expect(codes).toContain("broken_event_source");
    expect(codes).toContain("unregistered_custom_effect");
    expect(codes).toContain("missing_device_binding");
    expect(codes).toContain("illustration_blocked_by_purpose");

    const bindingGuidance = health.guidance.find((g) => g.code === "missing_device_binding");
    expect(bindingGuidance?.actions).toEqual(["bind_device", "use_independent_source"]);
    const purposeGuidance = health.guidance.find(
      (g) => g.code === "illustration_blocked_by_purpose",
    );
    expect(purposeGuidance?.actions).toEqual(["switch_canvas_purpose"]);
  });

  it("counts rotation advanced settings accurately and detects broken connections, meter point errors, and runtime degradation", () => {
    const doc = createBaseDoc("monitoring");
    const meter = makeNode({
      id: "meter-1",
      type: "flow_meter",
      motion: {
        rangeFill: {
          kind: "meter",
          enabled: true,
          propertyId: "flow",
          min: 0,
          max: 100,
          unit: "m³/h",
          pivotX: 40,
          pivotY: 60,
          startAngle: 135,
          endAngle: 405,
          precision: 1,
          durationMs: 300,
          pointId: "deleted-binding",
        },
      },
    });
    const advancedPump = makeNode({
      id: "pump-adv",
      type: "pump",
      motion: {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 42,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          conditions: {
            op: "eq",
            device: { connectionId: "conn-1", deviceId: "dev-1" },
            propertyId: "run",
            type: "boolean",
            values: [true],
          },
          trigger: { mode: "enter", enterMs: 1000 },
          directionInput: {
            device: { connectionId: "conn-1", deviceId: "dev-1" },
            propertyId: "dir",
            source: "direct",
            points: "",
          },
          parameter: {
            source: "curve",
            target: "rpm",
            propertyId: "freq",
            device: { connectionId: "conn-1", deviceId: "dev-2" },
            followMs: 400,
            followEasing: "easeInOut",
            points: "0:0,50:60",
          },
          fallback: {
            parameter: { expired: "hold" },
          },
        },
      },
    });
    const brokenConnNode = makeNode({
      id: "rect-conn",
      type: "rect",
      motion: {
        styles: [
          {
            id: "s-bad-conn",
            name: "断连样式",
            enabled: true,
            priority: 10,
            propertyId: "run",
            equals: true,
            device: { connectionId: "removed-conn", deviceId: "dev-x" },
            fill: "#ef4444",
          },
        ],
      },
    });
    doc.nodes.push(meter, advancedPump, brokenConnNode);
    doc.dataSources.bindings["meter-1"] = {
      nodeId: "meter-1",
      connectionId: "conn-1",
      deviceId: "dev-m",
    };
    doc.dataSources.bindings["pump-adv"] = {
      nodeId: "pump-adv",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };

    const meterSummary = projectNodeMotionSummary(meter, { document: doc });
    expect(meterSummary.items[0]).toMatchObject({
      status: "error",
      statusReasonCode: "missing_meter_point",
      advancedCount: 2, // custom pivot + pointId
    });
    expect(meterSummary.health.guidance.map((g) => g.code)).toContain("missing_meter_point");

    const advSummary = projectNodeMotionSummary(advancedPump, {
      document: doc,
      materials: [pumpMaterial],
    });
    expect(advSummary.items[0]).toMatchObject({
      status: "live",
      // independent source + fallback + directionInput + conditions + trigger + curve/follow param + custom pivot = 7
      advancedCount: 7,
    });

    const brokenSummary = projectNodeMotionSummary(brokenConnNode, { document: doc });
    expect(brokenSummary.styleGroup?.status).toBe("error");
    expect(brokenSummary.styleGroup?.statusReasonCode).toBe("broken_connection");
    expect(brokenSummary.health.guidance.map((g) => g.code)).toContain("broken_connection_ref");

    // Runtime degraded report escalates a valid bound rule to error
    const degradedReport = inspectMotion(
      advancedPump,
      {
        target: {
          value: true,
          issue: undefined,
          numeric: 50,
          numericIssue: "expired",
          directionValue: undefined,
          part: true,
          delayed: false,
        },
        body: {
          moving: true,
          degrees: 45,
          current: 30,
          elapsedMs: 500,
          ended: undefined,
          angle: false,
        },
      },
      undefined,
      {},
      {},
      { bindings: doc.dataSources.bindings },
      "live",
      false,
      "full",
    );
    const degradedSummary = projectNodeMotionSummary(advancedPump, {
      document: doc,
      materials: [pumpMaterial],
      report: degradedReport,
    });
    expect(degradedSummary.items[0]?.status).toBe("error");
    expect(degradedSummary.items[0]?.statusReasonCode).toBe("runtime_degraded");
  });

  it("does not falsely flag bound custom effects whose numeric range excludes 0, and formats pipe flow speed in px/s", () => {
    const unregister = registerMotionEffect({
      id: "pressure-wave",
      version: "1.0",
      label: "压力波",
      targets: ["rect"],
      fields: [{ key: "bar", label: "压力", min: 10, max: 100, initial: 50, bindable: true }],
      create: () => ({ frame: () => null, dispose: () => {} }),
      staticFrame: () => null,
    });
    try {
      const doc = createBaseDoc("process");
      const rect = makeNode({
        id: "rect-custom-range",
        type: "rect",
        motion: {
          custom: {
            id: "pressure-wave",
            version: "1.0",
            params: { bar: { propertyId: "pressure" } },
          },
        },
      });
      const pipe = makeNode({
        id: "pipe-illustrative",
        type: "pipe_path",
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
          flowEnabled: true,
        },
      });
      doc.nodes.push(rect, pipe);
      doc.dataSources.bindings["rect-custom-range"] = {
        nodeId: "rect-custom-range",
        connectionId: "conn-1",
        deviceId: "dev-1",
      };

      const customSummary = projectNodeMotionSummary(rect, { document: doc, locale: "zh" });
      expect(customSummary.items[0]).toMatchObject({
        id: "custom",
        status: "live",
        statusReasonCode: "ok_live",
        driveSummary: "当前设备 · pressure",
      });

      const pipeSummary = projectNodeMotionSummary(pipe, { document: doc, locale: "zh" });
      expect(pipeSummary.items[0]).toMatchObject({
        id: "flow",
        status: "simulated",
        driveSummary: `示意 · ${DEFAULT_PIPE_FLOW_SPEED} px/s`,
      });
    } finally {
      unregister();
    }
  });
});

const valveMaterial: MaterialItem = {
  type: "valve",
  name: "调节阀",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 60, height: 60, renderType: "svg" },
  valveHandle: { partId: "handle-1", version: "1", pivotX: 50, pivotY: 50, radius: 24 },
};

const towerMaterial: MaterialItem = {
  type: "cooling_tower",
  name: "冷却塔",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "svg" },
  impeller: { partId: "fan-1", version: "1", pivotX: 50, pivotY: 40, radius: 28, rpm: 24 },
};

const allTestMaterials: MaterialItem[] = [
  pumpMaterial,
  valveMaterial,
  towerMaterial,
  {
    type: "chiller",
    name: "冷水主机",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 120, height: 80, renderType: "svg" },
  },
  {
    type: "power_cabinet",
    name: "配电柜",
    category: "electrical",
    thumbnail: "",
    defaultVisual: { width: 80, height: 100, renderType: "svg" },
  },
  {
    type: "flow_meter",
    name: "流量计",
    category: "sensor",
    thumbnail: "",
    defaultVisual: { width: 60, height: 60, renderType: "svg" },
  },
  {
    type: "air_receiver_tank",
    name: "储气罐",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 80, height: 100, renderType: "svg" },
  },
  {
    type: "air_compressor",
    name: "空压机",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 100, height: 80, renderType: "svg" },
  },
  {
    type: "air_dryer",
    name: "冷干机",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 80, height: 80, renderType: "svg" },
  },
];

function applyDefaultRuleToNode(
  node: NodeInstance,
  result: NonNullable<ReturnType<typeof createDefaultMotionRule>>,
): NodeInstance {
  if (result.kind === "flow") {
    return {
      ...node,
      geometryData: node.geometryData ? { ...node.geometryData, ...result.flowPatch } : undefined,
    };
  }
  const nextMotion = { ...node.motion };
  switch (result.kind) {
    case "rotation":
      nextMotion.rotation = result.rotation;
      break;
    case "styles":
      nextMotion.styles = result.styles;
      break;
    case "transform":
      nextMotion.transform = result.transform;
      break;
    case "rangeFill":
      nextMotion.rangeFill = result.rangeFill;
      break;
    case "mechanical":
      nextMotion.mechanical = result.mechanical;
      break;
    case "emphasis":
      nextMotion.emphasis = result.emphasis;
      break;
    case "trace":
      nextMotion.trace = result.trace;
      break;
    case "travel":
      nextMotion.travel = result.travel;
      break;
    case "events":
      nextMotion.events = result.events;
      break;
    case "custom":
      nextMotion.custom = result.custom;
      break;
  }
  return { ...node, motion: nextMotion };
}

describe("motionPickerCatalog and createDefaultMotionRule", () => {
  it("groups recommended and all effects, supports bilingual search, and marks configured singletons without flagging multi-instance slots", () => {
    const doc = createBaseDoc("process");
    const pipe = makeNode({
      id: "pipe-1",
      type: "pipe_path",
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
    });
    const rect = makeNode({
      id: "rect-1",
      type: "rect",
      motion: {
        rotation: { enabled: true, direction: "clockwise", rpm: 15, pivotX: 50, pivotY: 50 },
        emphasis: {
          enabled: true,
          kind: "glow",
          target: "marker",
          radius: 8,
          intensity: 0.7,
          frequency: 1,
          count: 3,
          color: "#ff9900",
        },
        styles: [
          {
            id: "s1",
            name: "状态 1",
            enabled: false,
            priority: 50,
            propertyId: "run",
            equals: true,
            fill: "#16a34a",
          },
        ],
        transform: {
          kind: "breathe",
          enabled: true,
          target: "body",
          periodMs: 1200,
          alternate: true,
        },
      },
    });
    doc.nodes.push(pipe, rect);

    const catalog = motionPickerCatalog({
      node: rect,
      document: doc,
      materials: allTestMaterials,
      locale: "zh",
    });

    expect(catalog.available).toBe(true);
    expect(catalog.groups.map((g) => g.id)).toEqual(["recommended", "effects"]);

    const rotationItem = catalog.items.find((i) => i.choice === "rotation");
    const indicatorItem = catalog.items.find((i) => i.choice === "indicator");
    const emphasisItem = catalog.items.find((i) => i.choice === "emphasis");
    const stylesItem = catalog.items.find((i) => i.choice === "styles");
    const pulseItem = catalog.items.find((i) => i.choice === "pulse");
    const travelItem = catalog.items.find((i) => i.choice === "travel");
    const eventsItem = catalog.items.find((i) => i.choice === "events");

    expect(rotationItem).toMatchObject({
      singleton: true,
      configured: true,
      existingRuleId: "rotation",
    });
    expect(indicatorItem).toMatchObject({
      singleton: true,
      configured: true,
      existingRuleId: "rotation",
    });
    expect(emphasisItem).toMatchObject({
      singleton: true,
      configured: true,
      existingRuleId: "emphasis",
    });
    // Multi-instance slots never get marked configured:true so picker appends instead of redirecting
    expect(stylesItem).toMatchObject({
      singleton: false,
      configured: false,
      existingCount: 1,
    });
    expect(pulseItem).toMatchObject({
      singleton: false,
      configured: false,
      existingCount: 1,
    });
    expect(travelItem).toMatchObject({
      singleton: true,
      configured: false,
      existingRuleId: null,
    });
    expect(eventsItem).toMatchObject({
      singleton: false,
      configured: false,
    });

    // Bilingual search works in English even under zh locale
    const filtered = motionPickerCatalog({
      node: rect,
      document: doc,
      materials: allTestMaterials,
      query: "breathe",
      locale: "zh",
    });
    expect(filtered.items.map((i) => i.choice)).toContain("breathe");
  });

  it("creates schema-valid default rules for every supported choice across bound/unbound nodes and monitoring/process purposes", () => {
    const unregister = registerMotionEffect({
      id: "halo",
      version: "1.0",
      label: "光环",
      targets: ["rect"],
      fields: [{ key: "speed", label: "速度", min: 0, max: 10, initial: 2 }],
      create: () => ({ frame: () => null, dispose: () => {} }),
      staticFrame: () => null,
    });
    try {
      const nodeSpecs: Array<{
        type: string;
        geometryData?: NodeInstance["geometryData"];
        extraChoices?: MotionPickerChoice[];
      }> = [
        { type: "rect" },
        { type: "pump" },
        { type: "valve" },
        { type: "cooling_tower" },
        { type: "chiller" },
        { type: "power_cabinet" },
        { type: "flow_meter" },
        { type: "air_receiver_tank" },
        { type: "air_compressor" },
        { type: "air_dryer" },
        {
          type: "pipe_path",
          geometryData: {
            kind: "pipe_path",
            points: [
              { x: 0, y: 0 },
              { x: 120, y: 0 },
            ],
            cornerRadius: 0,
            dashed: false,
            arrowStart: false,
            arrowEnd: false,
          },
        },
      ];

      let validatedCount = 0;
      for (const purpose of ["monitoring", "process"] as const) {
        for (const bound of [false, true]) {
          for (const spec of nodeSpecs) {
            const doc = createBaseDoc(purpose);
            const pathRef = makeNode({
              id: "ref-pipe",
              type: "pipe_path",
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
            });
            const target = makeNode({
              id: `node-${spec.type}`,
              type: spec.type,
              geometryData: spec.geometryData,
            });
            doc.nodes.push(pathRef, target);
            if (bound && spec.type !== "pipe_path") {
              doc.dataSources.bindings[target.id] = {
                nodeId: target.id,
                connectionId: "conn-1",
                deviceId: "dev-1",
              };
            }

            const catalog = motionPickerCatalog({
              node: target,
              document: doc,
              materials: allTestMaterials,
              locale: "zh",
            });
            expect(catalog.available).toBe(true);
            expect(catalog.items.length).toBeGreaterThan(0);

            for (const item of catalog.items) {
              const created = createDefaultMotionRule(item.choice, {
                node: target,
                document: doc,
                materials: allTestMaterials,
                propertyId: bound ? "run" : undefined,
                locale: "zh",
              });
              expect(created, `choice=${item.choice} type=${spec.type}`).not.toBeNull();
              const nextNode = applyDefaultRuleToNode(target, created!);
              const candidateDoc: EditorDocument = {
                ...doc,
                nodes: [pathRef, nextNode],
              };
              const validation = validateEditorDocument(candidateDoc);
              expect(
                validation.ok,
                `validation failed for choice=${item.choice} type=${spec.type} bound=${bound} purpose=${purpose}: ${
                  validation.ok ? "" : `${validation.error.path}: ${validation.error.message}`
                }`,
              ).toBe(true);

              // Default rules always start with 0 advanced settings
              const summary = projectNodeMotionSummary(nextNode, {
                document: candidateDoc,
                materials: allTestMaterials,
              });
              const totalAdvanced =
                (summary.styleGroup?.advancedCount ?? 0) +
                summary.items.reduce((sum, entry) => sum + entry.advancedCount, 0);
              expect(
                totalAdvanced,
                `advancedCount for choice=${item.choice} type=${spec.type}`,
              ).toBe(0);

              if (!bound && item.requiresDeviceBinding) {
                expect(created!.pending, `expected pending for unbound ${item.choice}`).toBe(true);
              }
              validatedCount += 1;
            }
          }
        }
      }
      expect(validatedCount).toBeGreaterThan(200);
    } finally {
      unregister();
    }
  });

  it("returns null for incompatible choices instead of generating invalid schema", () => {
    const doc = createBaseDoc("monitoring");
    const rect = makeNode({ id: "r1", type: "rect" });
    const pump = makeNode({ id: "p1", type: "pump" });
    doc.nodes.push(rect, pump);

    expect(createDefaultMotionRule("flow", { node: rect, document: doc })).toBeNull();
    expect(createDefaultMotionRule("valvePercent", { node: pump, document: doc })).toBeNull();
    expect(createDefaultMotionRule("compressor", { node: rect, document: doc })).toBeNull();
    expect(createDefaultMotionRule("trace", { node: pump, document: doc })).toBeNull();
    // No path nodes exist in doc -> travel returns null
    expect(createDefaultMotionRule("travel", { node: rect, document: doc })).toBeNull();
    // No custom effect registered for pump -> custom returns null
    expect(createDefaultMotionRule("custom", { node: pump, document: doc })).toBeNull();
  });

  it("sets pipe flow to pending under monitoring purpose and active illustrative under process purpose", () => {
    const pipe = makeNode({
      id: "p-flow",
      type: "pipe_path",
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
    });
    const monitoringDoc = createBaseDoc("monitoring");
    monitoringDoc.nodes.push(pipe);
    const monitoringFlow = createDefaultMotionRule("flow", {
      node: pipe,
      document: monitoringDoc,
    });
    expect(monitoringFlow?.kind).toBe("flow");
    if (monitoringFlow?.kind === "flow") {
      expect(monitoringFlow.pending).toBe(true);
      expect(monitoringFlow.flowPatch.flowEnabled).toBe(false);
      expect(monitoringFlow.flowPatch.flowPending).toBe(true);
      expect(monitoringFlow.flowPatch.flowSpeed).toBe(DEFAULT_PIPE_FLOW_SPEED);
    }

    const processDoc = createBaseDoc("process");
    processDoc.nodes.push(pipe);
    const processFlow = createDefaultMotionRule("flow", {
      node: pipe,
      document: processDoc,
    });
    expect(processFlow?.kind).toBe("flow");
    if (processFlow?.kind === "flow") {
      expect(processFlow.pending).toBe(false);
      expect(processFlow.flowPatch.flowEnabled).toBe(true);
      expect(processFlow.flowPatch.flowPending).toBeUndefined();
      expect(processFlow.flowPatch.flowSpeed).toBe(DEFAULT_PIPE_FLOW_SPEED);
    }
  });

  it("falls back to pending measured travel when node binding references a removed connection", () => {
    const doc = createBaseDoc("monitoring");
    const pipe = makeNode({
      id: "pipe-ref",
      type: "pipe_path",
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
    });
    const cart = makeNode({ id: "cart-dangling", type: "rect" });
    doc.nodes.push(pipe, cart);
    // Dangling connectionId (allowed on bindings, forbidden on explicit travel.device)
    doc.dataSources.bindings["cart-dangling"] = {
      nodeId: "cart-dangling",
      connectionId: "removed-conn",
      deviceId: "dev-1",
    };

    const created = createDefaultMotionRule("travel", {
      node: cart,
      document: doc,
      propertyId: "mileage",
    });
    expect(created?.kind).toBe("travel");
    if (created?.kind === "travel") {
      expect(created.pending).toBe(true);
      expect(created.travel.enabled).toBe(false);
      expect(created.travel.mode).toBe("measured");
    }
    const nextNode = applyDefaultRuleToNode(cart, created!);
    expect(validateEditorDocument({ ...doc, nodes: [pipe, nextNode] }).ok).toBe(true);
  });

  it("appends multi-instance rules with unique IDs and preserves schema validity", () => {
    const doc = createBaseDoc("process");
    const chiller = makeNode({
      id: "ch-1",
      type: "chiller",
      motion: {
        styles: [
          {
            id: "running",
            name: "已存在运行",
            enabled: true,
            priority: 50,
            propertyId: "run",
            equals: true,
            lamp: "#16a34a",
          },
        ],
        transform: {
          kind: "breathe",
          enabled: true,
          target: "body",
          periodMs: 1200,
          alternate: true,
        },
        events: [
          {
            id: "ev-1",
            event: "click",
            color: "#3b82f6",
            durationMs: 500,
          },
        ],
      },
    });
    doc.nodes.push(chiller);
    doc.dataSources.bindings["ch-1"] = {
      nodeId: "ch-1",
      connectionId: "conn-1",
      deviceId: "dev-ch",
    };

    const moreStates = createDefaultMotionRule("deviceStates", {
      node: chiller,
      document: doc,
      materials: allTestMaterials,
    });
    expect(moreStates?.kind).toBe("styles");
    if (moreStates?.kind === "styles") {
      expect(moreStates.styles.length).toBe(6);
      expect(new Set(moreStates.styles.map((s) => s.id)).size).toBe(6);
      expect(moreStates.targetRuleId).toBe("styles:running-2");
    }

    const moreTransform = createDefaultMotionRule("scale", {
      node: chiller,
      document: doc,
      materials: allTestMaterials,
    });
    expect(moreTransform?.kind).toBe("transform");
    if (moreTransform?.kind === "transform") {
      expect(moreTransform.targetRuleId).toBe("transform:1");
      expect(moreTransform.transform.additional).toHaveLength(1);
    }

    const moreEvents = createDefaultMotionRule("events", {
      node: chiller,
      document: doc,
      materials: allTestMaterials,
      createId: () => "ev-2",
    });
    expect(moreEvents?.kind).toBe("events");
    if (moreEvents?.kind === "events") {
      expect(moreEvents.targetRuleId).toBe("events:ev-2");
      expect(moreEvents.events).toHaveLength(2);
    }

    let nextNode = applyDefaultRuleToNode(chiller, moreStates!);
    nextNode = applyDefaultRuleToNode(nextNode, moreTransform!);
    nextNode = applyDefaultRuleToNode(nextNode, moreEvents!);
    expect(validateEditorDocument({ ...doc, nodes: [nextNode] }).ok).toBe(true);
  });
});

describe("motionWorkbenchState pure helpers (Phase 2-4 extraction)", () => {
  it("filters, summarizes, groups, scopes batch actions, and collects rebind/redirect/notice data for motion manager", () => {
    const doc = createBaseDoc("process");
    const pump1 = makeNode({
      id: "pump-1",
      type: "pump",
      name: "1# 循环泵",
      visual: { ...makeNode({ id: "pump-1", type: "pump" }).visual, zIndex: 2 },
      motion: {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: { propertyId: "run", running: true },
        },
        events: [
          {
            id: "ev-pump",
            event: "click",
            sourceId: "missing-src",
            color: "#3b82f6",
          },
        ],
      },
      sequence: {
        duration: 1500,
        after: "ghost-step",
        relation: "finish",
        inputs: [
          {
            connectionId: "conn-1",
            deviceId: "dev-1",
            propertyId: "run",
            kind: "boolean",
            value: true,
          },
        ],
      },
    });
    const rect2 = makeNode({
      id: "rect-2",
      type: "rect",
      name: "状态指示",
      visual: { ...makeNode({ id: "rect-2", type: "rect" }).visual, zIndex: 1 },
      motion: {
        styles: [
          {
            id: "st-1",
            name: "运行绿",
            enabled: false,
            priority: 50,
            propertyId: "run",
            equals: true,
            fill: "#16a34a",
          },
        ],
      },
    });
    doc.nodes.push(pump1, rect2);
    doc.dataSources.bindings["pump-1"] = {
      nodeId: "pump-1",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };
    doc.dataSources.bindings["rect-2"] = {
      nodeId: "rect-2",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };

    const rows = listMotionRules(doc, [pumpMaterial]);
    const steps = projectMotionManagerSequenceSteps(doc, "zh");
    expect(steps).toHaveLength(1);
    expect(steps[0]?.broken).toBe(true);

    const options = collectMotionManagerFilterOptions(rows, steps, "zh");
    expect(options.kinds.map((k) => k.value)).toEqual(
      expect.arrayContaining(["rotation", "events", "styles", "sequence"]),
    );
    expect(options.fields.length).toBeGreaterThan(0);

    const errorRows = filterMotionManagerRows(
      rows,
      { query: "", kind: "", status: "error", fieldKey: "" },
      "zh",
    );
    expect(errorRows.map((r) => r.kind)).toEqual(["events"]);

    const errorSteps = filterMotionManagerSequenceSteps(steps, {
      query: "",
      kind: "",
      status: "error",
      fieldKey: "",
    });
    expect(errorSteps).toHaveLength(1);

    const summary = summarizeMotionManagerRows(rows, rows, steps, steps);
    expect(summary).toMatchObject({
      visibleCount: 4,
      totalCount: 4,
      enabledCount: 2,
      errorCount: 1,
      brokenSequenceCount: 1,
      issueCount: 2,
    });

    const groupedByLayer = groupMotionManagerRows(rows, "layer");
    expect(groupedByLayer.map((g) => g.key)).toEqual(["2", "1"]);
    const groupedByDevices = groupMotionManagerRows(rows, "devices");
    expect(groupedByDevices).toHaveLength(1);
    expect(groupedByDevices[0]?.label).toBe("conn-1 / dev-1");
    const ungrouped = groupMotionManagerRows(rows, "");
    expect(ungrouped).toHaveLength(1);
    expect(ungrouped[0]?.rows).toHaveLength(3);

    expect(resolveMotionManagerBatchScope(rows, "enable").map((r) => r.nodeId)).toEqual(["rect-2"]);
    expect(resolveMotionManagerBatchScope(rows, "disable").length).toBe(2);
    expect(resolveMotionManagerBatchScope(rows, "delete").length).toBe(3);

    const rebindGroups = collectSelectionRebindGroups(doc, ["pump-1", "rect-2"]);
    expect(rebindGroups).toEqual([
      { connectionId: "conn-1", deviceId: "dev-1", nodeIds: ["pump-1", "rect-2"] },
    ]);

    const candidates = listEventRedirectCandidates(doc, "pump-1", pump1.motion!.events![0]!);
    expect(candidates.map((c) => c.sourceId)).toEqual(["pump-1", "rect-2"]);

    const notice = projectSelectionMotionNotice(doc, ["pump-1"]);
    expect(notice.hasIssues).toBe(true);
    expect(notice.externalSources).toEqual([
      { nodeId: "ghost-step", missing: true },
      { nodeId: "missing-src", missing: true },
    ]);
    expect(notice.devices).toEqual([{ connectionId: "conn-1", deviceId: "dev-1" }]);
  });

  it("creates, validates, and builds schema-valid scene event rules (transition & sweep)", () => {
    const doc = createBaseDoc("process");
    const rect = makeNode({ id: "r1", type: "rect", name: "矩形" });
    const pump = makeNode({ id: "p1", type: "pump", name: "水泵" });
    doc.nodes.push(rect, pump);

    expect(sceneTransitionTargets(rect)).toEqual(["body", "whole"]);
    expect(sceneTransitionTargets(pump)).toEqual(["body", "whole", "icon"]);

    const sweepDraft = createSceneEventDraft(pump, "scene-enter", "sweep");
    expect(sweepDraft.effect).toBe("sweep");
    expect(sweepDraft.durationMs).toBe(1000);

    // Invalid mask sum >= 100 is rejected
    const badMask = buildSceneEventRules([], { ...sweepDraft, maskLeft: 60, maskRight: 40 });
    expect(badMask.ok).toBe(false);

    const goodSweep = buildSceneEventRules(
      [],
      { ...sweepDraft, delayMs: 250, maskLeft: 10, maskRight: 20, color: "#00ffcc" },
      () => "scene-1",
    );
    expect(goodSweep.ok).toBe(true);
    if (goodSweep.ok) {
      const candidateDoc: EditorDocument = {
        ...doc,
        nodes: [rect, { ...pump, motion: { events: goodSweep.rules } }],
      };
      expect(validateEditorDocument(candidateDoc).ok).toBe(true);
    }

    const transDraft = createSceneEventDraft(rect, "scene-exit", "transition");
    const goodTrans = buildSceneEventRules(
      [],
      { ...transDraft, slideX: -40, scale: 0.8, fade: true },
      () => "scene-2",
    );
    expect(goodTrans.ok).toBe(true);
    if (goodTrans.ok) {
      const candidateDoc: EditorDocument = {
        ...doc,
        nodes: [{ ...rect, motion: { events: goodTrans.rules } }, pump],
      };
      expect(validateEditorDocument(candidateDoc).ok).toBe(true);
    }

    // Updating an existing scene rule preserves non-edited metadata (enabled, limit, retrigger)
    const priorDisabled = {
      id: "scene-keep",
      event: "scene-enter" as const,
      effect: "sweep" as const,
      enabled: false,
      limit: 2,
      retrigger: "ignore" as const,
      color: "#ffffff",
      delayMs: 0,
      durationMs: 1000,
      angle: 0,
      width: 32,
      intensity: 0.6,
      intervalMs: 0,
      count: 1,
      maskLeft: 0,
      maskRight: 0,
      maskTop: 0,
      maskBottom: 0,
    };
    const updated = buildSceneEventRules([priorDisabled], {
      ...sweepDraft,
      existingId: "scene-keep",
      durationMs: 1500,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.rule.enabled).toBe(false);
      expect(updated.rule.limit).toBe(2);
      expect(updated.rule.retrigger).toBe("ignore");
      expect(updated.rule.durationMs).toBe(1500);
    }
  });

  it("creates, validates visibility, and builds schema-valid sequence steps", () => {
    const doc = createBaseDoc("process");
    const pump1 = makeNode({
      id: "pump-1",
      type: "pump",
      name: "1# 泵",
      motion: {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: { propertyId: "run", running: true },
        },
      },
      sequence: {
        duration: 1000,
        inputs: [
          {
            connectionId: "conn-1",
            deviceId: "dev-1",
            propertyId: "run",
            kind: "boolean",
            value: true,
          },
        ],
      },
    });
    const pump2 = makeNode({
      id: "pump-2",
      type: "pump",
      name: "2# 泵",
      motion: {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: { propertyId: "run", running: true },
        },
      },
    });
    doc.nodes.push(pump1, pump2);
    doc.dataSources.bindings["pump-1"] = {
      nodeId: "pump-1",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };
    doc.dataSources.bindings["pump-2"] = {
      nodeId: "pump-2",
      connectionId: "conn-1",
      deviceId: "dev-2",
    };

    const simRows: SimulationRow[] = [
      {
        source: { connectionId: "conn-1", deviceId: "dev-2", propertyId: "run" },
        label: "conn-1 / dev-2 / run",
        kind: "boolean",
        value: true,
        choices: [],
      },
    ];
    const initial = createSequenceStepDraft(doc, "pump-2", simRows);
    expect(initial.afterOptions.map((o) => o.id)).toEqual(["pump-1"]);
    expect(initial.visibility.relationEnabled).toBe(false);

    const condVisibility = resolveSequenceDraftVisibility({
      ...initial.draft,
      after: "pump-1",
      relation: "condition",
      timeoutMs: 2000,
    });
    expect(condVisibility).toMatchObject({
      relationEnabled: true,
      showSignal: true,
      showTimeout: true,
      showOnTimeout: true,
      showProgress: false,
      showCycles: false,
    });

    const missingSignal = buildSequenceStep(
      doc,
      { ...initial.draft, after: "pump-1", relation: "condition", signal: "   " },
      { keepExistingInputs: false, rows: simRows },
    );
    expect(missingSignal.ok).toBe(false);

    const built = buildSequenceStep(
      doc,
      {
        ...initial.draft,
        after: "pump-1",
        relation: "progress",
        progress: 50,
        delay: 200,
        duration: 1500,
        repeats: 2,
      },
      { keepExistingInputs: false, rows: simRows },
    );
    expect(built.ok).toBe(true);
    if (built.ok) {
      const candidateDoc: EditorDocument = {
        ...doc,
        nodes: [pump1, { ...pump2, sequence: built.step }],
      };
      expect(validateEditorDocument(candidateDoc).ok).toBe(true);
    }

    // Keyframe duration guard when retiming an existing numeric sequence step
    const rectWithKeys = makeNode({
      id: "rect-kf",
      type: "rect",
      motion: {
        rangeFill: {
          kind: "level",
          enabled: true,
          propertyId: "level",
          min: 0,
          max: 100,
          unit: "%",
          amplitude: 3,
          speed: 1,
        },
      },
      sequence: {
        duration: 2000,
        inputs: [
          {
            connectionId: "conn-1",
            deviceId: "dev-kf",
            propertyId: "level",
            kind: "number",
            value: 50,
            keyframes: [
              { at: 0, value: 0 },
              { at: 1500, value: 100 },
            ],
          },
        ],
      },
    });
    const kfDoc = createBaseDoc("process");
    kfDoc.nodes.push(rectWithKeys);
    kfDoc.dataSources.bindings["rect-kf"] = {
      nodeId: "rect-kf",
      connectionId: "conn-1",
      deviceId: "dev-kf",
    };
    const kfModel = createSequenceStepDraft(kfDoc, "rect-kf");
    const tooShort = buildSequenceStep(
      kfDoc,
      { ...kfModel.draft, duration: 1000 },
      { keepExistingInputs: true },
    );
    expect(tooShort).toEqual({
      ok: false,
      error: { code: "keyframe_exceeds_duration", minDuration: 1500 },
    });
    const okRetime = buildSequenceStep(
      kfDoc,
      { ...kfModel.draft, duration: 1800 },
      { keepExistingInputs: true },
    );
    expect(okRetime.ok).toBe(true);
    if (okRetime.ok) {
      expect(okRetime.step.inputs[0]?.keyframes).toHaveLength(2);
    }
  });

  it("creates, validates, and builds schema-valid travel rules (demo & measured)", () => {
    const doc = createBaseDoc("process");
    const pipe = makeNode({
      id: "pipe-1",
      type: "pipe_path",
      name: "主管道",
      geometryData: {
        kind: "pipe_path",
        points: [
          { x: 0, y: 0 },
          { x: 200, y: 0 },
        ],
        cornerRadius: 0,
        dashed: false,
        arrowStart: false,
        arrowEnd: false,
      },
    });
    const cart = makeNode({
      id: "cart-1",
      type: "rect",
      name: "巡检车",
      motion: {
        travel: {
          enabled: true,
          mode: "demo",
          pathId: "removed-pipe",
          follow: true,
          offset: 0,
          end: 100,
          durationMs: 3000,
          loop: false,
        },
      },
    });
    doc.nodes.push(pipe, cart);

    const options = listTravelEditorOptions(doc);
    expect(options.movableNodes.map((n) => n.id)).toEqual(["cart-1"]);
    expect(options.pathNodes.map((n) => n.id)).toEqual(["pipe-1"]);

    const draft = createTravelDraft(doc, "cart-1");
    expect(draft.pathMissing).toBe(true);
    expect(draft.pathId).toBe("");
    // Missing pathId prevents accidental save until the author selects a replacement path
    expect(buildTravelRule(draft).ok).toBe(false);

    const invalidMeasured = buildTravelRule({
      ...draft,
      pathId: "pipe-1",
      mode: "measured",
      connectionId: "conn-1",
      deviceId: "dev-1",
      propertyId: "",
      max: 100,
    });
    expect(invalidMeasured.ok).toBe(false);

    const validMeasured = buildTravelRule({
      ...draft,
      pathId: "pipe-1",
      mode: "measured",
      connectionId: "conn-1",
      deviceId: "dev-1",
      propertyId: "mileage",
      max: 500,
    });
    expect(validMeasured.ok).toBe(true);
    if (validMeasured.ok) {
      const candidateDoc: EditorDocument = {
        ...doc,
        nodes: [pipe, { ...cart, motion: { travel: validMeasured.rule } }],
      };
      expect(validateEditorDocument(candidateDoc).ok).toBe(true);
    }
  });

  it("maps motion rule keys to target rule IDs and summarizes scene/travel/sequence/audit workbench views", () => {
    expect(motionRuleKeyToTargetRuleId(motionKey("n1", "rotation"))).toBe("rotation");
    expect(motionRuleKeyToTargetRuleId(motionKey("n1", "styles", "s-1"))).toBe("styles:s-1");
    expect(motionRuleKeyToTargetRuleId(motionKey("n1", "events", "e-1"))).toBe("events:e-1");
    expect(motionRuleKeyToTargetRuleId(motionKey("n1", "transform", "0"))).toBe("transform:0");
    expect(motionRuleKeyToTargetRuleId(motionKey("n1", "flow"))).toBe("flow");
    expect(motionRuleKeyToTargetRuleId("not-json")).toBeUndefined();

    const doc = createBaseDoc("process");
    const pipe = makeNode({
      id: "pipe-1",
      type: "pipe_path",
      name: "主管道",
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
    });
    const pump = makeNode({
      id: "pump-1",
      type: "pump",
      name: "水泵1",
      motion: {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 20,
          pivotX: 50,
          pivotY: 50,
          feedback: { propertyId: "runningStatus", running: true },
        },
        events: [
          {
            id: "scene-1",
            event: "scene-enter",
            effect: "transition",
            color: "#ffffff",
            delayMs: 200,
            durationMs: 800,
            target: "body",
            fade: true,
          },
          {
            id: "focus-1",
            event: "focus",
            color: "#38bdf8",
          },
        ],
        travel: {
          enabled: true,
          mode: "demo",
          pathId: "missing-path",
          follow: true,
          offset: 0,
          end: 100,
          durationMs: 2000,
          loop: false,
        },
      },
      sequence: {
        after: "ghost-step",
        relation: "finish",
        duration: 1000,
        inputs: [
          {
            connectionId: "conn-1",
            deviceId: "dev-1",
            propertyId: "runningStatus",
            kind: "boolean",
            value: true,
          },
        ],
      },
    });
    doc.nodes.push(pipe, pump);
    doc.dataSources.bindings["pump-1"] = {
      nodeId: "pump-1",
      connectionId: "conn-1",
      deviceId: "dev-1",
    };

    const sceneRules = listSceneMotionRules(doc);
    expect(sceneRules).toHaveLength(1);
    expect(sceneRules[0]).toMatchObject({ nodeId: "pump-1", rule: { id: "scene-1" } });

    const travelRules = listTravelMotionRules(doc);
    expect(travelRules).toHaveLength(1);
    expect(travelRules[0]).toMatchObject({ nodeId: "pump-1", pathMissing: true });

    const seqItems = listSequenceOrchestrationItems(doc, "zh");
    expect(seqItems).toHaveLength(1);
    expect(seqItems[0]).toMatchObject({
      nodeId: "pump-1",
      issueSeverity: "error",
      canClearPredecessor: true,
    });

    const auditSummary = summarizeMotionPublishIssues([
      { code: "target", severity: "error", detail: "missing-path", nodeId: "pump-1" },
      { code: "illustration", severity: "warning", detail: "demo", nodeId: "pump-1" },
    ]);
    expect(auditSummary.errorCount).toBe(1);
    expect(auditSummary.warningCount).toBe(1);
    expect(auditSummary.totalCount).toBe(2);

    // Core workbench pure helpers
    expect(countMotionManagerTriggerIssues(doc)).toBe(2);
    expect(countMotionOrchestrationIssues(doc, "zh")).toBe(2);

    const cleared = clearSequenceStepPredecessor(pump.sequence!);
    expect(cleared.after).toBeUndefined();
    expect(cleared.relation).toBeUndefined();
    expect(cleared.duration).toBe(1000);
    expect(cleared.inputs).toHaveLength(1);

    const encodedNode = encodeEventRedirectValue({ sourceId: "n2" });
    expect(decodeEventRedirectValue(encodedNode)).toEqual({ sourceId: "n2" });
    const encodedRule = encodeEventRedirectValue({ sourceId: "n2", sourceRuleId: "ev-2" });
    expect(decodeEventRedirectValue(encodedRule)).toEqual({
      sourceId: "n2",
      sourceRuleId: "ev-2",
    });
    expect(decodeEventRedirectValue("invalid-json")).toBeNull();
    expect(decodeEventRedirectValue('["not","object"]')).toBeNull();
    expect(decodeEventRedirectValue('{"sourceId":123}')).toBeNull();

    const redirected = buildRedirectedEventRules(pump.motion!.events!, "focus-1", {
      sourceId: "pipe-1",
    });
    expect(redirected.find((rule) => rule.id === "focus-1")?.sourceId).toBe("pipe-1");

    expect(
      areCopyPlanRowsEqual(
        [{ id: "a", name: "A", issues: [{ code: "missing", detail: "rpm" }] }],
        [{ id: "a", name: "A", issues: [{ code: "missing", detail: "rpm" }] }],
      ),
    ).toBe(true);
    expect(
      areCopyPlanRowsEqual(
        [{ id: "a", name: "A", issues: [{ code: "missing", detail: "rpm" }] }],
        [{ id: "a", name: "A", issues: [] }],
      ),
    ).toBe(false);
  });
});
