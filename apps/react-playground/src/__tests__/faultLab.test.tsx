// @vitest-environment jsdom

import {
  checkMotionPublish,
  createSetRotationRuleCommand,
  createSetStyleRulesCommand,
  detachMotionTemplate,
  EditorMode,
  motionReferences,
  parseEditorDocumentJson,
  planMotionCopy,
  planMotionEntry,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import { createCanvasContextStub } from "../../../shared/demoStageTestUtils";
import {
  createCanonicalEditedFaultLabCommand,
  createCanonicalEditedFaultLabDocument,
  createFaultLabDeviceLookup,
  createFaultLabDocument,
  createFaultLabScenario,
  FAULT_LAB_IDS,
  FAULT_LAB_MILESTONES_MS,
  FAULT_LAB_SCENARIO_NAME,
  faultLabFrames,
} from "../../../shared/faultLab";
import { mountFaultLabControls } from "../../../shared/faultLabControls";
import {
  applyFaultLabLiveSnapshot,
  createFaultLabStage,
  readFaultLabStageSnapshot,
  runFaultLabPlaybackVsSeekParity,
} from "../../../shared/faultLabTestUtils";

describe("Fault Simulation Center & Fixed-Clock Regression (React shell)", () => {
  const cleanups: Array<() => void> = [];

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
    document.body.innerHTML = "";
  });

  it(
    "matches Vue behavior on same-name P-01 isolation, explicit null non-fallback, rule conflict override, valve retarget, and 0-6s fixed-clock replay parity (Q20 / Q24 / Q26 / Q47 / Q65 / Q69)",
    { timeout: 15_000 },
    () => {
      const doc = createFaultLabDocument();
      const { handle, container } = createFaultLabStage(createBuiltinMaterials(), doc);
      cleanups.push(() => {
        handle.destroy();
        container.remove();
      });

      // 1. Live scoped vs flat isolation & conflict arbitration
      handle.setMode(EditorMode.DISPLAY);
      const iso = applyFaultLabLiveSnapshot(handle, doc, {
        hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
        hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
      });
      expect(iso.ambiguousBindingKeys).toEqual([
        { key: "P-01:temperature", connectionIds: ["station-a", "station-b"] },
      ]);
      const liveConflict = readFaultLabStageSnapshot(handle);
      expect(liveConflict.stationAFill).toBe("#dcfce7");
      expect(liveConflict.stationBFill).toBe("#f97316");
      expect(liveConflict.conflictFill).toBe("#dc2626");
      expect(liveConflict.conflictStroke).toBe("#0284c7");
      expect(liveConflict.conflictReport?.styles.find((s) => s.id === "overtemp")).toMatchObject({
        status: "overridden",
        decisions: [{ property: "fill", reason: "priority", winner: "fault", final: "#dc2626" }],
      });

      // Station B explicit null does NOT fall back to flat 50; clearing fault restores overtemp orange.
      applyFaultLabLiveSnapshot(handle, doc, {
        hostBindingValues: faultLabFrames.stationBEmptyFaultCleared.flatValues,
        hostScopedBindingValues: faultLabFrames.stationBEmptyFaultCleared.scopedValues,
      });
      const cleared = readFaultLabStageSnapshot(handle);
      expect(cleared.stationBText).toContain("--");
      expect(cleared.stationBText).not.toContain("50");
      expect(cleared.stationBFill).toBe("#f8fafc");
      expect(cleared.conflictFill).toBe("#f97316");
      expect(cleared.conflictStroke).toBe("#0284c7");

      // 2. Deterministic 0-6s full playback vs direct forward/reverse seek parity
      const scenario = createFaultLabScenario();
      const { playbackByTime, forwardSeekByTime, reverseSeekByTime } =
        runFaultLabPlaybackVsSeekParity(handle, doc, scenario, FAULT_LAB_MILESTONES_MS);

      for (const ms of FAULT_LAB_MILESTONES_MS) {
        expect(forwardSeekByTime.get(ms)).toEqual(playbackByTime.get(ms));
        expect(reverseSeekByTime.get(ms)).toEqual(playbackByTime.get(ms));
      }

      expect(playbackByTime.get(0)?.rotorFeedback).toContain("等待首包");
      expect(playbackByTime.get(1000)?.rotorFeedback).toContain("30");
      expect(playbackByTime.get(2000)?.rotorAngle).toBeCloseTo(180, 4);
      expect(playbackByTime.get(3250)!.rotorAngle! % 360).toBeCloseTo(90, 4);
      expect(playbackByTime.get(4000)?.rotorReport?.rotation).toMatchObject({
        status: "degraded",
        playback: "stopped",
        feedback: "running",
        parameterIssue: "missingField",
      });
      expect(playbackByTime.get(4500)?.rotorAngle).toBe(playbackByTime.get(4000)?.rotorAngle);
      expect(playbackByTime.get(5000)?.rotorFeedback).toContain("未知");
      expect(playbackByTime.get(6000)?.rotorFeedback).toContain("离线");
      expect(playbackByTime.get(6000)?.rotorAngle).toBe(playbackByTime.get(4000)?.rotorAngle);

      // Valve mid-transition retarget: 18 -> 45 -> 40.5 -> 36 (never reaches 72)
      expect(playbackByTime.get(0)?.valveAngle).toBe(18);
      expect(playbackByTime.get(1100)?.valveAngle).toBe(45);
      expect(playbackByTime.get(1200)?.valveAngle).toBe(40.5);
      expect(playbackByTime.get(1300)?.valveAngle).toBe(36);
    },
  );

  it("edits, exports, and reopens fault-lab scenarios, verifies template vs preset differences and publish checks in React controller (Q12 / Q47 / Q49 / Q50 / Q72)", () => {
    const materials = createBuiltinMaterials();
    const lookup = createFaultLabDeviceLookup();
    const controller = createEditorController({ initialDocument: createFaultLabDocument() });

    // 1. Modify scenario, verify undo/redo and clean JSON export without real data.
    expect(controller.actions.execute(createCanonicalEditedFaultLabCommand()).status).toBe(
      "changed",
    );
    expect(controller.exportDocument().canvas.motion?.scenarios?.[0]?.frames).toHaveLength(9);
    controller.actions.undo();
    expect(controller.exportDocument().canvas.motion?.scenarios?.[0]?.frames).toHaveLength(8);
    controller.actions.redo();

    const exportedJson = JSON.stringify(controller.exportDocument());
    expect(exportedJson).toBe(JSON.stringify(createCanonicalEditedFaultLabDocument()));
    expect(exportedJson).not.toContain("P-01:temperature");
    expect(exportedJson).not.toContain("station-a-gateway");

    const parsed = parseEditorDocumentJson(exportedJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // 2. Reopen in clean React controller and verify 7000 ms recovery frame.
    const reopened = createEditorController({ initialDocument: parsed.value });
    const reopenedDoc = reopened.exportDocument();
    const { handle, container } = createFaultLabStage(materials, reopenedDoc);
    cleanups.push(() => {
      handle.destroy();
      container.remove();
    });
    const scenario = reopenedDoc.canvas.motion?.scenarios?.find(
      (s) => s.name === FAULT_LAB_SCENARIO_NAME,
    );
    expect(scenario).toBeDefined();
    if (!scenario) return;
    const { playbackByTime } = runFaultLabPlaybackVsSeekParity(
      handle,
      reopenedDoc,
      scenario,
      [0, 6000, 7000],
    );
    expect(playbackByTime.get(7000)?.rotorFeedback).toContain("45");
    expect(playbackByTime.get(7000)?.valveText).toContain("50");
    expect(playbackByTime.get(7000)?.valveAngle).toBe(36);
    expect(playbackByTime.get(7000)?.conflictFill).toBe("#16a34a");

    // 3. Independent preset vs shared template sync + detach + 4-target preflight
    expect(motionReferences(reopened.exportDocument()).map((r) => r.nodeId)).toEqual([
      FAULT_LAB_IDS.nodes.templatePump1,
      FAULT_LAB_IDS.nodes.templatePump2,
    ]);
    const p1 = reopened
      .exportDocument()
      .nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)!;
    expect(
      reopened.actions.execute(
        createSetRotationRuleCommand(FAULT_LAB_IDS.nodes.templatePump1, {
          ...p1.motion!.rotation!,
          rpm: 48,
          direction: "counterclockwise",
        }),
      ).status,
    ).toBe("changed");
    const publishPlan = planMotionEntry(
      reopened.exportDocument(),
      FAULT_LAB_IDS.library.sharedTemplateId,
      materials,
      lookup,
      FAULT_LAB_IDS.nodes.templatePump1,
    );
    expect(reopened.actions.execute(publishPlan.command()).status).toBe("changed");
    expect(
      reopened.exportDocument().nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump2)
        ?.motion?.rotation?.rpm,
    ).toBe(48);
    expect(
      reopened.exportDocument().nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.presetPump3)?.motion
        ?.rotation?.rpm,
    ).toBe(30);

    expect(
      reopened.actions.execute(detachMotionTemplate(FAULT_LAB_IDS.nodes.templatePump2)).status,
    ).toBe("changed");
    const batchPlan = planMotionCopy(
      reopened.exportDocument(),
      FAULT_LAB_IDS.nodes.rotorPump,
      materials,
      lookup,
      { mode: "adapt", merge: "replace" },
    );
    expect(
      batchPlan.rows.find((r) => r.id === FAULT_LAB_IDS.nodes.missingFieldPump)?.issues,
    ).toContainEqual({ code: "missing", detail: "speed" });
    expect(
      batchPlan.rows.find((r) => r.id === FAULT_LAB_IDS.nodes.missingPartPanel)?.issues,
    ).toContainEqual({ code: "part", detail: "impeller" });

    // 4. Publish checks locate broken binding and clear after repair.
    const beforeFix = checkMotionPublish(reopened.exportDocument(), { materials, lookup });
    expect(beforeFix.canPublish).toBe(false);
    expect(beforeFix.issues).toContainEqual(
      expect.objectContaining({
        code: "binding",
        severity: "error",
        nodeId: FAULT_LAB_IDS.nodes.brokenBindingNode,
      }),
    );

    const brokenNode = reopened
      .exportDocument()
      .nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.brokenBindingNode)!;
    const brokenRule = brokenNode.motion!.styles![0]!;
    expect(
      reopened.actions.execute(
        createSetStyleRulesCommand(FAULT_LAB_IDS.nodes.brokenBindingNode, [
          {
            id: brokenRule.id,
            name: brokenRule.name,
            enabled: brokenRule.enabled,
            priority: brokenRule.priority,
            fill: brokenRule.fill,
            propertyId: "run",
            equals: true,
            device: {
              connectionId: FAULT_LAB_IDS.connections.stationA,
              deviceId: FAULT_LAB_IDS.devices.conflictUnit,
            },
          },
        ]),
      ).status,
    ).toBe("changed");
    expect(checkMotionPublish(reopened.exportDocument(), { materials, lookup }).canPublish).toBe(
      true,
    );
  });

  it("mounts fault-lab controls in React shell with milestone scrubbing, publish check jump, and Esc exit", () => {
    expect(getDemoCase("fault-lab")?.id).toBe("fault-lab");
    window.history.replaceState({}, "", "/?demo=fault-lab&lang=en");
    const doc = createFaultLabDocument();
    const materials = createBuiltinMaterials();
    const controller = createEditorController({ initialDocument: doc });
    const { handle, container } = createFaultLabStage(materials, doc, "en-US");
    handle.setMode(EditorMode.PREVIEW);
    const root = document.createElement("div");
    document.body.append(root);

    const renders: DemoShellProps[] = [];
    const unmount = mountFaultLabControls(
      root,
      doc,
      (props) => {
        renders.push(props);
        handle.setMode(props.mode);
        handle.setMotionViewer(props.motionViewer);
        applyFaultLabLiveSnapshot(handle, doc, {
          hostBindingValues: props.bindingValues,
          hostScopedBindingValues: props.scopedBindingValues,
        });
      },
      {
        getStage: () => handle,
        getDocument: () => controller.exportDocument(),
        getMaterials: () => materials,
        onSelectNode: (id) => controller.actions.setSelectedNodeIds([id]),
        onResetDocument: (next) =>
          controller.resetDocument(next, { lifecycleType: "replace", reason: "fault-lab" }),
        onSetPurpose: (purpose) => controller.actions.setCanvasPurpose(purpose),
      },
    );
    cleanups.push(() => {
      unmount();
      handle.destroy();
      container.remove();
      root.remove();
    });

    expect(renders[0]?.locale).toBe("en-US");
    document.querySelector<HTMLButtonElement>('button[data-milestone="5000"]')?.click();
    expect(document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source")).toBe(
      "simulation",
    );
    document.querySelector<HTMLButtonElement>('button[data-action="publish-check"]')?.click();
    expect(controller.getSnapshot().selectedNodeIds).toEqual([
      FAULT_LAB_IDS.nodes.brokenBindingNode,
    ]);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source")).toBe(
      "live",
    );
  });
});
