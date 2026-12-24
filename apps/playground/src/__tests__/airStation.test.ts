import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import {
  checkMotionPublish,
  collectRequiredBindingSources,
  createHeadlessEditor,
  createScenarioPlayer,
  createSetMechanicalCommand,
  createSetRangeFillCommand,
  createStage,
  DEFAULT_STAGE_UI_MESSAGES,
  EditorMode,
  parseEditorDocumentJson,
  ROTATION_FEEDBACK_LABELS,
  validateEditorDocument,
  type DataRequestDescriptor,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import type Konva from "konva";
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
import { getDemoCase } from "../../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../../shared/demoControls";

function stubCanvas() {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const context: Partial<CanvasRenderingContext2D> = {
      canvas: this,
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      getImageData: () => ({ data: pixels, width: 10, height: 10, colorSpace: "srgb" }),
      measureText: () => ({ width: 40 }) as TextMetrics,
    };
    return new Proxy(context, {
      get: (target, property) => Reflect.get(target, property) ?? vi.fn(),
    }) as CanvasRenderingContext2D;
  });
}

function createAirStage(
  doc = createAirStationDocument(),
  locale: "zh-CN" | "en-US" = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  const materials = createBuiltinMaterials();
  const byType = new Map(materials.map((item) => [item.type, item]));
  const container = document.createElement("div");
  document.body.append(container);
  const handle = createStage(container, {
    resolveMaterialByType: (type) => byType.get(type) ?? null,
    uiMessages: {
      ...DEFAULT_STAGE_UI_MESSAGES,
      rotationFeedback:
        locale === "en-US" ? ROTATION_FEEDBACK_LABELS.en : ROTATION_FEEDBACK_LABELS.zh,
    },
  });
  handle.setCanvasConfig(doc.canvas);
  handle.setNodes(doc.nodes);
  return { handle, container };
}

function readStageState(handle: StageHandle) {
  const mechanical = handle.stage
    .find<Konva.Text>(".mechanical-feedback")
    .map((shape) => shape.text());
  const rangeFeedback = handle.stage.findOne<Konva.Text>(".range-feedback")?.text();
  const rangeBar = handle.stage.findOne<Konva.Rect>(".range-bar");
  const liquidWave = handle.stage.findOne(".liquid-wave");
  const tankReading = handle.stage
    .findOne<Konva.Group>("#tank")
    ?.find<Konva.Text>("Text")
    .find((shape) => shape.name() !== "range-feedback")
    ?.text();
  return {
    compressor: mechanical[0],
    dryer: mechanical[1],
    tankFeedback: rangeFeedback,
    tankBarWidth: rangeBar?.width(),
    hasLiquidWave: Boolean(liquidWave),
    tankReading,
  };
}

function toNodeBindingValues(values: Record<string, string | number | boolean | null>) {
  const grouped: Record<string, Record<string, string | number | boolean | null>> = {};
  for (const [key, value] of Object.entries(values)) {
    const [deviceId, propertyId] = key.split(":");
    if (!deviceId || !propertyId) continue;
    grouped[deviceId] ??= {};
    grouped[deviceId]![propertyId] = value;
  }
  return grouped;
}

describe("air compressor station demo (#74)", () => {
  beforeEach(() => {
    stubCanvas();
  });

  afterEach(() => {
    history.replaceState(null, "", "/");
  });

  it("produces a valid v6 document with clean publish checks and deterministic scenario inputs", () => {
    const doc = createAirStationDocument();
    const validation = validateEditorDocument(doc);
    expect(validation.ok).toBe(true);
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

    const serialized = JSON.stringify(doc);
    const parsed = parseEditorDocumentJson(serialized);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(doc);

    // Ensure embedded scenario contains no live snapshots or credentials.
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
    const expectedZh: Record<AirStationFrameKey, ReturnType<typeof readStageState>> = {
      runningUnloaded: {
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.35 MPa",
        tankBarWidth: 56,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.35 MPa",
      },
      loaded: {
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 128,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.80 MPa",
      },
      unloaded: {
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.6 MPa",
        tankBarWidth: 96,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.60 MPa",
      },
      stopped: {
        compressor: "停机 · 卸载",
        dryer: "停机 · 无故障",
        tankFeedback: "压力 · 0.2 MPa",
        tankBarWidth: 32,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.20 MPa",
      },
      dryerFault: {
        compressor: "停机 · 卸载",
        dryer: "停机 · ⚠ 故障",
        tankFeedback: "压力 · 信号未知",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "储气罐压力: -- MPa",
      },
    };

    const expectedEn: Record<AirStationFrameKey, ReturnType<typeof readStageState>> = {
      runningUnloaded: {
        compressor: "Running · Unloaded",
        dryer: "Running · No fault",
        tankFeedback: "Pressure · 0.35 MPa",
        tankBarWidth: 56,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.35 MPa",
      },
      loaded: {
        compressor: "Running · Loaded",
        dryer: "Running · No fault",
        tankFeedback: "Pressure · 0.8 MPa",
        tankBarWidth: 128,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.80 MPa",
      },
      unloaded: {
        compressor: "Running · Unloaded",
        dryer: "Running · No fault",
        tankFeedback: "Pressure · 0.6 MPa",
        tankBarWidth: 96,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.60 MPa",
      },
      stopped: {
        compressor: "Stopped · Unloaded",
        dryer: "Stopped · No fault",
        tankFeedback: "Pressure · 0.2 MPa",
        tankBarWidth: 32,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 0.20 MPa",
      },
      dryerFault: {
        compressor: "Stopped · Unloaded",
        dryer: "Stopped · ⚠ Fault",
        tankFeedback: "Pressure · Unknown signal",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "储气罐压力: -- MPa",
      },
    };

    for (const [locale, expected] of [
      ["zh-CN", expectedZh],
      ["en-US", expectedEn],
    ] as const) {
      for (const viewerMode of ["full", "static"] as const) {
        const { handle, container } = createAirStage(doc, locale);
        try {
          handle.setMode(EditorMode.DISPLAY);
          handle.setMotionViewer({ mode: viewerMode });
          for (const key of Object.keys(expected) as AirStationFrameKey[]) {
            const values = airStationFrames[key].values;
            handle.setBindingValues(values, toNodeBindingValues(values));
            expect(readStageState(handle)).toEqual(expected[key]);
          }
        } finally {
          handle.destroy();
          container.remove();
        }
      }
    }

    // Edge cases: load unknown, dryer running with fault, pressure clamped above max.
    const { handle, container } = createAirStage(doc, "zh-CN");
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
      expect(readStageState(handle)).toEqual({
        compressor: "运行 · 负载未知",
        dryer: "运行 · ⚠ 故障",
        tankFeedback: "压力 · 1.2 MPa · 越界已限位",
        tankBarWidth: 160,
        hasLiquidWave: false,
        tankReading: "储气罐压力: 1.20 MPa",
      });
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("replays the embedded simulation scenario deterministically forward and out of order", () => {
    const doc = createAirStationDocument();
    const scenario = doc.canvas.motion!.scenarios![0]!;
    const { handle, container } = createAirStage(doc, "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      player.load(doc, scenario);
      const forward = new Map<number, ReturnType<typeof readStageState>>();
      for (const at of [0, 1000, 2000, 3000, 4000]) {
        player.seek(at);
        forward.set(at, readStageState(handle));
      }
      expect(forward.get(0)).toEqual({
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.35 MPa",
        tankBarWidth: 56,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: 0.35 MPa",
      });
      expect(forward.get(1000)).toEqual({
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 128,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: 0.80 MPa",
      });
      expect(forward.get(4000)).toEqual({
        compressor: "停机 · 卸载",
        dryer: "停机 · ⚠ 故障",
        tankFeedback: "压力 · 信号未知",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: -- MPa",
      });

      for (const at of [4000, 1000, 0, 3000, 2000]) {
        player.seek(at);
        expect(readStageState(handle)).toEqual(forward.get(at));
      }

      player.close();
      expect(handle.stage.findOne(".range-bar")).toBeUndefined();
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }
  });

  it("edits a mapping, supports undo/redo, exports JSON, and replays identically after reopen", () => {
    const initialDocument = createAirStationDocument();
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

    const { handle, container } = createAirStage(parsed.value, "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      player.load(parsed.value, parsed.value.canvas.motion!.scenarios![0]!);
      player.seek(1000);
      expect(readStageState(handle)).toEqual({
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 64,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: 0.80 MPa",
      });
      player.seek(4000);
      expect(readStageState(handle)).toEqual({
        compressor: "停机 · 卸载",
        dryer: "停机 · ⚠ 故障",
        tankFeedback: "压力 · 信号未知",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: -- MPa",
      });
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }
  });

  it("mounts shared demo controls for air station in zh and en and restores DOM on teardown", async () => {
    expect(getDemoCase("station")?.id).toBe("station");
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
        formatAirStationSummary(airStationFrames.dryerFault.values, expectedLocale === "en-US"),
      );

      dispose();
      expect(document.body.firstElementChild).toBe(root);
      expect(document.querySelector(".station-page")).toBeNull();
      root.remove();
    }
  });

  it("edits tank range via Vue editor store, supports undo/redo, and exports deterministic JSON", () => {
    setActivePinia(createPinia());
    const initialDocument = createAirStationDocument();
    const store = createEditorStore("air-station-test")();
    store.resetDocument(initialDocument, "air", "replace");

    const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
    expect(store.setRangeFill("tank", { ...tankRule, max: 2 }).status).toBe("changed");
    const editedJson = JSON.stringify(store.exportDocument());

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
