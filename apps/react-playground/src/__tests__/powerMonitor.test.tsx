import { checkMotionPublish, EditorMode, parseEditorDocumentJson } from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDemoCase } from "../../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../../shared/demoControls";
import {
  createCanvasContextStub,
  findKonvaChildren,
  toNodeBindingValues,
} from "../../../shared/demoStageTestUtils";
import {
  createPowerMonitorDocument,
  formatPowerMonitorSummary,
  powerMonitorFrames,
} from "../../../shared/powerMonitor";
import {
  collectEditedPowerReplaySamples,
  createCanonicalEditedPowerMonitorJson,
  createPowerStage,
  getMeterRangeRule,
  readPowerStageState,
} from "../../../shared/powerMonitorTestUtils";

describe("react playground power distribution monitoring parity (#76)", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    history.replaceState(null, "", "/");
  });

  it("replays the shared scenario identically, edits via controller, and matches canonical cross-shell JSON", () => {
    const initialDocument = createPowerMonitorDocument();
    const materials = createBuiltinMaterials();
    expect(checkMotionPublish(initialDocument, { materials }).canPublish).toBe(true);

    const controller = createEditorController({ initialDocument });
    const meterRule = getMeterRangeRule(initialDocument);
    expect(
      controller.actions.setRangeFill("meter", { ...meterRule, min: -200, max: 200 }).status,
    ).toBe("changed");
    const editedJson = JSON.stringify(controller.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedPowerMonitorJson());

    controller.actions.undo();
    expect(controller.exportDocument()).toEqual(initialDocument);
    controller.actions.redo();
    expect(JSON.stringify(controller.exportDocument())).toBe(editedJson);

    // Verify cabinet style rule edit parity (undo/redo/reopen) in React controller too.
    const cabinetStyles = initialDocument.nodes.find((n) => n.id === "cabinet")!.motion!.styles!;
    const updatedStyles = cabinetStyles.map((rule) =>
      rule.id === "on" ? { ...rule, signalText: "合闸供电 / Closed" } : rule,
    );
    expect(controller.actions.setStyleRules("cabinet", updatedStyles).status).toBe("changed");
    const customLabelJson = JSON.stringify(controller.exportDocument());
    controller.actions.undo();
    expect(JSON.stringify(controller.exportDocument())).toBe(editedJson);
    controller.actions.redo();
    expect(JSON.stringify(controller.exportDocument())).toBe(customLabelJson);

    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopened = createEditorController({ initialDocument: parsed.value });
    expect(JSON.stringify(reopened.exportDocument())).toBe(editedJson);

    const samples = collectEditedPowerReplaySamples(materials, reopened.exportDocument());
    expect(samples.at0.cabinetState).toBe("● 通电 / On");
    expect(samples.at0.meterNeedleAngle).toBeCloseTo(310.5);
    expect(samples.at0.meterReading).toBe("模拟 · 功率 / Power: 60.0 kW");
    expect(samples.at1000.meterNeedleAngle).toBeCloseTo(310.5);
    expect(samples.at1100.meterNeedleAngle).toBeCloseTo(275.0625);
    expect(samples.at1100.meterReading).toBe("模拟 · 功率 / Power: -45.0 kW");
    expect(samples.at1200.meterNeedleAngle).toBeCloseTo(239.625);
    expect(samples.at1200.meterFeedback).toBe("-45.0 kW · 负载 39%");
    expect(samples.at1200.busState).toContain("反向");
    expect(samples.staticAt1200.busArrowVisible).toBe(true);
    expect(samples.staticAt1200.busArrowDirection).toBe("reverse");
    expect(samples.staticAt1200.busState).toBe("反向 · -45");
    expect(samples.at3000.meterNeedleAngle).toBeCloseTo(239.625);
    expect(samples.at3200.meterNeedleAngle).toBeCloseTo(270);
    expect(samples.at3200.meterFeedback).toBe("0.0 kW · 负载 50%");
    expect(samples.at4000.cabinetState).toBe("○ 断电 / Off");
    expect(samples.at5000.cabinetState).toBe("信号未知 · power");
    expect(samples.at5000.meterNeedleAngle).toBeUndefined();
    expect(samples.at5000.meterReading).toBe("模拟 · 功率 / Power: -- kW");
    expect(samples.at5000.busArrowVisible).toBe(false);

    const parsedCustom = parseEditorDocumentJson(customLabelJson);
    if (!parsedCustom.ok) throw new Error(parsedCustom.error);
    const customStage = createPowerStage(materials, parsedCustom.value, "zh-CN");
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

  it("renders en-US static mode with click-safe host alarms and mounts shared power demo controls", () => {
    const powerCase = getDemoCase("power");
    expect(powerCase?.id).toBe("power");

    const doc = powerCase!.createDocument();
    const { handle, container } = createPowerStage(createBuiltinMaterials(), doc, "en-US");
    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "static" }, powerMonitorFrames.alarmAckActive.hostAlarms);

      const reverse = powerMonitorFrames.reverse.values;
      handle.setBindingValues(reverse, toNodeBindingValues(reverse));
      let state = readPowerStageState(handle);
      expect(state.cabinetState).toBe("● 通电 / On");
      expect(state.cabinetAlarm).toBe("Alarm · acknowledged, active");
      expect(state.meterNeedleAngle).toBeCloseTo(209.25);
      expect(state.meterFeedback).toBe("-45.0 kW · Load 28%");
      expect(state.meterReading).toBe("功率 / Power: -45.0 kW");
      expect(state.busArrowVisible).toBe(true);
      expect(state.busArrowDirection).toBe("reverse");
      expect(state.busState).toBe("Reverse · -45");

      // Local clicks cannot acknowledge alarm or switch breaker.
      findKonvaChildren(handle.stage, "#cabinet")[0]?.fire("click");
      findKonvaChildren(handle.stage, ".host-alarm")[0]?.fire("click");
      state = readPowerStageState(handle);
      expect(state.cabinetAlarm).toBe("Alarm · acknowledged, active");
      expect(state.cabinetState).toBe("● 通电 / On");

      // Disconnected values preserve active acknowledged alarm without showing breaker off.
      const disconnected = powerMonitorFrames.disconnected.values;
      handle.setBindingValues(disconnected, toNodeBindingValues(disconnected));
      state = readPowerStageState(handle);
      expect(state.cabinetState).toBe("Unknown signal · power");
      expect(state.cabinetLampFills).toEqual([]);
      expect(state.cabinetAlarm).toBe("Alarm · acknowledged, active");
      expect(state.meterNeedleAngle).toBeUndefined();
      expect(state.meterFeedback).toBe("Unknown signal");
      expect(state.meterReading).toBe("功率 / Power: -- kW");
      expect(state.busArrowVisible).toBe(false);
      expect(state.busState).toBe("Waiting for data");

      // Host clears alarm explicitly.
      handle.setMotionViewer({ mode: "static" }, {});
      expect(readPowerStageState(handle).cabinetAlarm).toBeUndefined();
    } finally {
      handle.destroy();
      container.remove();
    }

    history.replaceState(null, "", "/?demo=power&lang=en");
    const root = document.createElement("div");
    document.body.append(root);
    const updates: DemoShellProps[] = [];
    const dispose = mountDemoControls(root, powerCase!, doc, (props) => updates.push(props));

    expect(updates.at(-1)?.locale).toBe("en-US");
    expect(updates.at(-1)?.hostAlarms).toEqual({});
    expect(document.querySelector("output")?.textContent).toBe(
      formatPowerMonitorSummary(powerMonitorFrames.forward.values, "en-US", {}),
    );

    const [scenarioSelect] = document.querySelectorAll("select");
    scenarioSelect!.value = "alarmAckActive";
    scenarioSelect!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(updates.at(-1)?.hostAlarms).toEqual(powerMonitorFrames.alarmAckActive.hostAlarms);
    expect(document.querySelector("output")?.textContent).toBe(
      formatPowerMonitorSummary(
        powerMonitorFrames.alarmAckActive.values,
        "en-US",
        powerMonitorFrames.alarmAckActive.hostAlarms,
      ),
    );

    dispose();
    expect(document.body.firstElementChild).toBe(root);
    root.remove();
  });
});
