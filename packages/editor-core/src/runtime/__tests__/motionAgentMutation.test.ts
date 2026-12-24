import { describe, expect, it } from "vitest";

import { createHeadlessEditor } from "../../headless/editor";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import {
  createSetRotationRuleCommand,
  createSetStyleRulesCommand,
} from "../../commands/motionCommands";
import { planMotionEntry, saveMotionEntry } from "../../commands/motionCopy";
import {
  EditorSchemaVersion,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../../types/schema";
import type { DataDeviceRealtimeItem } from "../../data-sources/device-response";
import { evaluateCondition } from "../conditions";
import { advanceRotation, evaluateRotation, retargetRotation } from "../rotation";
import { evaluateStyleRules } from "../styleRules";
import {
  prepareMotionPresetApplyForAgent,
  prepareMotionRotationSetForAgent,
  prepareMotionRuleDeleteForAgent,
  prepareMotionStyleUpsertForAgent,
} from "../motionAgentMutation";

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
  defaultVisual: { width: 80, height: 80, renderType: "svg" },
  valveHandle: { partId: "handle-1", version: "1", pivotX: 50, pivotY: 50, radius: 25 },
};

function makeNode(id: string, type: string, name: string): NodeInstance {
  return {
    id,
    type,
    name,
    visual: {
      x: 100,
      y: 100,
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
  };
}

function makeDevice(
  deviceId: string,
  overrides?: Partial<DataDeviceRealtimeItem>,
): DataDeviceRealtimeItem {
  return {
    deviceId,
    runningStatus: 42,
    runningStatusEnum: [
      { value: 42, desc: "运行" },
      { value: 17, desc: "停机" },
    ],
    data: [
      { key: "rpm", desc: "转速", valueType: "number", value: 30, unit: "rpm" },
      { key: "freq", desc: "频率", valueType: "number", value: 40, unit: "Hz" },
      { key: "dir", desc: "方向", valueType: "number", value: 1, unit: "" },
      { key: "actualPower", desc: "实际功率", valueType: "number", value: 80, unit: "kW" },
      { key: "ratedPower", desc: "额定功率", valueType: "number", value: 100, unit: "kW" },
      { key: "temp", desc: "温度", valueType: "number", value: 85, unit: "°C" },
      { key: "fault", desc: "故障", valueType: "boolean", value: false },
      { key: "opening", desc: "开度", valueType: "number", value: 50, unit: "%" },
    ],
    ...overrides,
  };
}

function makeDoc(
  nodes: NodeInstance[],
  bindings: Record<string, { connectionId: string; deviceId: string }>,
): EditorDocument {
  const normalizedBindings = Object.fromEntries(
    Object.entries(bindings).map(([nodeId, binding]) => [nodeId, { nodeId, ...binding }]),
  );
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 1200, height: 800 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 20, color: "#e5e7eb", opacity: 0.5, strokeWidth: 1 },
      motion: { purpose: "monitoring" },
    },
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: {
        "conn-1": {
          id: "conn-1",
          name: "机房接口",
          baseUrl: "https://example.test",
          timeoutMs: 5000,
          auth: { kind: "none" },
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
      },
      bindings: normalizedBindings,
    },
  };
}

describe("motionAgentMutation", () => {
  const materials = [pumpMaterial, valveMaterial];
  const devices = new Map<string, DataDeviceRealtimeItem>([
    ["conn-1:dev-1", makeDevice("dev-1")],
    ["conn-1:dev-2", makeDevice("dev-2")],
  ]);
  const lookup = (connectionId: string, deviceId: string) =>
    devices.get(`${connectionId}:${deviceId}`) ?? null;

  it("refuses missing parts, connections, devices, fields, wrong types, and invalid enum values without guessing", () => {
    const doc = makeDoc([makeNode("pump-1", "pump", "1#泵")], {
      "pump-1": { connectionId: "conn-1", deviceId: "dev-1" },
    });
    const ctx = { document: doc, materials, lookupDevice: lookup };

    // Missing part
    expect(
      prepareMotionRotationSetForAgent(ctx, {
        targetId: "pump-1",
        operation: "create",
        rule: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "missing-part", version: "1" },
          feedback: { propertyId: "runningStatus", running: 42 },
        },
      }),
    ).toMatchObject({ ok: false, error: { code: "missing_motion_part" } });

    // Missing connection
    expect(
      prepareMotionRotationSetForAgent(ctx, {
        targetId: "pump-1",
        operation: "create",
        rule: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: {
            device: { connectionId: "missing-conn", deviceId: "dev-1" },
            propertyId: "runningStatus",
            running: 42,
          },
        },
      }),
    ).toMatchObject({ ok: false, error: { code: "missing_motion_connection" } });

    // Missing device
    expect(
      prepareMotionRotationSetForAgent(ctx, {
        targetId: "pump-1",
        operation: "create",
        rule: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: {
            device: { connectionId: "conn-1", deviceId: "missing-dev" },
            propertyId: "runningStatus",
            running: 42,
          },
        },
      }),
    ).toMatchObject({ ok: false, error: { code: "missing_motion_device" } });

    // Missing field
    expect(
      prepareMotionRotationSetForAgent(ctx, {
        targetId: "pump-1",
        operation: "create",
        rule: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: { propertyId: "nonExistentSpeed", running: 42 },
        },
      }),
    ).toMatchObject({ ok: false, error: { code: "missing_motion_field" } });

    // Wrong type
    expect(
      prepareMotionRotationSetForAgent(ctx, {
        targetId: "pump-1",
        operation: "create",
        rule: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: { propertyId: "runningStatus", running: "42" },
        },
      }),
    ).toMatchObject({ ok: false, error: { code: "incompatible_motion_field_type" } });

    // Invalid enum value
    expect(
      prepareMotionRotationSetForAgent(ctx, {
        targetId: "pump-1",
        operation: "create",
        rule: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "impeller", partId: "impeller-1", version: "1" },
          feedback: { propertyId: "runningStatus", running: 99 },
        },
      }),
    ).toMatchObject({ ok: false, error: { code: "invalid_motion_enum_value" } });
  });

  it("validates Q16 safe calculations and rejects unit mismatch or division by zero pointing to input", () => {
    const doc = makeDoc([makeNode("pump-1", "pump", "1#泵")], {
      "pump-1": { connectionId: "conn-1", deviceId: "dev-1" },
    });
    const ctx = { document: doc, materials, lookupDevice: lookup };

    // Unit mismatch between kW and °C
    const mismatch = prepareMotionRotationSetForAgent(ctx, {
      targetId: "pump-1",
      operation: "create",
      rule: {
        enabled: true,
        direction: "clockwise",
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        conditions: {
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          propertyId: "actualPower",
          type: "number",
          op: "gt",
          values: [0.5],
          calculation: {
            expression: "A / B",
            unit: "kW",
            inputs: [
              {
                device: { connectionId: "conn-1", deviceId: "dev-1" },
                propertyId: "temp",
                unit: "°C",
              },
            ],
          },
        },
      },
    });
    expect(mismatch).toMatchObject({ ok: false, error: { code: "incompatible_motion_unit" } });

    // Declared unit mismatch against real field metadata
    const wrongDeclaredUnit = prepareMotionRotationSetForAgent(ctx, {
      targetId: "pump-1",
      operation: "create",
      rule: {
        enabled: true,
        direction: "clockwise",
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        conditions: {
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          propertyId: "actualPower",
          type: "number",
          op: "gt",
          values: [0.5],
          calculation: {
            expression: "A / B",
            unit: "kW",
            inputs: [
              {
                device: { connectionId: "conn-1", deviceId: "dev-1" },
                propertyId: "ratedPower",
                unit: "MW",
              },
            ],
          },
        },
      },
    });
    expect(wrongDeclaredUnit).toMatchObject({
      ok: false,
      error: {
        code: "incompatible_motion_unit",
        details: { symbol: "B", propertyId: "ratedPower", actualUnit: "kW" },
      },
    });

    // Literal division by zero
    const divZero = prepareMotionRotationSetForAgent(ctx, {
      targetId: "pump-1",
      operation: "create",
      rule: {
        enabled: true,
        direction: "clockwise",
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        conditions: {
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          propertyId: "actualPower",
          type: "number",
          op: "gt",
          values: [0.5],
          calculation: {
            expression: "A / 0",
            unit: "kW",
            inputs: [],
          },
        },
      },
    });
    expect(divZero).toMatchObject({ ok: false, error: { code: "invalid_motion_calculation" } });

    // Valid A / B ratio
    const ok = prepareMotionRotationSetForAgent(ctx, {
      targetId: "pump-1",
      operation: "create",
      rule: {
        enabled: true,
        direction: "clockwise",
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        conditions: {
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          propertyId: "actualPower",
          type: "number",
          op: "gt",
          values: [0.5],
          calculation: {
            expression: "A / B",
            unit: "kW",
            inputs: [
              {
                device: { connectionId: "conn-1", deviceId: "dev-1" },
                propertyId: "ratedPower",
                unit: "kW",
              },
            ],
          },
        },
      },
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok || !ok.command) throw new Error("expected command");

    const editor = createHeadlessEditor({ initialDocument: doc });
    expect(editor.execute(ok.command).status).toBe("changed");
    const cond = editor.getSnapshot().document.nodes[0]!.motion!.rotation!.conditions!;
    const evalOk = evaluateCondition(cond, (leaf) =>
      leaf.propertyId === "actualPower" ? { value: 80, unit: "kW" } : { value: 100, unit: "kW" },
    );
    expect(evalOk.result).toBe(true);
    const evalZero = evaluateCondition(cond, (leaf) =>
      leaf.propertyId === "actualPower" ? { value: 80, unit: "kW" } : { value: 0, unit: "kW" },
    );
    expect(evalZero.result).toBeNull();
    expect(evalZero.error).toMatch(/division by zero/);

    // Undo restores cleanly & roundtrips JSON
    expect(editor.undo().status).toBe("changed");
    expect(editor.getSnapshot().document.nodes[0]!.motion).toBeUndefined();
    expect(editor.redo().status).toBe("changed");
    const decoded = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
    expect(decoded.ok).toBe(true);
  });

  it("matches manual evaluation identically across all 5 Q17 parameter sources and directionInput", () => {
    const baseDoc = makeDoc(
      [makeNode("pump-1", "pump", "1#泵"), makeNode("valve-1", "valve", "1#阀")],
      {
        "pump-1": { connectionId: "conn-1", deviceId: "dev-1" },
        "valve-1": { connectionId: "conn-1", deviceId: "dev-1" },
      },
    );

    const impellerParameters = [
      { source: "direct" as const, target: "rpm" as const, propertyId: "freq", followMs: 0 },
      {
        source: "linear" as const,
        target: "rpm" as const,
        propertyId: "freq",
        followMs: 0,
        inputStart: 0,
        inputEnd: 50,
        outputStart: 0,
        outputEnd: 60,
      },
      {
        source: "piecewise" as const,
        target: "rpm" as const,
        propertyId: "freq",
        followMs: 0,
        points: "0,20,0;20,50,30;50,100,60",
      },
      {
        source: "curve" as const,
        target: "rpm" as const,
        propertyId: "freq",
        followMs: 0,
        points: "0,0;25,15;50,60",
      },
    ];

    for (const parameter of impellerParameters) {
      const rule = {
        enabled: true,
        direction: "clockwise" as const,
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller" as const, partId: "impeller-1", version: "1" },
        feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
        parameter,
        directionInput: {
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          propertyId: "dir",
          source: "direct" as const,
          points: "",
        },
      };

      const manualEditor = createHeadlessEditor({ initialDocument: baseDoc });
      manualEditor.execute(createSetRotationRuleCommand("pump-1", rule));

      const agentPrepared = prepareMotionRotationSetForAgent(
        { document: baseDoc, materials, lookupDevice: lookup },
        { targetId: "pump-1", operation: "create", rule },
      );
      expect(agentPrepared.ok).toBe(true);
      if (!agentPrepared.ok || !agentPrepared.command) throw new Error("expected command");

      const agentEditor = createHeadlessEditor({ initialDocument: baseDoc });
      agentEditor.execute(agentPrepared.command);

      const manualNode = manualEditor.getSnapshot().document.nodes[0]!;
      const agentNode = agentEditor.getSnapshot().document.nodes[0]!;
      const manualRule = manualNode.motion!.rotation!;
      const agentRule = agentNode.motion!.rotation!;
      expect(agentRule).toEqual(manualRule);

      for (const seconds of [0, 1.5, 3.0]) {
        const manualEval = evaluateRotation(
          manualEditor.getSnapshot().document.canvas,
          manualNode,
          seconds,
          42,
          35,
          -1,
        );
        const agentEval = evaluateRotation(
          agentEditor.getSnapshot().document.canvas,
          agentNode,
          seconds,
          42,
          35,
          -1,
        );
        expect(manualEval).not.toBeNull();
        expect(agentEval).toEqual(manualEval);
      }

      const manualState = retargetRotation(structuredClone(manualRule) as typeof rule, 35);
      const agentState = retargetRotation(structuredClone(agentRule) as typeof rule, 35);
      for (const dt of [0, 1.5, 1.5]) {
        advanceRotation(manualState, dt);
        advanceRotation(agentState, dt);
        expect(agentState.degrees).toBeCloseTo(manualState.degrees, 8);
      }
    }

    // 5th source: constant angle on valve
    const valveRule = {
      enabled: true,
      direction: "clockwise" as const,
      rpm: 0,
      pivotX: 50,
      pivotY: 50,
      target: {
        kind: "valve" as const,
        mode: "percent" as const,
        partId: "handle-1",
        version: "1",
      },
      parameter: { source: "constant" as const, target: "angle" as const, value: 45 },
    };
    expect(
      prepareMotionRotationSetForAgent(
        { document: baseDoc, materials, lookupDevice: lookup },
        { targetId: "valve-1", operation: "create", rule: valveRule },
      ).ok,
    ).toBe(false); // Schema v6 requires linear valve parameter

    const validValveRule = {
      enabled: true,
      direction: "clockwise" as const,
      rpm: 0,
      pivotX: 50,
      pivotY: 50,
      target: {
        kind: "valve" as const,
        mode: "percent" as const,
        partId: "handle-1",
        version: "1",
      },
      parameter: {
        source: "linear" as const,
        target: "angle" as const,
        propertyId: "opening",
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 90,
        followMs: 200,
      },
    };
    const valvePrepared = prepareMotionRotationSetForAgent(
      { document: baseDoc, materials, lookupDevice: lookup },
      { targetId: "valve-1", operation: "create", rule: validValveRule },
    );
    expect(valvePrepared.ok).toBe(true);
  });

  it("handles Q12 preset apply, shared template apply, publish update, and detach_template", () => {
    const doc = makeDoc([makeNode("pump-1", "pump", "1#泵"), makeNode("pump-2", "pump", "2#泵")], {
      "pump-1": { connectionId: "conn-1", deviceId: "dev-1" },
      "pump-2": { connectionId: "conn-1", deviceId: "dev-2" },
    });
    const editor = createHeadlessEditor({ initialDocument: doc });

    // Apply builtin pump preset to pump-1
    const builtin = prepareMotionPresetApplyForAgent(
      { document: editor.getSnapshot().document, materials, lookupDevice: lookup },
      {
        targetId: "pump-1",
        source: {
          kind: "builtin",
          preset: "pump",
          feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
          rpm: 30,
        },
      },
    );
    expect(builtin.ok).toBe(true);
    if (!builtin.ok || !builtin.command) throw new Error("expected command");
    editor.execute(builtin.command);

    // Save as independent preset and as shared template
    editor.execute(saveMotionEntry("pump-1", "独立水泵预设", "preset"));
    const presetEntry = editor.getSnapshot().document.canvas.motion!.library![0]!;
    const applyPreset = prepareMotionPresetApplyForAgent(
      { document: editor.getSnapshot().document, materials, lookupDevice: lookup },
      { targetId: "pump-2", source: { kind: "library", entryId: presetEntry.id } },
    );
    expect(applyPreset.ok).toBe(true);
    if (!applyPreset.ok || !applyPreset.command) throw new Error("expected command");
    expect(applyPreset.output.templateRef).toBeNull();
    editor.execute(applyPreset.command);
    expect(editor.getSnapshot().document.nodes[1]!.motionTemplate).toBeUndefined();

    // Save pump-1 as shared template and apply to pump-2
    editor.execute(saveMotionEntry("pump-1", "共享水泵模板", "template"));
    const templateEntry = editor.getSnapshot().document.canvas.motion!.library![1]!;
    const applyTemplate = prepareMotionPresetApplyForAgent(
      { document: editor.getSnapshot().document, materials, lookupDevice: lookup },
      { targetId: "pump-2", source: { kind: "library", entryId: templateEntry.id } },
    );
    expect(applyTemplate.ok).toBe(true);
    if (!applyTemplate.ok || !applyTemplate.command) throw new Error("expected command");
    expect(applyTemplate.output.templateRef).toEqual({
      id: templateEntry.id,
      version: templateEntry.version,
    });
    editor.execute(applyTemplate.command);
    expect(editor.getSnapshot().document.nodes[1]!.motionTemplate?.id).toBe(templateEntry.id);

    // Modify pump-1 rpm to 48 and publish template -> pump-2 updates too
    const nextRot = {
      ...(structuredClone(
        editor.getSnapshot().document.nodes[0]!.motion!.rotation!,
      ) as import("../../types/schema").RotationRule),
      rpm: 48,
    };
    editor.execute(createSetRotationRuleCommand("pump-1", nextRot));
    const publishPlan = planMotionEntry(
      editor.getSnapshot().document,
      templateEntry.id,
      materials,
      lookup,
      "pump-1",
    );
    editor.execute(publishPlan.command());
    expect(editor.getSnapshot().document.nodes[1]!.motion!.rotation!.rpm).toBe(48);

    // Detach pump-2 from template
    const detach = prepareMotionPresetApplyForAgent(
      { document: editor.getSnapshot().document, materials, lookupDevice: lookup },
      { targetId: "pump-2", source: { kind: "detach_template" } },
    );
    expect(detach.ok).toBe(true);
    if (!detach.ok || !detach.command) throw new Error("expected command");
    editor.execute(detach.command);
    expect(editor.getSnapshot().document.nodes[1]!.motionTemplate).toBeUndefined();

    // Subsequent publish updates pump-1 template version without altering detached pump-2
    const nextRot2 = {
      ...(structuredClone(
        editor.getSnapshot().document.nodes[0]!.motion!.rotation!,
      ) as import("../../types/schema").RotationRule),
      rpm: 60,
    };
    editor.execute(createSetRotationRuleCommand("pump-1", nextRot2));
    const publishPlan2 = planMotionEntry(
      editor.getSnapshot().document,
      templateEntry.id,
      materials,
      lookup,
      "pump-1",
    );
    editor.execute(publishPlan2.command());
    expect(editor.getSnapshot().document.nodes[1]!.motion!.rotation!.rpm).toBe(48);
  });

  it("upserts styles matching manual evaluateStyleRules and deletes targeted rules with validation", () => {
    const doc = makeDoc([makeNode("r1", "rect", "指示块")], {
      r1: { connectionId: "conn-1", deviceId: "dev-1" },
    });
    const styleRule = {
      id: "high-temp",
      name: "高温橙",
      priority: 80,
      enabled: true,
      propertyId: "temp",
      min: 80,
      max: 120,
      fill: "#f97316",
    };

    const manualEditor = createHeadlessEditor({ initialDocument: doc });
    manualEditor.execute(createSetStyleRulesCommand("r1", [styleRule]));

    const upsert = prepareMotionStyleUpsertForAgent(
      { document: doc, materials, lookupDevice: lookup },
      { targetId: "r1", rule: styleRule },
    );
    expect(upsert.ok).toBe(true);
    if (!upsert.ok || !upsert.command) throw new Error("expected command");
    const agentEditor = createHeadlessEditor({ initialDocument: doc });
    agentEditor.execute(upsert.command);

    const sample = { temp: 90 };
    expect(
      evaluateStyleRules(agentEditor.getSnapshot().document.nodes[0]!.motion!.styles!, sample),
    ).toEqual(
      evaluateStyleRules(manualEditor.getSnapshot().document.nodes[0]!.motion!.styles!, sample),
    );

    // Reject delete without ruleId for styles
    expect(
      prepareMotionRuleDeleteForAgent(
        { document: agentEditor.getSnapshot().document, materials },
        { targetId: "r1", ruleKind: "styles" },
      ),
    ).toMatchObject({ ok: false, error: { code: "invalid_motion_delete" } });

    // Reject delete with ruleId for singleton rotation
    expect(
      prepareMotionRuleDeleteForAgent(
        { document: agentEditor.getSnapshot().document, materials },
        { targetId: "r1", ruleKind: "rotation", ruleId: "foo" },
      ),
    ).toMatchObject({ ok: false, error: { code: "invalid_motion_delete" } });

    // Delete specific style rule
    const del = prepareMotionRuleDeleteForAgent(
      { document: agentEditor.getSnapshot().document, materials },
      { targetId: "r1", ruleKind: "styles", ruleId: "high-temp" },
    );
    expect(del.ok).toBe(true);
    if (!del.ok || !del.command) throw new Error("expected command");
    agentEditor.execute(del.command);
    expect(agentEditor.getSnapshot().document.nodes[0]!.motion).toBeUndefined();
    agentEditor.undo();
    expect(agentEditor.getSnapshot().document.nodes[0]!.motion?.styles).toHaveLength(1);
  });

  it("rejects conflicting clearFields on update and missing parameter on valve presets", () => {
    const doc = makeDoc(
      [makeNode("pump-1", "pump", "1#泵"), makeNode("valve-1", "valve", "1#阀")],
      {
        "pump-1": { connectionId: "conn-1", deviceId: "dev-1" },
        "valve-1": { connectionId: "conn-1", deviceId: "dev-1" },
      },
    );
    const editor = createHeadlessEditor({ initialDocument: doc });
    editor.execute(
      createSetRotationRuleCommand("pump-1", {
        enabled: true,
        direction: "clockwise",
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        feedback: { propertyId: "runningStatus", running: 42 },
      }),
    );

    const conflict = prepareMotionRotationSetForAgent(
      { document: editor.getSnapshot().document, materials, lookupDevice: lookup },
      {
        targetId: "pump-1",
        operation: "update",
        rule: { feedback: { propertyId: "runningStatus", running: 42 } },
        clearFields: ["feedback"],
      },
    );
    expect(conflict).toMatchObject({ ok: false, error: { code: "invalid_motion_rule" } });

    const missingValveParam = prepareMotionPresetApplyForAgent(
      { document: editor.getSnapshot().document, materials, lookupDevice: lookup },
      {
        targetId: "valve-1",
        source: { kind: "builtin", preset: "valve_percent" },
      },
    );
    expect(missingValveParam).toMatchObject({
      ok: false,
      error: { code: "missing_motion_field" },
    });
  });
});
