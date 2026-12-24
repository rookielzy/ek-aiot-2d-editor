import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createApplySequencePlanCommand,
  createHeadlessEditor,
  createSaveScenarioCommand,
  createSequenceGroupCommand,
  createSetSequenceStepCommand,
  parseEditorDocumentJson,
  planSequence,
} from "../../index";
import { createStage } from "../../createStage";
import type { DataDeviceRealtimeItem } from "../../data-sources/device-response";
import { MaterialCategory, type EditorDocument, type MaterialItem } from "../../types/schema";
import { createScenarioPlayer, type ScenarioState } from "../scenarioPlayer";
import { projectScenarioInputs } from "../simulation";
import {
  prepareMotionScenarioSaveForAgent,
  prepareMotionSequenceApplyForAgent,
  previewMotionScenarioForAgent,
  type MotionScenarioPlanInput,
} from "../motionAgentScenario";
import {
  manualFrames,
  overlay,
  playbackDocument,
  stubCanvas,
} from "../../__tests__/pipePlaybackFixture";

const pumpMaterial: MaterialItem = {
  type: "pump",
  name: "Pump",
  category: MaterialCategory.HVAC,
  thumbnail: "",
  defaultVisual: { renderType: "image", width: 100, height: 60 },
  impeller: { partId: "shaft", version: "2", pivotX: 30, pivotY: 40, radius: 12 },
};

const valveMaterial: MaterialItem = {
  type: "valve",
  name: "Valve",
  category: MaterialCategory.HVAC,
  thumbnail: "",
  defaultVisual: { renderType: "image", width: 100, height: 60 },
  valveHandle: { partId: "handle", version: "1", pivotX: 50, pivotY: 25, radius: 20 },
};

const materials = [pumpMaterial, valveMaterial];

function createDemoBaseDocument(): EditorDocument {
  const doc = structuredClone(playbackDocument(createHeadlessEditor().exportDocument()));
  const pump = doc.nodes[0]!;
  pump.type = "pump";
  pump.name = "循环泵";
  const base = { enabled: true, direction: "clockwise" as const, rpm: 30, pivotX: 50, pivotY: 25 };
  pump.motion = {
    rotation: {
      ...base,
      target: { kind: "impeller", partId: "shaft", version: "2" },
      feedback: { propertyId: "t", running: 1 },
    },
  };
  const valve = structuredClone(pump);
  valve.id = "valve";
  valve.type = "valve";
  valve.name = "电动阀";
  valve.businessData.dataBindings = [];
  doc.dataSources.bindings.valve = { ...doc.dataSources.bindings.device!, nodeId: "valve" };
  valve.motion = {
    rotation: {
      ...base,
      rpm: 0,
      target: { kind: "valve", mode: "percent", partId: "handle", version: "1" },
      parameter: {
        source: "linear",
        target: "angle",
        propertyId: "opening",
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 90,
        followMs: 0,
      },
    },
  };
  doc.nodes.push(valve);
  return doc;
}

const deviceCatalog = new Map<string, DataDeviceRealtimeItem>([
  [
    "station/pump",
    {
      deviceId: "pump",
      runningStatus: 99999,
      runningStatusEnum: [
        { value: 42, desc: "运行" },
        { value: 17, desc: "离线" },
      ],
      data: [
        {
          key: "t",
          desc: "运行反馈",
          value: 99999,
          valueType: "number",
        },
        {
          key: "state",
          desc: "流向状态",
          value: 99999,
          valueType: "number",
          valueEnum: [
            { value: 0, desc: "停机" },
            { value: 1, desc: "正向" },
            { value: 2, desc: "反向" },
          ],
        },
        {
          key: "speed",
          desc: "流速",
          value: 99999,
          valueType: "number",
        },
        {
          key: "opening",
          desc: "开度",
          value: 99999,
          valueType: "number",
        },
      ],
    },
  ],
]);

function lookupDevice(connectionId: string, deviceId: string): DataDeviceRealtimeItem | null {
  return deviceCatalog.get(`${connectionId}/${deviceId}`) ?? null;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("motionAgentScenario", () => {
  it("generates a nested pump-pipe-valve sequence matching manual config on fixed clock and supports edit, round-trip, and single undo", () => {
    stubCanvas();
    const { frame } = manualFrames();
    const baseDoc = createDemoBaseDocument();

    const plan: Extract<MotionScenarioPlanInput, { kind: "sequence" }> = {
      kind: "sequence",
      steps: [
        {
          targetId: "device",
          duration: 800,
          groups: ["process", "pump-line"],
          inputs: [
            {
              connectionId: "station",
              deviceId: "pump",
              propertyId: "t",
              kind: "number",
              value: 1,
            },
          ],
        },
        {
          targetId: "measured",
          duration: 500,
          after: "device",
          relation: "start",
          delay: 500,
          groups: ["process", "pump-line"],
          inputs: [
            {
              connectionId: "station",
              deviceId: "pump",
              propertyId: "state",
              kind: "enum",
              value: 1,
            },
            {
              connectionId: "station",
              deviceId: "pump",
              propertyId: "speed",
              kind: "number",
              value: 0,
              keyframes: [{ at: 500, value: 40, easing: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
            },
          ],
        },
        {
          targetId: "valve",
          duration: 800,
          after: "measured",
          relation: "finish",
          inputs: [
            {
              connectionId: "station",
              deviceId: "pump",
              propertyId: "opening",
              kind: "number",
              value: 80,
            },
          ],
        },
      ],
    };

    const preview = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      plan,
    );
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.data.valid).toBe(true);
    expect(preview.data.issues).toEqual([]);
    expect(preview.data.openEnded).toBe(false);
    expect(preview.data.durationMs).toBe(1800);
    expect(preview.data.simulationMarker).toMatchObject({
      isSimulated: true,
      source: "artificial_inputs",
      liveSnapshotIncluded: false,
      deviceControlAllowed: false,
    });
    expect(
      preview.data.sequenceTimeline?.map((row) => [row.targetId, row.startAt, row.endAt]),
    ).toEqual([
      ["device", 0, 800],
      ["measured", 500, 1000],
      ["valve", 1000, 1800],
    ]);
    // 3/3 = 100% >= 25% -> approval required.
    expect(preview.data.impact.requiresApproval).toBe(true);
    expect(preview.data.impact.approvalReasons).toContain("at_least_3_and_quarter_document");

    const prepared = prepareMotionSequenceApplyForAgent(
      { document: baseDoc, materials, lookupDevice },
      { steps: plan.steps },
    );
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;

    const agentEditor = createHeadlessEditor({ initialDocument: baseDoc });
    const execResult = agentEditor.execute(prepared.command);
    expect(execResult.status).toBe("changed");
    const agentDoc = agentEditor.exportDocument();

    // Never leak live reading 99999 into generated sequence.
    expect(JSON.stringify(agentDoc)).not.toContain("99999");

    // Manual parity document.
    const manualDoc = structuredClone(baseDoc);
    manualDoc.nodes[0]!.sequence = {
      duration: 800,
      groups: ["process", "pump-line"],
      inputs: [
        { connectionId: "station", deviceId: "pump", propertyId: "t", kind: "number", value: 1 },
      ],
    };
    manualDoc.nodes[1]!.sequence = {
      duration: 500,
      after: "device",
      relation: "start",
      delay: 500,
      groups: ["process", "pump-line"],
      inputs: [
        { connectionId: "station", deviceId: "pump", propertyId: "state", kind: "enum", value: 1 },
        {
          connectionId: "station",
          deviceId: "pump",
          propertyId: "speed",
          kind: "number",
          value: 0,
          keyframes: [{ at: 500, value: 40, easing: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
        },
      ],
    };
    manualDoc.nodes[2]!.sequence = {
      duration: 800,
      after: "measured",
      relation: "finish",
      inputs: [
        {
          connectionId: "station",
          deviceId: "pump",
          propertyId: "opening",
          kind: "number",
          value: 80,
        },
      ],
    };

    expect([...planSequence(agentDoc).starts!]).toEqual([...planSequence(manualDoc).starts!]);
    expect(planSequence(agentDoc).duration).toBe(planSequence(manualDoc).duration);

    const runSample = (doc: EditorDocument) => {
      const container = document.createElement("div");
      document.body.append(container);
      const handle = createStage(container, {
        onSelectionChange: vi.fn(),
        onNodesVisualPatch: vi.fn(),
        resolveMaterialByType: (type) => materials.find((m) => m.type === type) ?? null,
      });
      const player = createScenarioPlayer(
        () => handle,
        () => {},
      );
      try {
        handle.setNodes(doc.nodes);
        player.playSequence(doc);
        const samples: Record<
          number,
          { impeller: number; dash: number; valveVis: boolean; valveRot: number }
        > = {};
        for (const t of [0, 499, 500, 600, 1000]) {
          frame(t);
          const lever = handle.stage.findOne(".valve-handle")!;
          samples[t] = {
            impeller: handle.stage.findOne(".pump-impeller")!.rotation(),
            dash: overlay(handle.stage, "measured").dashOffset(),
            valveVis: lever.visible(),
            valveRot: lever.rotation(),
          };
        }
        return samples;
      } finally {
        player.close();
        handle.destroy();
        container.remove();
      }
    };

    const agentSamples = runSample(agentDoc);
    const manualSamples = runSample(manualDoc);
    for (const t of [0, 499, 500, 600, 1000] as const) {
      expect(agentSamples[t]!.impeller).toBeCloseTo(manualSamples[t]!.impeller, 4);
      expect(agentSamples[t]!.dash).toBeCloseTo(manualSamples[t]!.dash, 4);
      expect(agentSamples[t]!.valveVis).toBe(manualSamples[t]!.valveVis);
      expect(agentSamples[t]!.valveRot).toBeCloseTo(manualSamples[t]!.valveRot, 4);
    }

    // Round-trip through JSON codec.
    const parsed = parseEditorDocumentJson(JSON.stringify(agentDoc));
    expect(parsed.ok).toBe(true);

    // Editable with formal commands and single undo restores baseDoc.
    agentEditor.execute(createSequenceGroupCommand({ ungroup: "process" }));
    expect(agentEditor.exportDocument().nodes[0]!.sequence?.groups).toEqual(["pump-line"]);
    agentEditor.undo();
    agentEditor.execute(
      createSetSequenceStepCommand("device", {
        ...agentEditor.exportDocument().nodes[0]!.sequence!,
        duration: 1200,
      }),
    );
    expect(planSequence(agentEditor.exportDocument()).duration).toBe(1800);
    agentEditor.undo();
    // Single undo removes the entire Agent sequence plan atomically.
    agentEditor.undo();
    expect(agentEditor.exportDocument().nodes.every((n) => !n.sequence)).toBe(true);
  });

  it("diagnoses missing targets, cycles with cyclePath, unreachable waits, contradictory groups, and invalid inputs (Q30)", () => {
    const baseDoc = createDemoBaseDocument();

    // Missing target
    const missingTarget = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        kind: "sequence",
        steps: [
          {
            targetId: "ghost-node",
            duration: 500,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "number",
                value: 1,
              },
            ],
          },
        ],
      },
    );
    expect(missingTarget.ok && !missingTarget.data.valid).toBe(true);
    if (missingTarget.ok) {
      expect(missingTarget.data.issues).toContainEqual(
        expect.objectContaining({
          severity: "error",
          code: "missing_target",
          targetId: "ghost-node",
        }),
      );
    }

    // 3-node dependency cycle
    const cyclePreview = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        kind: "sequence",
        steps: [
          {
            targetId: "device",
            duration: 500,
            after: "valve",
            relation: "finish",
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "number",
                value: 1,
              },
            ],
          },
          {
            targetId: "measured",
            duration: 500,
            after: "device",
            relation: "start",
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "state",
                kind: "enum",
                value: 1,
              },
            ],
          },
          {
            targetId: "valve",
            duration: 500,
            after: "measured",
            relation: "finish",
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "opening",
                kind: "number",
                value: 80,
              },
            ],
          },
        ],
      },
    );
    expect(cyclePreview.ok && !cyclePreview.data.valid).toBe(true);
    if (cyclePreview.ok) {
      const cycleIssue = cyclePreview.data.issues.find((i) => i.code === "dependency_cycle");
      expect(cycleIssue).toBeDefined();
      expect(cycleIssue?.cyclePath?.length).toBeGreaterThanOrEqual(4);
      expect(cycleIssue?.cyclePath?.[0]).toBe(
        cycleIssue?.cyclePath?.[cycleIssue.cyclePath.length - 1],
      );
    }

    // Unreachable finish wait on infinite loop (cycles: 0) & cycles threshold > parent.cycles
    const unreachablePreview = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        kind: "sequence",
        steps: [
          {
            targetId: "device",
            duration: 500,
            cycles: 0,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "number",
                value: 1,
              },
            ],
          },
          {
            targetId: "measured",
            duration: 500,
            after: "device",
            relation: "finish",
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "state",
                kind: "enum",
                value: 1,
              },
            ],
          },
        ],
      },
    );
    expect(unreachablePreview.ok && !unreachablePreview.data.valid).toBe(true);
    if (unreachablePreview.ok) {
      expect(unreachablePreview.data.issues).toContainEqual(
        expect.objectContaining({
          severity: "error",
          code: "unreachable_wait",
          targetId: "measured",
          after: "device",
        }),
      );
    }

    const cycleOverflow = prepareMotionSequenceApplyForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        steps: [
          {
            targetId: "device",
            duration: 500,
            cycles: 2,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "number",
                value: 1,
              },
            ],
          },
          {
            targetId: "measured",
            duration: 500,
            after: "device",
            relation: "cycles",
            threshold: 3,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "state",
                kind: "enum",
                value: 1,
              },
            ],
          },
        ],
      },
    );
    expect(cycleOverflow.ok).toBe(false);
    if (!cycleOverflow.ok) {
      expect(cycleOverflow.error.code).toBe("motion_scenario_invalid");
      expect(cycleOverflow.error.details.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: "unreachable_wait", targetId: "measured" }),
        ]),
      );
    }

    // Contradictory nested group parents
    const badGroups = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        kind: "sequence",
        steps: [
          {
            targetId: "device",
            duration: 500,
            groups: ["A", "B"],
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "number",
                value: 1,
              },
            ],
          },
          {
            targetId: "measured",
            duration: 500,
            groups: ["B", "A"],
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "state",
                kind: "enum",
                value: 1,
              },
            ],
          },
        ],
      },
    );
    expect(badGroups.ok && !badGroups.data.valid).toBe(true);
    if (badGroups.ok) {
      expect(badGroups.data.issues).toContainEqual(
        expect.objectContaining({ severity: "error", code: "inconsistent_group_parent" }),
      );
    }

    // Guaranteed timeoutStop is a warning (does NOT block valid demo)
    const timeoutStopPreview = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        kind: "sequence",
        steps: [
          {
            targetId: "device",
            duration: 800,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "number",
                value: 1,
              },
            ],
          },
          {
            targetId: "measured",
            duration: 500,
            after: "device",
            relation: "finish",
            timeoutMs: 300,
            onTimeout: "stop",
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "state",
                kind: "enum",
                value: 1,
              },
            ],
          },
        ],
      },
    );
    expect(timeoutStopPreview.ok && timeoutStopPreview.data.valid).toBe(true);
    if (timeoutStopPreview.ok) {
      expect(timeoutStopPreview.data.issues).toContainEqual(
        expect.objectContaining({ severity: "warning", code: "guaranteed_timeout_stop" }),
      );
    }
  });

  it("saves multi-device fault-recovery simulation scenario deterministically without live snapshots (Q46)", () => {
    const baseDoc = createDemoBaseDocument();
    const frames = [
      {
        at: 0,
        inputs: [
          {
            connectionId: "station",
            deviceId: "pump",
            propertyId: "t",
            kind: "number" as const,
            value: 1,
          },
          {
            connectionId: "station",
            deviceId: "pump",
            propertyId: "speed",
            kind: "number" as const,
            value: 40,
          },
        ],
      },
      {
        at: 1000,
        inputs: [
          {
            connectionId: "station",
            deviceId: "pump",
            propertyId: "t",
            kind: "offline" as const,
            value: null,
          },
          {
            connectionId: "station",
            deviceId: "pump",
            propertyId: "speed",
            kind: "expired" as const,
            value: null,
          },
        ],
      },
      {
        at: 2500,
        inputs: [
          {
            connectionId: "station",
            deviceId: "pump",
            propertyId: "t",
            kind: "number" as const,
            value: 1,
          },
          {
            connectionId: "station",
            deviceId: "pump",
            propertyId: "speed",
            kind: "number" as const,
            value: 60,
          },
        ],
      },
    ];

    const preview = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      { kind: "scenario", name: "故障恢复序列", frames },
    );
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.data.valid).toBe(true);
    expect(preview.data.durationMs).toBe(2500);
    expect(preview.data.existingScenarioWillBeOverwritten).toBe(false);
    expect(preview.data.impact.requiresApproval).toBe(false);
    expect(preview.data.scenarioTimeline?.[1]).toMatchObject({
      frameIndex: 1,
      at: 1000,
      faultKinds: ["expired", "offline"],
    });

    const prepared = prepareMotionScenarioSaveForAgent(
      { document: baseDoc, materials, lookupDevice },
      { name: "故障恢复序列", frames },
    );
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;

    const editor = createHeadlessEditor({ initialDocument: baseDoc });
    editor.execute(prepared.command);
    const savedDoc = editor.exportDocument();
    expect(JSON.stringify(savedDoc)).not.toContain("99999");
    expect(savedDoc.canvas.motion?.scenarios).toHaveLength(1);

    // Deterministic replay and backward scrub match manual scenario exactly.
    const manualEditor = createHeadlessEditor({ initialDocument: baseDoc });
    manualEditor.execute(createSaveScenarioCommand({ name: "故障恢复序列", frames }));
    expect(savedDoc.canvas.motion?.scenarios).toEqual(
      manualEditor.exportDocument().canvas.motion?.scenarios,
    );

    const history: Array<{ at: number; frame: ReturnType<typeof projectScenarioInputs> }> = [];
    const states: ScenarioState[] = [];
    const player = createScenarioPlayer(
      () => ({
        seekSimulation: (packets, pos) => {
          const active = [...packets].reverse().find((p) => p.at <= pos);
          if (active) history.push({ at: pos, frame: active.frame });
        },
        setMotionSimulation: vi.fn(),
      }),
      (s) => states.push(s),
    );
    player.load(savedDoc, savedDoc.canvas.motion!.scenarios![0]!);
    for (const t of [0, 1000, 2500, 1000, 2500]) player.seek(t);
    expect(history.find((h) => h.at === 1000)?.frame.feedbackIssues).toBeDefined();
    const first1000 = history.filter((h) => h.at === 1000)[0]!.frame;
    const second1000 = history.filter((h) => h.at === 1000)[1]!.frame;
    expect(second1000).toEqual(first1000);
    const first2500 = history.filter((h) => h.at === 2500)[0]!.frame;
    const second2500 = history.filter((h) => h.at === 2500)[1]!.frame;
    expect(second2500).toEqual(first2500);
    player.close();

    // Collision without overwriteExisting is rejected; with overwriteExisting requires approval.
    const collision = prepareMotionScenarioSaveForAgent(
      { document: savedDoc, materials, lookupDevice },
      { name: "故障恢复序列", frames },
    );
    expect(collision.ok).toBe(false);
    if (!collision.ok) {
      expect(collision.error.details.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: "scenario_already_exists" })]),
      );
    }

    const overwritePreview = previewMotionScenarioForAgent(
      { document: savedDoc, materials, lookupDevice },
      { kind: "scenario", name: "故障恢复序列", frames, overwriteExisting: true },
    );
    expect(overwritePreview.ok).toBe(true);
    if (overwritePreview.ok) {
      expect(overwritePreview.data.valid).toBe(true);
      expect(overwritePreview.data.existingScenarioWillBeOverwritten).toBe(true);
      expect(overwritePreview.data.impact.requiresApproval).toBe(true);
      expect(overwritePreview.data.impact.approvalReasons).toContain(
        "overwrites_existing_scenario",
      );
    }

    // Undo removes the saved scenario cleanly.
    editor.undo();
    expect(editor.exportDocument().canvas.motion?.scenarios ?? []).toHaveLength(0);

    // Non-monotonic frames & unbound field are rejected.
    const badFrames = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        kind: "scenario",
        name: "乱序场景",
        frames: [
          {
            at: 1000,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "missingProp",
                kind: "number",
                value: 1,
              },
            ],
          },
          {
            at: 500,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "offline",
                value: 1,
              },
            ],
          },
        ],
      },
    );
    expect(badFrames.ok && !badFrames.data.valid).toBe(true);
    if (badFrames.ok) {
      expect(badFrames.data.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: "non_monotonic_frames", frameIndex: 1 }),
          expect.objectContaining({ code: "unbound_input", propertyId: "missingProp" }),
          expect.objectContaining({ code: "invalid_fault_value", propertyId: "t" }),
        ]),
      );
    }
  });

  it("supports clearing existing sequence steps and exposes createApplySequencePlanCommand atomically", () => {
    const baseDoc = createDemoBaseDocument();
    const editor = createHeadlessEditor({ initialDocument: baseDoc });
    editor.execute(
      createApplySequencePlanCommand({
        steps: [
          {
            nodeId: "device",
            step: {
              duration: 500,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "t",
                  kind: "number",
                  value: 1,
                },
              ],
            },
          },
          {
            nodeId: "measured",
            step: {
              duration: 500,
              after: "device",
              relation: "finish",
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "state",
                  kind: "enum",
                  value: 1,
                },
              ],
            },
          },
        ],
      }),
    );
    const withSteps = editor.exportDocument();
    expect(withSteps.nodes[0]!.sequence).toBeDefined();
    expect(withSteps.nodes[1]!.sequence).toBeDefined();

    const clearPreview = previewMotionScenarioForAgent(
      { document: withSteps, materials, lookupDevice },
      {
        kind: "sequence",
        steps: [
          {
            targetId: "valve",
            duration: 600,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "opening",
                kind: "number",
                value: 50,
              },
            ],
          },
        ],
        clearTargetIds: ["device", "measured"],
      },
    );
    expect(clearPreview.ok && clearPreview.data.valid).toBe(true);
    if (clearPreview.ok) {
      expect(clearPreview.data.impact.requiresApproval).toBe(true);
      expect(clearPreview.data.impact.approvalReasons).toContain("clears_existing_sequence_steps");
    }
    const clearPrepared = prepareMotionSequenceApplyForAgent(
      { document: withSteps, materials, lookupDevice },
      {
        steps: [
          {
            targetId: "valve",
            duration: 600,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "opening",
                kind: "number",
                value: 50,
              },
            ],
          },
        ],
        clearTargetIds: ["device", "measured"],
      },
    );
    expect(clearPrepared.ok).toBe(true);
    if (!clearPrepared.ok) return;
    editor.execute(clearPrepared.command);
    expect(editor.exportDocument().nodes[0]!.sequence).toBeUndefined();
    expect(editor.exportDocument().nodes[1]!.sequence).toBeUndefined();
    expect(editor.exportDocument().nodes[2]!.sequence?.duration).toBe(600);
    editor.undo();
    expect(editor.exportDocument().nodes[0]!.sequence).toBeDefined();
    expect(editor.exportDocument().nodes[1]!.sequence).toBeDefined();
    expect(editor.exportDocument().nodes[2]!.sequence).toBeUndefined();
  });

  it("verifies runtime natural completion, manual stop/cancel cleanup, timeout stop/continue, and no spurious missing_predecessor on flagged steps (Q30)", () => {
    const baseDoc = createDemoBaseDocument();

    // Flagged predecessor does not cause a misleading missing_predecessor on its dependent step
    const flaggedPreview = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      {
        kind: "sequence",
        steps: [
          {
            targetId: "device",
            duration: 500,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "unboundField",
                kind: "number",
                value: 1,
              },
            ],
          },
          {
            targetId: "measured",
            duration: 500,
            after: "device",
            relation: "finish",
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "state",
                kind: "enum",
                value: 1,
              },
            ],
          },
        ],
      },
    );
    expect(flaggedPreview.ok && !flaggedPreview.data.valid).toBe(true);
    if (flaggedPreview.ok) {
      expect(flaggedPreview.data.issues.some((i) => i.code === "unbound_input")).toBe(true);
      expect(flaggedPreview.data.issues.some((i) => i.code === "missing_predecessor")).toBe(false);
    }

    // Empty frame.inputs rejected even when bypassing protocol schema
    const emptyFramePreview = previewMotionScenarioForAgent(
      { document: baseDoc, materials, lookupDevice },
      { kind: "scenario", name: "空帧", frames: [{ at: 0, inputs: [] }] },
    );
    expect(emptyFramePreview.ok && !emptyFramePreview.data.valid).toBe(true);

    // Runtime timeoutStop, timeout continue, manual stop/cancel, and natural completion on Agent-generated sequence
    const { frame, pending } = manualFrames();
    const seekSimulation = vi.fn();
    const setMotionSimulation = vi.fn();
    const states: ScenarioState[] = [];
    const player = createScenarioPlayer(
      () => ({ seekSimulation, setMotionSimulation }),
      (s) => states.push(s),
    );
    const buildWithEvent = (onTimeout: "stop" | "continue") => {
      const prepared = prepareMotionSequenceApplyForAgent(
        { document: baseDoc, materials, lookupDevice },
        {
          steps: [
            {
              targetId: "device",
              duration: 400,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "t",
                  kind: "number",
                  value: 1,
                },
              ],
            },
            {
              targetId: "measured",
              duration: 400,
              after: "device",
              relation: "event",
              signal: "go",
              timeoutMs: 300,
              onTimeout,
              inputs: [
                {
                  connectionId: "station",
                  deviceId: "pump",
                  propertyId: "state",
                  kind: "enum",
                  value: 1,
                },
              ],
            },
          ],
        },
      );
      expect(prepared.ok).toBe(true);
      if (!prepared.ok) throw new Error("expected valid event sequence");
      const ed = createHeadlessEditor({ initialDocument: baseDoc });
      ed.execute(prepared.command);
      return ed.exportDocument();
    };

    try {
      // Timeout stop releases frames and clears simulation
      player.playSequence(buildWithEvent("stop"));
      frame(0);
      frame(300);
      expect(states[states.length - 1]?.outcome).toBe("timedOut");
      expect(pending.size).toBe(0);
      expect(setMotionSimulation).toHaveBeenLastCalledWith(null);

      // Timeout continue proceeds to natural completion
      player.playSequence(buildWithEvent("continue"));
      frame(0);
      frame(300);
      frame(700);
      expect(states[states.length - 1]?.outcome).toBe("completed");
      expect(pending.size).toBe(0);

      // Manual stop / cancel releases pending waits and clears simulation
      player.playSequence(buildWithEvent("stop"));
      frame(0);
      frame(100);
      player.stopSequence();
      player.emitSequenceEvent("go");
      expect(states[states.length - 1]?.outcome).toBe("stopped");
      expect(pending.size).toBe(0);
      expect(setMotionSimulation).toHaveBeenLastCalledWith(null);
    } finally {
      player.close();
    }
  });
});
