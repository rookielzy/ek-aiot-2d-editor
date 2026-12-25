import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import {
  checkMotionPublish,
  collectRequiredBindingSources,
  createScenarioPlayer,
  EditorMode,
  parseEditorDocumentJson,
  resolvePipeFlowState,
  validateEditorDocument,
} from "@ek-aiot/2d-editor-core";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDemoCase } from "../../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../../shared/demoControls";
import {
  createGetRequestDescriptor,
  findKonvaChildren,
  readKonvaDash,
} from "../../../shared/demoStageTestUtils";
import {
  POWER_MONITOR_SCENARIO_NAME,
  createPowerMonitorDocument,
  createPowerMonitorScenario,
  formatPowerMonitorSummary,
  powerMonitorFrames,
} from "../../../shared/powerMonitor";
import {
  createCanonicalEditedPowerMonitorJson,
  createCanvasContextStub,
  createPowerStage,
  readPowerStageState,
  toNodeBindingValues,
} from "../../../shared/powerMonitorTestUtils";

function manualFrames() {
  let nextId = 1;
  const pending = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    pending.delete(id);
  });
  return {
    pending,
    frame(ms: number) {
      const batch = [...pending.values()];
      pending.clear();
      for (const callback of batch) callback(ms);
    },
  };
}

describe("power distribution monitoring demo (#76)", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });

  it("registers a valid v6 document with clean publish checks and deterministic scenario inputs", () => {
    const powerCase = getDemoCase("power");
    expect(powerCase?.id).toBe("power");
    expect(powerCase?.defaultFrame).toBe("forward");

    const doc = createPowerMonitorDocument();
    expect(validateEditorDocument(doc).ok).toBe(true);
    expect(doc.schemaVersion).toBe(6);
    expect(doc.canvas.motion?.purpose).toBe("monitoring");
    expect(doc.canvas.motion?.scenarios).toEqual([createPowerMonitorScenario()]);
    expect(doc.canvas.motion?.scenarios?.[0]?.name).toBe(POWER_MONITOR_SCENARIO_NAME);

    const sources = collectRequiredBindingSources(doc);
    expect(sources.map((s) => `${s.deviceId}:${s.propertyId}`).sort()).toEqual([
      "cabinet:power",
      "meter:power",
    ]);

    const materials = createBuiltinMaterials();
    const report = checkMotionPublish(doc, { materials });
    expect(report.canPublish).toBe(true);
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);

    const parsed = parseEditorDocumentJson(JSON.stringify(doc));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(doc);

    const scenario = doc.canvas.motion!.scenarios![0]!;
    expect(scenario.frames.map((f) => f.at)).toEqual([0, 1000, 2000, 3000, 4000, 5000]);
    for (const frame of scenario.frames) {
      for (const input of frame.inputs) {
        expect(Object.keys(input).sort()).toEqual([
          "connectionId",
          "deviceId",
          "kind",
          "propertyId",
          "value",
        ]);
      }
    }
  });

  it("reverses energy flow direction on sign change while preserving actual values and independent breaker feedback", () => {
    const { frame } = manualFrames();
    const doc = createPowerMonitorDocument();
    const busGeometry = doc.nodes.find((n) => n.id === "bus")!.geometryData!;
    expect(resolvePipeFlowState(busGeometry, { speed: 60 }, 0)).toEqual({
      velocity: 60,
      direction: 1,
    });
    expect(resolvePipeFlowState(busGeometry, { speed: -45 }, 1)).toEqual({
      velocity: -45,
      direction: -1,
    });
    expect(resolvePipeFlowState(busGeometry, { speed: 0 }, -1)).toEqual({
      velocity: 0,
      direction: 0,
    });

    const { handle, container } = createPowerStage(createBuiltinMaterials(), doc, "zh-CN");
    try {
      handle.setMode(EditorMode.DISPLAY);
      const busGroup = findKonvaChildren(handle.stage, "#bus")[0];
      const busOverlay = () =>
        findKonvaChildren(busGroup, "Line").find((shape) => {
          const dash = readKonvaDash(shape);
          return Array.isArray(dash) && dash.length > 0;
        });

      const forward = powerMonitorFrames.forward.values;
      handle.setBindingValues(forward, toNodeBindingValues(forward));
      let state = readPowerStageState(handle);
      expect(state.cabinetState).toBe("● 通电 / On");
      expect(state.cabinetLampFills).toEqual(["#16a34a"]);
      expect(state.meterNeedleAngle).toBeCloseTo(351);
      expect(state.meterFeedback).toBe("60.0 kW · 负载 80%");
      expect(state.meterReading).toBe("功率 / Power: 60.0 kW");
      expect(state.busState).toBe("正向 · 60");

      const dashPeriod = readKonvaDash(busOverlay())!.reduce((sum, n) => sum + n, 0);
      expect(dashPeriod).toBeGreaterThan(0);

      // Advance 100 ms forward at +60 px/s -> offset moves by -6 mod period.
      frame(0);
      frame(100);
      const offsetAfterForward = readPowerStageState(handle).busDashOffset!;
      const expectedForward = (((dashPeriod - 6) % dashPeriod) + dashPeriod) % dashPeriod;
      expect(offsetAfterForward).toBeCloseTo(expectedForward, 4);

      // Flip power sign to -45 kW while keeping breaker energized.
      const reverse = powerMonitorFrames.reverse.values;
      handle.setBindingValues(reverse, toNodeBindingValues(reverse));
      state = readPowerStageState(handle);
      expect(state.cabinetState).toBe("● 通电 / On");
      expect(state.cabinetLampFills).toEqual(["#16a34a"]);
      expect(state.busState).toBe("反向 · -45");
      expect(state.meterFeedback).toBe("-45.0 kW · 负载 28%");
      expect(state.meterReading).toBe("功率 / Power: -45.0 kW");
      // Meter starts transitioning from 351° toward 209.25° over 200 ms.
      expect(state.meterNeedleAngle).toBeCloseTo(351);

      // Midpoint (100 ms into 200 ms transition): 351 -> 280.125; bus moves +4.5 px/step continuously.
      frame(200);
      state = readPowerStageState(handle);
      expect(state.meterNeedleAngle).toBeCloseTo(280.125);
      const expectedReverse1 = (offsetAfterForward + 4.5) % dashPeriod;
      expect(state.busDashOffset).toBeCloseTo(expectedReverse1, 4);

      // End of transition (200 ms elapsed): 209.25°; bus continues reversing without reset.
      frame(300);
      state = readPowerStageState(handle);
      expect(state.meterNeedleAngle).toBeCloseTo(209.25);
      const expectedReverse2 = (expectedReverse1 + 4.5) % dashPeriod;
      expect(state.busDashOffset).toBeCloseTo(expectedReverse2, 4);

      // Breaker energized with zero power stays energized.
      const energizedZero = { "cabinet:power": true, "meter:power": 0 };
      handle.setBindingValues(energizedZero, toNodeBindingValues(energizedZero));
      frame(400);
      frame(600);
      state = readPowerStageState(handle);
      expect(state.cabinetState).toBe("● 通电 / On");
      expect(state.busState).toBe("停止 · 0");
      expect(state.meterNeedleAngle).toBeCloseTo(270);

      // Breaker open with zero power shows open breaker.
      const breakerOff = powerMonitorFrames.breakerOff.values;
      handle.setBindingValues(breakerOff, toNodeBindingValues(breakerOff));
      state = readPowerStageState(handle);
      expect(state.cabinetState).toBe("○ 断电 / Off");
      expect(state.cabinetLampFills).toEqual(["#64748b"]);

      // Independent feedback: breaker open even if meter still reports +60 kW.
      const contradictory = { "cabinet:power": false, "meter:power": 60 };
      handle.setBindingValues(contradictory, toNodeBindingValues(contradictory));
      state = readPowerStageState(handle);
      expect(state.cabinetState).toBe("○ 断电 / Off");
      expect(state.cabinetLampFills).toEqual(["#64748b"]);
      expect(state.busState).toBe("正向 · 60");
      expect(state.meterReading).toBe("功率 / Power: 60.0 kW");

      // Overrange positive and negative readings clamp needle while keeping raw numbers and notice.
      handle.setMotionViewer({ mode: "static" });
      const overHigh = { "cabinet:power": true, "meter:power": 120 };
      handle.setBindingValues(overHigh, toNodeBindingValues(overHigh));
      state = readPowerStageState(handle);
      expect(state.meterNeedleAngle).toBeCloseTo(405);
      expect(state.meterFeedback).toBe("120.0 kW · 负载 100% · 超限");
      expect(state.meterReading).toBe("功率 / Power: 120.0 kW");

      const overLow = { "cabinet:power": true, "meter:power": -120 };
      handle.setBindingValues(overLow, toNodeBindingValues(overLow));
      state = readPowerStageState(handle);
      expect(state.meterNeedleAngle).toBeCloseTo(135);
      expect(state.meterFeedback).toBe("-120.0 kW · 负载 0% · 超限");
      expect(state.meterReading).toBe("功率 / Power: -120.0 kW");
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("retains acknowledged-active host alarms and prevents canvas clicks from acknowledging alarms or switching breakers", () => {
    const doc = createPowerMonitorDocument();
    const materials = createBuiltinMaterials();

    for (const locale of ["zh-CN", "en-US"] as const) {
      const en = locale === "en-US";
      const { handle, container } = createPowerStage(materials, doc, locale);
      try {
        handle.setMode(EditorMode.DISPLAY);
        const forward = powerMonitorFrames.forward.values;
        handle.setBindingValues(forward, toNodeBindingValues(forward));

        handle.setMotionViewer({}, powerMonitorFrames.alarmUnack.hostAlarms);
        expect(readPowerStageState(handle).cabinetAlarm).toBe(
          en ? "Alarm · unacknowledged" : "告警 · 未确认",
        );

        // Update alarm to acknowledged-but-active while paused.
        handle.setMotionPaused(true);
        handle.setMotionViewer({}, powerMonitorFrames.alarmAckActive.hostAlarms);
        expect(readPowerStageState(handle).cabinetAlarm).toBe(
          en ? "Alarm · acknowledged, active" : "告警 · 已确认仍激活",
        );

        // Resume and switch to static: alarm persists.
        handle.setMotionPaused(false);
        expect(readPowerStageState(handle).cabinetAlarm).toBe(
          en ? "Alarm · acknowledged, active" : "告警 · 已确认仍激活",
        );
        handle.setMotionViewer({ mode: "static" });
        expect(readPowerStageState(handle).cabinetAlarm).toBe(
          en ? "Alarm · acknowledged, active" : "告警 · 已确认仍激活",
        );

        // Simulate local clicks/pointer events on cabinet, alarm badge, style badge, and container.
        const cabinetGroup = findKonvaChildren(handle.stage, "#cabinet")[0];
        const alarmNode = findKonvaChildren(handle.stage, ".host-alarm")[0];
        const styleNode = findKonvaChildren(cabinetGroup, ".style-feedback")[0];
        for (const target of [cabinetGroup, alarmNode, styleNode]) {
          target?.fire("pointerdown");
          target?.fire("pointerup");
          target?.fire("click");
        }
        container.dispatchEvent(new MouseEvent("click", { bubbles: true }));

        const afterClick = readPowerStageState(handle);
        expect(afterClick.cabinetAlarm).toBe(
          en ? "Alarm · acknowledged, active" : "告警 · 已确认仍激活",
        );
        expect(afterClick.cabinetState).toBe("● 通电 / On");
        expect(afterClick.cabinetLampFills).toEqual(["#16a34a"]);

        // Only host passing an empty snapshot clears the alarm.
        handle.setMotionViewer({}, {});
        expect(readPowerStageState(handle).cabinetAlarm).toBeUndefined();
      } finally {
        handle.destroy();
        container.remove();
      }
    }
  });

  it("stays readable in static, non-color, and disconnected/interrupted states", () => {
    const doc = createPowerMonitorDocument();
    const materials = createBuiltinMaterials();

    for (const locale of ["zh-CN", "en-US"] as const) {
      const en = locale === "en-US";
      for (const viewerMode of ["full", "static"] as const) {
        const { handle, container } = createPowerStage(materials, doc, locale);
        try {
          handle.setMode(EditorMode.DISPLAY);
          handle.setMotionViewer({ mode: viewerMode });

          const forward = powerMonitorFrames.forward.values;
          handle.setBindingValues(forward, toNodeBindingValues(forward));
          let state = readPowerStageState(handle);
          expect(state.cabinetState).toBe("● 通电 / On");
          expect(state.busState).toBe(en ? "Forward · 60" : "正向 · 60");
          if (viewerMode === "static") {
            expect(state.busArrowVisible).toBe(true);
            expect(state.busArrowDirection).toBe("forward");
            expect(state.meterNeedleAngle).toBeCloseTo(351);
          }

          const reverse = powerMonitorFrames.reverse.values;
          handle.setBindingValues(reverse, toNodeBindingValues(reverse));
          state = readPowerStageState(handle);
          expect(state.busState).toBe(en ? "Reverse · -45" : "反向 · -45");
          if (viewerMode === "static") {
            expect(state.busArrowVisible).toBe(true);
            expect(state.busArrowDirection).toBe("reverse");
            expect(state.meterNeedleAngle).toBeCloseTo(209.25);
          }

          const breakerOff = powerMonitorFrames.breakerOff.values;
          handle.setBindingValues(breakerOff, toNodeBindingValues(breakerOff));
          expect(readPowerStageState(handle).cabinetState).toBe("○ 断电 / Off");

          // Missing / disconnected values with active acknowledged host alarm.
          handle.setMotionViewer({ mode: viewerMode }, powerMonitorFrames.disconnected.hostAlarms);
          const disconnected = powerMonitorFrames.disconnected.values;
          handle.setBindingValues(disconnected, toNodeBindingValues(disconnected));
          state = readPowerStageState(handle);
          expect(state.cabinetState).toBe(en ? "Unknown signal · power" : "信号未知 · power");
          expect(state.cabinetLampFills).toEqual([]);
          expect(state.meterNeedleAngle).toBeUndefined();
          expect(state.meterFeedback).toBe(en ? "Unknown signal" : "信号未知");
          expect(state.meterReading).toBe("功率 / Power: -- kW");
          expect(state.busArrowVisible).toBe(false);
          expect(state.busState).toBe(en ? "Waiting for data" : "等待首包");
          expect(state.cabinetAlarm).toBe(
            en ? "Alarm · acknowledged, active" : "告警 · 已确认仍激活",
          );

          // Explicit communication interruption reported by host.
          handle.setBindingValues({}, {}, undefined, undefined, {
            cabinet: "interrupted",
            meter: "interrupted",
          });
          state = readPowerStageState(handle);
          expect(state.cabinetState).toBe(
            en ? "Unknown · Connection lost · power" : "未知 · 通信中断 · power",
          );
          expect(state.cabinetLampFills).toEqual([]);
        } finally {
          handle.destroy();
          container.remove();
        }
      }
    }
  });

  it("replays the power scenario deterministically forward and out of order with dual-Stage isolation", () => {
    const doc = createPowerMonitorDocument();
    const materials = createBuiltinMaterials();
    const scenario = doc.canvas.motion!.scenarios![0]!;
    const timestamps = [0, 1000, 1100, 1200, 2000, 3000, 3200, 4000, 5000];
    const scrambled = [5000, 1200, 0, 4000, 1100, 3200, 1000, 2000, 3000];

    const stageA = createPowerStage(materials, doc, "zh-CN");
    const stageB = createPowerStage(materials, doc, "zh-CN");
    stageA.handle.setMode(EditorMode.PREVIEW);
    stageB.handle.setMode(EditorMode.PREVIEW);
    const playerA = createScenarioPlayer(
      () => stageA.handle,
      () => {},
    );
    const playerB = createScenarioPlayer(
      () => stageB.handle,
      () => {},
    );
    try {
      playerA.load(doc, scenario);
      playerB.load(doc, scenario);

      const forwardSnapshots = new Map<number, ReturnType<typeof readPowerStageState>>();
      for (const at of timestamps) {
        playerA.seek(at);
        forwardSnapshots.set(at, readPowerStageState(stageA.handle));
      }

      expect(forwardSnapshots.get(0)?.cabinetState).toBe("● 通电 / On");
      expect(forwardSnapshots.get(0)?.meterNeedleAngle).toBeCloseTo(351);
      expect(forwardSnapshots.get(0)?.busState).toBe("正向 · 60");
      expect(forwardSnapshots.get(1000)?.meterNeedleAngle).toBeCloseTo(351);
      expect(forwardSnapshots.get(1100)?.meterNeedleAngle).toBeCloseTo(280.125);
      expect(forwardSnapshots.get(1100)?.meterReading).toBe("模拟 · 功率 / Power: -45.0 kW");
      expect(forwardSnapshots.get(1200)?.meterNeedleAngle).toBeCloseTo(209.25);
      expect(forwardSnapshots.get(3000)?.meterNeedleAngle).toBeCloseTo(209.25);
      expect(forwardSnapshots.get(3200)?.meterNeedleAngle).toBeCloseTo(270);
      expect(forwardSnapshots.get(4000)?.cabinetState).toBe("○ 断电 / Off");
      expect(forwardSnapshots.get(5000)?.cabinetState).toBe("信号未知 · power");
      expect(forwardSnapshots.get(5000)?.meterNeedleAngle).toBeUndefined();
      expect(forwardSnapshots.get(5000)?.busState).toBe("等待首包");

      // Diagnostics reflect simulation source and active rangeFill at 0 ms vs empty at 5000 ms.
      playerA.seek(0);
      const diag0 = stageA.handle.inspectMotion?.("meter");
      expect(diag0?.source).toBe("simulation");
      expect(diag0?.activeEffects).toContain("rangeFill");

      // Seeking stage B to 5000 ms must not affect stage A at 0 ms.
      playerB.seek(5000);
      expect(readPowerStageState(stageA.handle).meterNeedleAngle).toBeCloseTo(351);
      expect(readPowerStageState(stageA.handle).cabinetState).toBe("● 通电 / On");
      const diag5000 = stageB.handle.inspectMotion?.("meter");
      expect(diag5000?.source).toBe("simulation");
      expect(diag5000?.activeEffects ?? []).toEqual([]);

      // Out-of-order seeks reproduce identical snapshots at every timestamp.
      for (const at of scrambled) {
        playerB.seek(at);
        expect(readPowerStageState(stageB.handle)).toEqual(forwardSnapshots.get(at));
      }

      playerA.close();
      expect(stageA.handle.stage.find(".meter-needle")).toEqual([]);
      expect(stageA.handle.inspectMotion?.("meter")?.source).toBe("illustration");
      expect(readPowerStageState(stageA.handle).meterReading).not.toContain("模拟 · ");
    } finally {
      playerA.close();
      playerB.close();
      stageA.handle.destroy();
      stageB.handle.destroy();
      stageA.container.remove();
      stageB.container.remove();
    }
  });

  it("edits meter range and cabinet style rule via Vue store, matches canonical JSON, reopens and replays", () => {
    setActivePinia(createPinia());
    const initialDocument = createPowerMonitorDocument();
    const store = createEditorStore("power-monitor-test")();
    store.resetDocument(initialDocument, "power", "replace");

    const meterRule = initialDocument.nodes.find((n) => n.id === "meter")!.motion!.rangeFill!;
    if (meterRule.kind !== "meter") throw new Error("Expected meter rule");
    expect(store.setRangeFill("meter", { ...meterRule, min: -200, max: 200 }).status).toBe(
      "changed",
    );
    const editedJson = JSON.stringify(store.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedPowerMonitorJson());

    store.undo();
    expect(store.exportDocument()).toEqual(initialDocument);
    store.redo();
    expect(JSON.stringify(store.exportDocument())).toBe(editedJson);

    // Also verify editing a cabinet state rule with undo/redo.
    const cabinetStyles = initialDocument.nodes.find((n) => n.id === "cabinet")!.motion!.styles!;
    const updatedStyles = cabinetStyles.map((rule) =>
      rule.id === "on" ? { ...rule, signalText: "合闸供电 / Closed" } : rule,
    );
    expect(store.setStyleRules("cabinet", updatedStyles).status).toBe("changed");
    const customLabelJson = JSON.stringify(store.exportDocument());
    store.undo();
    expect(JSON.stringify(store.exportDocument())).toBe(editedJson);
    store.redo();
    expect(JSON.stringify(store.exportDocument())).toBe(customLabelJson);

    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const { handle, container } = createPowerStage(createBuiltinMaterials(), parsed.value, "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      player.load(parsed.value, parsed.value.canvas.motion!.scenarios![0]!);
      player.seek(0);
      expect(readPowerStageState(handle).meterNeedleAngle).toBeCloseTo(310.5);
      expect(readPowerStageState(handle).meterFeedback).toBe("60.0 kW · 负载 65%");
      player.seek(1000);
      expect(readPowerStageState(handle).meterNeedleAngle).toBeCloseTo(310.5);
      player.seek(1100);
      expect(readPowerStageState(handle).meterNeedleAngle).toBeCloseTo(275.0625);
      player.seek(1200);
      expect(readPowerStageState(handle).meterNeedleAngle).toBeCloseTo(239.625);
      expect(readPowerStageState(handle).meterFeedback).toBe("-45.0 kW · 负载 39%");
      player.seek(3000);
      expect(readPowerStageState(handle).meterNeedleAngle).toBeCloseTo(239.625);
      player.seek(3200);
      expect(readPowerStageState(handle).meterNeedleAngle).toBeCloseTo(270);
      expect(readPowerStageState(handle).meterFeedback).toBe("0.0 kW · 负载 50%");
      player.seek(4000);
      expect(readPowerStageState(handle).cabinetState).toBe("○ 断电 / Off");
      player.seek(5000);
      expect(readPowerStageState(handle).meterNeedleAngle).toBeUndefined();
      expect(readPowerStageState(handle).cabinetState).toBe("信号未知 · power");
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }

    const parsedCustom = parseEditorDocumentJson(customLabelJson);
    if (!parsedCustom.ok) throw new Error(parsedCustom.error);
    const customStage = createPowerStage(createBuiltinMaterials(), parsedCustom.value, "zh-CN");
    try {
      customStage.handle.setMode(EditorMode.DISPLAY);
      const forward = powerMonitorFrames.forward.values;
      customStage.handle.setBindingValues(forward, toNodeBindingValues(forward));
      expect(readPowerStageState(customStage.handle).cabinetState).toBe("● 合闸供电 / Closed");
    } finally {
      customStage.handle.destroy();
      customStage.container.remove();
    }
  });

  it("mounts shared demo controls for power monitor in zh and en with hostAlarms propagation and restores DOM on teardown", async () => {
    const powerCase = getDemoCase("power");
    expect(powerCase).toBeDefined();
    expect(powerCase!.defaultFrame).toBe("forward");

    for (const [query, expectedLocale, expectedForwardText] of [
      ["?demo=power", "zh-CN", "通电 · 正向 60 kW"],
      ["?demo=power&lang=en", "en-US", "Energized · Forward 60 kW"],
    ] as const) {
      history.replaceState(null, "", "/" + query);
      const root = document.createElement("div");
      document.body.append(root);
      const updates: DemoShellProps[] = [];
      const doc = powerCase!.createDocument();
      const dispose = mountDemoControls(root, powerCase!, doc, (props) => updates.push(props));

      const last = () => updates[updates.length - 1]!;
      expect(last().locale).toBe(expectedLocale);
      expect(last().mode).toBe("display");
      expect(last().motionViewer.mode).toBe("full");
      expect(last().hostAlarms).toEqual({});
      expect(document.querySelector("output")?.textContent).toBe(expectedForwardText);

      const deviceList = await last().dataRequestExecutor(
        createGetRequestDescriptor("http://127.0.0.1:4310/api/devices"),
      );
      expect(JSON.parse(deviceList.body)).toEqual([
        { deviceId: "cabinet", deviceName: "主动力柜" },
        { deviceId: "meter", deviceName: "双向电表" },
      ]);
      const realtime = await last().dataRequestExecutor(
        createGetRequestDescriptor("http://127.0.0.1:4310/api/devices/realtime"),
      );
      expect(realtime.body).toBe("[]");

      const [scenarioSelect, modeSelect] = document.querySelectorAll("select");
      const staticToggle = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

      for (const frameKey of ["alarmAckActive", "breakerOff", "disconnected"] as const) {
        scenarioSelect!.value = frameKey;
        scenarioSelect!.dispatchEvent(new Event("change", { bubbles: true }));
        expect(last().bindingValues).toEqual(powerMonitorFrames[frameKey].values);
        expect(last().hostAlarms).toEqual(powerMonitorFrames[frameKey].hostAlarms);
        expect(document.querySelector("output")?.textContent).toBe(
          formatPowerMonitorSummary(
            powerMonitorFrames[frameKey].values,
            expectedLocale,
            powerMonitorFrames[frameKey].hostAlarms,
          ),
        );
      }

      modeSelect!.value = "preview";
      modeSelect!.dispatchEvent(new Event("change", { bubbles: true }));
      staticToggle.checked = true;
      staticToggle.dispatchEvent(new Event("change", { bubbles: true }));

      expect(last().mode).toBe("preview");
      expect(last().motionViewer.mode).toBe("static");

      dispose();
      expect(document.body.firstElementChild).toBe(root);
      expect(document.querySelector(".station-page")).toBeNull();
      root.remove();
    }
  });
});
