import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import {
  checkMotionPublish,
  collectRequiredBindingSources,
  createHeadlessEditor,
  createScenarioPlayer,
  createSetRangeFillCommand,
  EditorMode,
  parseEditorDocumentJson,
  resolvePipeFlowState,
  validateEditorDocument,
  type DataRequestDescriptor,
} from "@ek-aiot/2d-editor-core";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDemoCase } from "../../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../../shared/demoControls";
import {
  WATER_SYSTEM_SCENARIO_NAME,
  createWaterSystemDocument,
  createWaterSystemScenario,
  formatWaterSystemSummary,
  waterSystemFrames,
} from "../../../shared/waterSystem";
import {
  createCanonicalEditedWaterSystemJson,
  createCanvasContextStub,
  createWaterStage,
  readWaterStageState,
  toNodeBindingValues,
} from "../../../shared/waterSystemTestUtils";

function requestFor(url: string): DataRequestDescriptor {
  return {
    method: "GET",
    readOnly: true,
    url,
    headers: {},
    body: null,
    auth: { kind: "none" },
    credentialRef: null,
    timeoutMs: 10_000,
    maxResponseBytes: 1_000_000,
    signal: new AbortController().signal,
  };
}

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

describe("water treatment system demo (#75)", () => {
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
    const waterCase = getDemoCase("water");
    expect(waterCase?.id).toBe("water");
    expect(waterCase?.defaultFrame).toBe("normal");

    const doc = createWaterSystemDocument();
    expect(validateEditorDocument(doc).ok).toBe(true);
    expect(doc.schemaVersion).toBe(6);
    expect(doc.canvas.motion?.purpose).toBe("monitoring");
    expect(doc.canvas.motion?.scenarios).toEqual([createWaterSystemScenario()]);
    expect(doc.canvas.motion?.scenarios?.[0]?.name).toBe(WATER_SYSTEM_SCENARIO_NAME);

    const sources = collectRequiredBindingSources(doc);
    expect(sources.map((s) => `${s.deviceId}:${s.propertyId}`).sort()).toEqual([
      "meter:flow",
      "tank:level",
      "valve:opening",
    ]);

    const materials = createBuiltinMaterials();
    const report = checkMotionPublish(doc, { materials });
    expect(report.canPublish).toBe(true);
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);

    const parsed = parseEditorDocumentJson(JSON.stringify(doc));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(doc);

    const scenario = doc.canvas.motion!.scenarios![0]!;
    expect(scenario.frames.map((f) => f.at)).toEqual([0, 1000, 1100, 2000, 3000]);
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

  it("clamps overrange liquid levels while preserving raw readings and distinguishing missing from zero", () => {
    const doc = createWaterSystemDocument();
    const materials = createBuiltinMaterials();

    for (const locale of ["zh-CN", "en-US"] as const) {
      const en = locale === "en-US";
      for (const viewerMode of ["full", "static"] as const) {
        const { handle, container } = createWaterStage(materials, doc, locale);
        try {
          handle.setMode(EditorMode.DISPLAY);
          handle.setMotionViewer({ mode: viewerMode });

          const sendLevel = (level: number | null) => {
            const values = { "tank:level": level, "valve:opening": 20, "meter:flow": 50 };
            handle.setBindingValues(values, toNodeBindingValues(values));
          };

          sendLevel(50);
          let state = readWaterStageState(handle);
          expect(state.tankWaveY).toBe(100);
          expect(state.tankFeedback).toBe(en ? "Level · 50 %" : "液位 · 50 %");
          expect(state.tankReading).toBe("液位 / Level: 50 %");

          sendLevel(0);
          state = readWaterStageState(handle);
          expect(state.tankWaveY).toBe(200);
          expect(state.tankReading).toBe("液位 / Level: 0 %");

          sendLevel(120);
          state = readWaterStageState(handle);
          expect(state.tankWaveY).toBe(0);
          expect(state.tankFeedback).toBe(
            en ? "Level · 120 % · Out of range · Clamped" : "液位 · 120 % · 越界已限位",
          );
          expect(state.tankReading).toBe("液位 / Level: 120 %");

          sendLevel(-10);
          state = readWaterStageState(handle);
          expect(state.tankWaveY).toBe(200);
          expect(state.tankFeedback).toBe(
            en ? "Level · -10 % · Out of range · Clamped" : "液位 · -10 % · 越界已限位",
          );
          expect(state.tankReading).toBe("液位 / Level: -10 %");

          sendLevel(null);
          state = readWaterStageState(handle);
          expect(state.tankWaveY).toBeUndefined();
          expect(state.tankFeedback).toBe(en ? "Level · Unknown signal" : "液位 · 信号未知");
          expect(state.tankReading).toBe("液位 / Level: -- %");
          expect(handle.inspectMotion?.("tank")?.activeEffects).toEqual([]);
        } finally {
          handle.destroy();
          container.remove();
        }
      }
    }
  });

  it("retargets the continuous valve mid-flight from 45° toward 36° without hitting 72° (Scenario E)", () => {
    const { frame, pending } = manualFrames();
    const doc = createWaterSystemDocument();
    const { handle, container } = createWaterStage(createBuiltinMaterials(), doc, "zh-CN");
    try {
      handle.setMode(EditorMode.DISPLAY);
      const sendOpening = (opening: number) => {
        const values = { "tank:level": 80, "valve:opening": opening, "meter:flow": opening };
        handle.setBindingValues(values, toNodeBindingValues(values));
      };

      sendOpening(20);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(18);
      expect(readWaterStageState(handle).valveReading).toBe("开度 / Opening: 20 %");

      sendOpening(80);
      frame(0);
      frame(100);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(45);

      sendOpening(40);
      let state = readWaterStageState(handle);
      expect(state.valveReading).toBe("开度 / Opening: 40 %");
      expect(state.valveFeedback).toContain("40%");

      frame(200);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(40.5);

      frame(300);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(36);

      handle.setMotionViewer({ mode: "static" });
      sendOpening(63);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(56.7);
      expect(readWaterStageState(handle).valveFeedback).toContain("63%");

      sendOpening(120);
      state = readWaterStageState(handle);
      expect(state.valveAngle).toBeCloseTo(90);
      expect(state.valveFeedback).toMatch(/120%.*越界/);
      expect(pending.size).toBe(0);
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("maps bidirectional signed flow, preserves phase on reversal, and retains direction and reading in static mode", () => {
    const { frame } = manualFrames();
    const doc = createWaterSystemDocument();
    const pipeGeometry = doc.nodes.find((n) => n.id === "pipe")!.geometryData!;

    expect(resolvePipeFlowState(pipeGeometry, { speed: 50 }).velocity).toBe(60);
    expect(resolvePipeFlowState(pipeGeometry, { speed: -25 }).velocity).toBe(-30);
    expect(resolvePipeFlowState(pipeGeometry, { speed: 1.5 }, 1).direction).toBe(1);
    expect(resolvePipeFlowState(pipeGeometry, { speed: 0.8 }, 1).direction).toBe(0);
    expect(resolvePipeFlowState(pipeGeometry, { speed: -1.5 }, 0).direction).toBe(0);
    expect(resolvePipeFlowState(pipeGeometry, { speed: 0 }).velocity).toBe(0);
    expect(resolvePipeFlowState(pipeGeometry, { speed: null }).velocity).toBe(0);

    for (const locale of ["zh-CN", "en-US"] as const) {
      const en = locale === "en-US";
      const { handle, container } = createWaterStage(createBuiltinMaterials(), doc, locale);
      try {
        handle.setMode(EditorMode.DISPLAY);
        const sendFlow = (flow: number | null) => {
          const values = { "tank:level": 80, "valve:opening": 40, "meter:flow": flow };
          handle.setBindingValues(values, toNodeBindingValues(values));
        };

        sendFlow(25);
        frame(0);
        frame(100);
        const offsetBeforeReversal = readWaterStageState(handle).pipeDashOffset;
        expect(offsetBeforeReversal).toBeDefined();

        sendFlow(-25);
        expect(readWaterStageState(handle).pipeDashOffset).toBeCloseTo(offsetBeforeReversal!);
        frame(150);
        expect(readWaterStageState(handle).pipeDashOffset!).toBeCloseTo(
          offsetBeforeReversal! + 1.5,
        );

        handle.setMotionViewer({ mode: "static" });
        let state = readWaterStageState(handle);
        expect(state.pipeArrowVisible).toBe(true);
        expect(state.pipeArrowDirection).toBe("reverse");
        expect(state.pipeState).toBe(en ? "Reverse · -25" : "反向 · -25");
        expect(state.meterReading).toBe("流量 / Flow: -25 m³/h");

        sendFlow(0);
        state = readWaterStageState(handle);
        expect(state.pipeArrowVisible).toBe(false);
        expect(state.pipeArrowDirection).toBe("none");
        expect(state.pipeState).toBe(en ? "Stopped · 0" : "停止 · 0");
        expect(state.meterReading).toBe("流量 / Flow: 0 m³/h");

        sendFlow(null);
        state = readWaterStageState(handle);
        expect(state.pipeArrowVisible).toBe(false);
        expect(state.pipeArrowDirection).toBe("none");
        expect(state.pipeState).toBe(en ? "Waiting for data" : "等待首包");
        expect(state.meterReading).toBe("流量 / Flow: -- m³/h");
      } finally {
        handle.destroy();
        container.remove();
      }
    }
  });

  it("replays the embedded simulation scenario deterministically and isolates concurrent instances", () => {
    const doc = createWaterSystemDocument();
    const materials = createBuiltinMaterials();
    const scenario = doc.canvas.motion!.scenarios![0]!;
    const a = createWaterStage(materials, doc, "zh-CN");
    const b = createWaterStage(materials, doc, "zh-CN");
    a.handle.setMode(EditorMode.PREVIEW);
    b.handle.setMode(EditorMode.PREVIEW);
    const playerA = createScenarioPlayer(
      () => a.handle,
      () => {},
    );
    const playerB = createScenarioPlayer(
      () => b.handle,
      () => {},
    );
    try {
      playerA.load(doc, scenario);
      playerB.load(doc, scenario);

      const timestamps = [0, 1000, 1050, 1100, 1200, 1300, 2000, 3000, 3200];
      const forward = new Map<number, ReturnType<typeof readWaterStageState>>();
      for (const at of timestamps) {
        playerA.seek(at);
        forward.set(at, readWaterStageState(a.handle));
      }

      expect(forward.get(0)?.valveAngle).toBeCloseTo(18);
      expect(forward.get(0)?.tankWaveY).toBe(100);
      expect(forward.get(0)?.tankReading).toBe("模拟 · 液位 / Level: 50 %");

      expect(forward.get(1000)?.valveAngle).toBeCloseTo(18);
      expect(forward.get(1050)?.valveAngle).toBeCloseTo(31.5);

      expect(forward.get(1100)?.valveAngle).toBeCloseTo(45);
      expect(forward.get(1100)?.valveReading).toBe("模拟 · 开度 / Opening: 40 %");

      expect(forward.get(1200)?.valveAngle).toBeCloseTo(40.5);
      expect(forward.get(1300)?.valveAngle).toBeCloseTo(36);

      const overrange = forward.get(2000)!;
      expect(overrange.valveAngle).toBeCloseTo(36);
      expect(overrange.tankWaveY).toBe(0);
      expect(overrange.tankFeedback).toContain("越界已限位");
      expect(overrange.tankReading).toBe("模拟 · 液位 / Level: 120 %");
      expect(overrange.pipeState).toContain("反向");
      expect(overrange.meterReading).toBe("模拟 · 流量 / Flow: -25 m³/h");

      const missing = forward.get(3000)!;
      expect(missing.valveAngle).toBeCloseTo(36);
      expect(missing.valveReading).toBe("模拟 · 开度 / Opening: 0 %");
      expect(missing.tankWaveY).toBeUndefined();
      expect(missing.tankFeedback).toContain("信号未知");
      expect(missing.tankReading).toBe("模拟 · 液位 / Level: -- %");
      expect(missing.pipeState).toContain("停止");

      expect(forward.get(3200)?.valveAngle).toBeCloseTo(0);

      // Seeking instance B to 1200 ms must not affect instance A parked at 3200 ms.
      playerB.seek(1200);
      expect(readWaterStageState(a.handle)).toEqual(forward.get(3200));
      expect(readWaterStageState(b.handle)).toEqual(forward.get(1200));
      expect(b.handle.inspectMotion?.("tank")?.source).toBe("simulation");

      for (const at of [3200, 1200, 3000, 1100, 2000, 0, 1300, 1000]) {
        playerA.seek(at);
        expect(readWaterStageState(a.handle)).toEqual(forward.get(at));
      }

      playerA.close();
      expect(a.handle.stage.findOne(".liquid-wave")).toBeUndefined();
      expect(readWaterStageState(b.handle)).toEqual(forward.get(1200));
    } finally {
      playerA.close();
      playerB.close();
      a.handle.destroy();
      b.handle.destroy();
      a.container.remove();
      b.container.remove();
    }
  });

  it("edits tank range via HeadlessEditor and Vue store, matches canonical JSON, and replays identically after reopen", () => {
    const initialDocument = createWaterSystemDocument();
    const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;

    const headless = createHeadlessEditor({ initialDocument });
    expect(
      headless.execute(createSetRangeFillCommand("tank", { ...tankRule, max: 200 })).status,
    ).toBe("changed");
    const canonicalJson = createCanonicalEditedWaterSystemJson();
    expect(JSON.stringify(headless.exportDocument())).toBe(canonicalJson);
    headless.undo();
    expect(headless.exportDocument()).toEqual(initialDocument);
    headless.redo();
    expect(JSON.stringify(headless.exportDocument())).toBe(canonicalJson);

    setActivePinia(createPinia());
    const store = createEditorStore("water-system-test")();
    store.resetDocument(initialDocument, "water", "replace");
    expect(store.setRangeFill("tank", { ...tankRule, max: 200 }).status).toBe("changed");
    const editedJson = JSON.stringify(store.exportDocument());
    expect(editedJson).toBe(canonicalJson);
    store.undo();
    expect(store.exportDocument()).toEqual(initialDocument);
    store.redo();
    expect(JSON.stringify(store.exportDocument())).toBe(editedJson);

    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopenedStore = createEditorStore("water-system-reopen")();
    reopenedStore.resetDocument(parsed.value, "water-reopen", "replace");
    expect(JSON.stringify(reopenedStore.exportDocument())).toBe(editedJson);

    const { handle, container } = createWaterStage(createBuiltinMaterials(), parsed.value, "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      player.load(parsed.value, parsed.value.canvas.motion!.scenarios![0]!);
      player.seek(0);
      expect(readWaterStageState(handle).tankWaveY).toBe(150);

      player.seek(1100);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(45);
      expect(readWaterStageState(handle).valveReading).toBe("模拟 · 开度 / Opening: 40 %");

      player.seek(1200);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(40.5);

      player.seek(1300);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(36);

      player.seek(2000);
      const at2000 = readWaterStageState(handle);
      expect(at2000.tankWaveY).toBe(80);
      expect(at2000.tankFeedback).toBe("液位 · 120 %");
      expect(at2000.pipeState).toContain("反向");

      handle.setMotionViewer({ mode: "static" });
      const staticAt2000 = readWaterStageState(handle);
      expect(staticAt2000.pipeArrowVisible).toBe(true);
      expect(staticAt2000.pipeArrowDirection).toBe("reverse");
      expect(staticAt2000.pipeState).toBe("反向 · -25");

      player.seek(3000);
      expect(readWaterStageState(handle).tankWaveY).toBeUndefined();
      expect(readWaterStageState(handle).tankReading).toBe("模拟 · 液位 / Level: -- %");
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }
  });

  it("mounts shared demo controls for water system in zh and en and restores DOM on teardown", async () => {
    const waterCase = getDemoCase("water");
    expect(waterCase).toBeDefined();
    expect(waterCase!.defaultFrame).toBe("normal");

    for (const [query, expectedLocale, expectedNormalText] of [
      ["?demo=water", "zh-CN", "液位 50% · 阀位 20% · 正向 50 m³/h"],
      ["?demo=water&lang=en", "en-US", "Level 50% · Valve 20% · Forward 50 m³/h"],
    ] as const) {
      history.replaceState(null, "", "/" + query);
      const root = document.createElement("div");
      document.body.append(root);
      const updates: DemoShellProps[] = [];
      const doc = waterCase!.createDocument();
      const dispose = mountDemoControls(root, waterCase!, doc, (props) => updates.push(props));

      const last = () => updates[updates.length - 1]!;
      expect(last().locale).toBe(expectedLocale);
      expect(last().mode).toBe("display");
      expect(last().motionViewer.mode).toBe("full");
      expect(document.querySelector("output")?.textContent).toBe(expectedNormalText);

      const deviceList = await last().dataRequestExecutor(
        requestFor("http://127.0.0.1:4310/api/devices"),
      );
      expect(JSON.parse(deviceList.body)).toEqual([
        { deviceId: "tank", deviceName: "清水池" },
        { deviceId: "valve", deviceName: "调节阀" },
        { deviceId: "meter", deviceName: "双向流量计" },
      ]);
      const realtime = await last().dataRequestExecutor(
        requestFor("http://127.0.0.1:4310/api/devices/realtime"),
      );
      expect(realtime.body).toBe("[]");

      const [scenarioSelect, modeSelect] = document.querySelectorAll("select");
      const staticToggle = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      scenarioSelect!.value = "overrangeReverse";
      scenarioSelect!.dispatchEvent(new Event("change", { bubbles: true }));
      modeSelect!.value = "preview";
      modeSelect!.dispatchEvent(new Event("change", { bubbles: true }));
      staticToggle.checked = true;
      staticToggle.dispatchEvent(new Event("change", { bubbles: true }));

      expect(last().mode).toBe("preview");
      expect(last().motionViewer.mode).toBe("static");
      expect(last().bindingValues).toEqual(waterSystemFrames.overrangeReverse.values);
      expect(document.querySelector("output")?.textContent).toBe(
        formatWaterSystemSummary(waterSystemFrames.overrangeReverse.values, expectedLocale),
      );

      dispose();
      expect(document.body.firstElementChild).toBe(root);
      expect(document.querySelector(".station-page")).toBeNull();
      root.remove();
    }
  });
});
