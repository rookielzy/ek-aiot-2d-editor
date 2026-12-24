import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import {
  checkMotionPublish,
  collectRequiredBindingSources,
  createHeadlessEditor,
  createScenarioPlayer,
  createSetMechanicalCommand,
  createSetRangeFillCommand,
  EditorMode,
  parseEditorDocumentJson,
  validateEditorDocument,
  type DataRequestDescriptor,
} from "@ek-aiot/2d-editor-core";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AIR_STATION_SCENARIO_NAME,
  airStationFrames,
  createAirStationDocument,
  createAirStationScenario,
  formatAirStationSummary,
  type AirStationFrameKey,
} from "../../../shared/airStation";
import {
  createAirStage,
  createCanonicalEditedAirStationJson,
  createCanvasContextStub,
  readAirStageState,
  toNodeBindingValues,
  type AirStageSnapshot,
} from "../../../shared/airStationTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../../shared/demoControls";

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

describe("air compressor station demo (#74)", () => {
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

  it("produces a valid v6 document with clean publish checks and deterministic scenario inputs", () => {
    const doc = createAirStationDocument();
    expect(validateEditorDocument(doc).ok).toBe(true);
    expect(doc.schemaVersion).toBe(6);
    expect(doc.canvas.motion?.purpose).toBe("monitoring");
    expect(doc.canvas.motion?.scenarios).toEqual([createAirStationScenario()]);
    expect(doc.canvas.motion?.scenarios?.[0]?.name).toBe(AIR_STATION_SCENARIO_NAME);

    const sources = collectRequiredBindingSources(doc);
    expect(sources.map((s) => `${s.deviceId}:${s.propertyId}`).sort()).toEqual([
      "compressor:load",
      "compressor:run",
      "dryer:fault",
      "dryer:run",
      "tank:pressure",
    ]);

    const materials = createBuiltinMaterials();
    const report = checkMotionPublish(doc, { materials });
    expect(report.canPublish).toBe(true);
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);

    const parsed = parseEditorDocumentJson(JSON.stringify(doc));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(doc);

    const scenario = doc.canvas.motion!.scenarios![0]!;
    expect(scenario.frames.map((f) => f.at)).toEqual([0, 1000, 2000, 3000, 4000]);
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

  it("distinguishes running unloaded, loaded, unloaded, stopped, dryer fault, and missing pressure in zh-CN and en-US", () => {
    const doc = createAirStationDocument();
    const materials = createBuiltinMaterials();
    const expectedZh: Record<AirStationFrameKey, AirStageSnapshot> = {
      runningUnloaded: {
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.35 MPa",
        tankBarWidth: 56,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.35 MPa",
      },
      loaded: {
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 128,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.80 MPa",
      },
      unloaded: {
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.6 MPa",
        tankBarWidth: 96,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.60 MPa",
      },
      stopped: {
        compressor: "停机 · 卸载",
        dryer: "停机 · 无故障",
        tankFeedback: "压力 · 0.2 MPa",
        tankBarWidth: 32,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.20 MPa",
      },
      dryerFault: {
        compressor: "停机 · 卸载",
        dryer: "停机 · ⚠ 故障",
        tankFeedback: "压力 · 信号未知",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: -- MPa",
      },
    };

    const expectedEn: Record<AirStationFrameKey, AirStageSnapshot> = {
      runningUnloaded: {
        compressor: "Running · Unloaded",
        dryer: "Running · No fault",
        tankFeedback: "Pressure · 0.35 MPa",
        tankBarWidth: 56,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.35 MPa",
      },
      loaded: {
        compressor: "Running · Loaded",
        dryer: "Running · No fault",
        tankFeedback: "Pressure · 0.8 MPa",
        tankBarWidth: 128,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.80 MPa",
      },
      unloaded: {
        compressor: "Running · Unloaded",
        dryer: "Running · No fault",
        tankFeedback: "Pressure · 0.6 MPa",
        tankBarWidth: 96,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.60 MPa",
      },
      stopped: {
        compressor: "Stopped · Unloaded",
        dryer: "Stopped · No fault",
        tankFeedback: "Pressure · 0.2 MPa",
        tankBarWidth: 32,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 0.20 MPa",
      },
      dryerFault: {
        compressor: "Stopped · Unloaded",
        dryer: "Stopped · ⚠ Fault",
        tankFeedback: "Pressure · Unknown signal",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: -- MPa",
      },
    };

    for (const [locale, expected] of [
      ["zh-CN", expectedZh],
      ["en-US", expectedEn],
    ] as const) {
      for (const viewerMode of ["full", "static"] as const) {
        const { handle, container } = createAirStage(materials, doc, locale);
        try {
          handle.setMode(EditorMode.DISPLAY);
          handle.setMotionViewer({ mode: viewerMode });
          for (const key of Object.keys(expected) as AirStationFrameKey[]) {
            const values = airStationFrames[key].values;
            handle.setBindingValues(values, toNodeBindingValues(values));
            expect(readAirStageState(handle)).toEqual(expected[key]);
            if (key === "loaded") {
              expect(handle.inspectMotion?.("tank")?.activeEffects).toEqual(
                viewerMode === "full" ? ["rangeFill"] : [],
              );
            }
            if (key === "dryerFault") {
              expect(handle.inspectMotion?.("tank")?.activeEffects).toEqual([]);
            }
          }
        } finally {
          handle.destroy();
          container.remove();
        }
      }
    }

    // Edge cases: load unknown, dryer running with fault, pressure clamped above max.
    const { handle, container } = createAirStage(materials, doc, "zh-CN");
    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "static" });
      handle.setBindingValues(
        {},
        {
          compressor: { run: true, load: null },
          dryer: { run: true, fault: true },
          tank: { pressure: 1.2 },
        },
      );
      expect(readAirStageState(handle)).toEqual({
        compressor: "运行 · 负载未知",
        dryer: "运行 · ⚠ 故障",
        tankFeedback: "压力 · 1.2 MPa · 越界已限位",
        tankBarWidth: 160,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: 1.20 MPa",
      });
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("replays the embedded simulation scenario deterministically and isolates concurrent instances", () => {
    const doc = createAirStationDocument();
    const materials = createBuiltinMaterials();
    const scenario = doc.canvas.motion!.scenarios![0]!;
    const a = createAirStage(materials, doc, "zh-CN");
    const b = createAirStage(materials, doc, "zh-CN");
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
      const forward = new Map<number, AirStageSnapshot>();
      for (const at of [0, 1000, 2000, 3000, 4000]) {
        playerA.seek(at);
        forward.set(at, readAirStageState(a.handle));
      }
      expect(forward.get(0)).toEqual({
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.35 MPa",
        tankBarWidth: 56,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: 0.35 MPa",
      });
      expect(forward.get(1000)).toEqual({
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 128,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: 0.80 MPa",
      });
      expect(forward.get(4000)).toEqual({
        compressor: "停机 · 卸载",
        dryer: "停机 · ⚠ 故障",
        tankFeedback: "压力 · 信号未知",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: -- MPa",
      });

      // Seeking instance B to 1000 ms must not affect instance A parked at 4000 ms.
      playerB.seek(1000);
      expect(readAirStageState(a.handle)).toEqual(forward.get(4000));
      expect(readAirStageState(b.handle)).toEqual(forward.get(1000));
      expect(b.handle.inspectMotion?.("tank")?.source).toBe("simulation");

      for (const at of [4000, 1000, 0, 3000, 2000]) {
        playerA.seek(at);
        expect(readAirStageState(a.handle)).toEqual(forward.get(at));
      }

      playerA.close();
      expect(a.handle.stage.findOne(".range-bar")).toBeUndefined();
      expect(readAirStageState(b.handle)).toEqual(forward.get(1000));
    } finally {
      playerA.close();
      playerB.close();
      a.handle.destroy();
      b.handle.destroy();
      a.container.remove();
      b.container.remove();
    }
  });

  it("edits a mapping, supports undo/redo, exports JSON, and replays identically after reopen", () => {
    const initialDocument = createAirStationDocument();
    const materials = createBuiltinMaterials();
    const editor = createHeadlessEditor({ initialDocument });
    const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
    const compressorRule = initialDocument.nodes.find((n) => n.id === "compressor")!.motion!
      .mechanical!;

    expect(editor.execute(createSetRangeFillCommand("tank", { ...tankRule, max: 2 })).status).toBe(
      "changed",
    );
    const editedTank = editor.exportDocument();
    editor.undo();
    expect(editor.exportDocument()).toEqual(initialDocument);
    editor.redo();
    expect(editor.exportDocument()).toEqual(editedTank);

    expect(
      editor.execute(
        createSetMechanicalCommand("compressor", { ...compressorRule, enabled: false }),
      ).status,
    ).toBe("changed");
    editor.undo();
    expect(editor.exportDocument()).toEqual(editedTank);

    const parsed = parseEditorDocumentJson(JSON.stringify(editedTank));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(editedTank);

    const { handle, container } = createAirStage(materials, parsed.value, "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      player.load(parsed.value, parsed.value.canvas.motion!.scenarios![0]!);
      player.seek(1000);
      expect(readAirStageState(handle)).toEqual({
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 64,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: 0.80 MPa",
      });
      player.seek(4000);
      expect(readAirStageState(handle)).toEqual({
        compressor: "停机 · 卸载",
        dryer: "停机 · ⚠ 故障",
        tankFeedback: "压力 · 信号未知",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: -- MPa",
      });
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }
  });

  it("mounts shared demo controls for air station in zh and en and restores DOM on teardown", async () => {
    expect(getDemoCase("station")?.id).toBe("station");
    expect(getDemoCase("unknown")).toBeUndefined();
    expect(getDemoCase("toString")).toBeUndefined();
    const airCase = getDemoCase("air");
    expect(airCase).toBeDefined();
    expect(airCase!.defaultFrame).toBe("loaded");

    for (const [query, expectedLocale, expectedLoadedText] of [
      ["?demo=air", "zh-CN", "运行 · 加载 · 0.80 MPa"],
      ["?demo=air&lang=en", "en-US", "Running · Loaded · 0.80 MPa"],
    ] as const) {
      history.replaceState(null, "", "/" + query);
      const root = document.createElement("div");
      document.body.append(root);
      const updates: DemoShellProps[] = [];
      const doc = airCase!.createDocument();
      const dispose = mountDemoControls(root, airCase!, doc, (props) => updates.push(props));

      const last = () => updates[updates.length - 1]!;
      expect(last().locale).toBe(expectedLocale);
      expect(last().mode).toBe("display");
      expect(last().motionViewer.mode).toBe("full");
      expect(document.querySelector("output")?.textContent).toBe(expectedLoadedText);

      const deviceList = await last().dataRequestExecutor(
        requestFor("http://127.0.0.1:4310/api/devices"),
      );
      expect(JSON.parse(deviceList.body)).toEqual([
        { deviceId: "compressor", deviceName: "空压机" },
        { deviceId: "dryer", deviceName: "冷干机" },
        { deviceId: "tank", deviceName: "储气罐" },
      ]);
      const realtime = await last().dataRequestExecutor(
        requestFor("http://127.0.0.1:4310/api/devices/realtime"),
      );
      expect(realtime.body).toBe("[]");

      const [scenarioSelect, modeSelect] = document.querySelectorAll("select");
      const staticToggle = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      scenarioSelect!.value = "dryerFault";
      scenarioSelect!.dispatchEvent(new Event("change", { bubbles: true }));
      modeSelect!.value = "preview";
      modeSelect!.dispatchEvent(new Event("change", { bubbles: true }));
      staticToggle.checked = true;
      staticToggle.dispatchEvent(new Event("change", { bubbles: true }));

      expect(last().mode).toBe("preview");
      expect(last().motionViewer.mode).toBe("static");
      expect(last().bindingValues).toEqual(airStationFrames.dryerFault.values);
      expect(document.querySelector("output")?.textContent).toBe(
        formatAirStationSummary(airStationFrames.dryerFault.values, expectedLocale),
      );

      dispose();
      expect(document.body.firstElementChild).toBe(root);
      expect(document.querySelector(".station-page")).toBeNull();
      root.remove();
    }
  });

  it("edits tank range via Vue editor store and matches the canonical cross-shell JSON", () => {
    setActivePinia(createPinia());
    const initialDocument = createAirStationDocument();
    const store = createEditorStore("air-station-test")();
    store.resetDocument(initialDocument, "air", "replace");

    const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
    expect(store.setRangeFill("tank", { ...tankRule, max: 2 }).status).toBe("changed");
    const editedJson = JSON.stringify(store.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedAirStationJson());

    store.undo();
    expect(store.exportDocument()).toEqual(initialDocument);
    store.redo();
    expect(JSON.stringify(store.exportDocument())).toBe(editedJson);

    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const secondStore = createEditorStore("air-station-reopen")();
    secondStore.resetDocument(parsed.value, "air-reopen", "replace");
    expect(JSON.stringify(secondStore.exportDocument())).toBe(editedJson);
  });
});
