import {
  checkMotionPublish,
  createScenarioPlayer,
  createStage,
  DEFAULT_STAGE_UI_MESSAGES,
  EditorMode,
  parseEditorDocumentJson,
  ROTATION_FEEDBACK_LABELS,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import type Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  airStationFrames,
  createAirStationDocument,
  formatAirStationSummary,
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

describe("react playground air compressor station parity (#74)", () => {
  beforeEach(() => {
    stubCanvas();
  });

  afterEach(() => {
    history.replaceState(null, "", "/");
  });

  it("replays the shared scenario identically, edits mapping via controller, and exports byte-stable JSON", () => {
    const initialDocument = createAirStationDocument();
    const materials = createBuiltinMaterials();
    expect(checkMotionPublish(initialDocument, { materials }).canPublish).toBe(true);

    const controller = createEditorController({ initialDocument });
    const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
    expect(controller.actions.setRangeFill("tank", { ...tankRule, max: 2 }).status).toBe("changed");
    const editedJson = JSON.stringify(controller.exportDocument());

    controller.actions.undo();
    expect(controller.exportDocument()).toEqual(initialDocument);
    controller.actions.redo();
    expect(JSON.stringify(controller.exportDocument())).toBe(editedJson);

    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopened = createEditorController({ initialDocument: parsed.value });
    expect(JSON.stringify(reopened.exportDocument())).toBe(editedJson);

    const { handle, container } = createAirStage(reopened.exportDocument(), "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      const doc = reopened.exportDocument();
      player.load(doc, doc.canvas.motion!.scenarios![0]!);

      player.seek(0);
      expect(readStageState(handle)).toEqual({
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.35 MPa",
        tankBarWidth: 28,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: 0.35 MPa",
      });

      player.seek(1000);
      expect(readStageState(handle)).toEqual({
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 64,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: 0.80 MPa",
      });

      player.seek(2000);
      expect(readStageState(handle)).toEqual({
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.6 MPa",
        tankBarWidth: 48,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: 0.60 MPa",
      });

      player.seek(3000);
      expect(readStageState(handle)).toEqual({
        compressor: "停机 · 卸载",
        dryer: "停机 · 无故障",
        tankFeedback: "压力 · 0.2 MPa",
        tankBarWidth: 16,
        hasLiquidWave: false,
        tankReading: "模拟 · 储气罐压力: 0.20 MPa",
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

  it("mounts the shared air demo controls in React playground", () => {
    const airCase = getDemoCase("air");
    expect(airCase?.id).toBe("air");

    history.replaceState(null, "", "/?demo=air&lang=en");
    const root = document.createElement("div");
    document.body.append(root);
    const updates: DemoShellProps[] = [];
    const dispose = mountDemoControls(root, airCase!, airCase!.createDocument(), (props) =>
      updates.push(props),
    );

    expect(updates.at(-1)?.locale).toBe("en-US");
    expect(document.querySelector("output")?.textContent).toBe(
      formatAirStationSummary(airStationFrames.loaded.values, true),
    );
    dispose();
    expect(document.body.firstElementChild).toBe(root);
    root.remove();
  });
});
