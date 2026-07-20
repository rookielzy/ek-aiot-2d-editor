import { describe, expect, it, vi } from "vitest";
import type Konva from "konva";

vi.mock("konva", () => ({
  default: {
    autoDrawEnabled: true,
  },
}));

import { createPngExporter } from "../stage/exportPng";

function createVisibleFlag(initial: boolean): {
  visible: (next?: boolean) => boolean;
} {
  let current = initial;
  return {
    visible: (next?: boolean) => {
      if (typeof next === "boolean") current = next;
      return current;
    },
  };
}

function createWorldGroup(): {
  position: (next?: { x: number; y: number }) => { x: number; y: number };
  scale: (next?: { x: number; y: number }) => { x: number; y: number };
  scaleX: () => number;
  scaleY: () => number;
} {
  let position = { x: 10, y: 20 };
  let scale = { x: 2, y: 2 };
  return {
    position: (next?: { x: number; y: number }) => {
      if (next) position = { ...next };
      return { ...position };
    },
    scale: (next?: { x: number; y: number }) => {
      if (next) scale = { ...next };
      return { ...scale };
    },
    scaleX: () => scale.x,
    scaleY: () => scale.y,
  };
}

function createExporterHarness(params: {
  worldSize: { width: number; height: number };
  toCanvas?: () => HTMLCanvasElement;
  textEditOverlay?: import("../stage/textEditOverlay").TextEditOverlayHandle;
}): ReturnType<typeof createPngExporter> {
  let stageSize = { width: 800, height: 600 };
  const worldGroup = createWorldGroup();

  const stage = {
    toCanvas:
      params.toCanvas ??
      (() => {
        const canvas = document.createElement("canvas");
        canvas.toBlob = (cb) => cb(new Blob(["ok"], { type: "image/png" }));
        return canvas;
      }),
    batchDraw: vi.fn(),
  };

  return createPngExporter({
    stage: stage as unknown as Konva.Stage,
    background: { size: vi.fn() } as unknown as Konva.Rect,
    worldGroup: worldGroup as unknown as Konva.Group,
    worldBoundsRect: createVisibleFlag(true) as unknown as Konva.Rect,
    selectionRect: createVisibleFlag(true) as unknown as Konva.Rect,
    verticalGuideLine: createVisibleFlag(true) as unknown as Konva.Line,
    horizontalGuideLine: createVisibleFlag(true) as unknown as Konva.Line,
    transformer: {
      nodes: vi.fn(),
      visible: vi.fn(),
    } as unknown as Konva.Transformer,
    nodeIdToRender: new Map(),
    getStageSize: () => stageSize,
    setStageSize: (size) => {
      stageSize = size;
    },
    getWorldSize: () => params.worldSize,
    getSelectedNodeIds: () => [],
    applySelection: vi.fn(),
    applyTransformerForSelection: vi.fn(),
    getUiMessages: () => ({
      textSingleFallback: "单行文本",
      textMultiFallback: "多行文本",
      materialWarning: { title: "物料缺失", typePrefix: "type" },
      exportPng: {
        blobFailed: "无法生成图片（可能跨域资源导致画布被污染）",
        invalidCanvasSize: "画布尺寸非法",
        canvasTooLarge: "画布过大或倍率过高",
        corsRequired: "图片包含跨域资源，需配置 CORS",
        unknownDetail: "发生未知导出错误",
      },
    }),
    textEditOverlay:
      params.textEditOverlay ??
      ({
        isActive: () => false,
        finish: () => ({ pendingPatch: null }),
      } as unknown as import("../stage/textEditOverlay").TextEditOverlayHandle),
  });
}

describe("createPngExporter error messages", () => {
  it("画布尺寸非法时返回 invalidCanvasSize", async () => {
    const exporter = createExporterHarness({
      worldSize: { width: 0, height: 1080 },
    });
    await expect(exporter.exportPng({ pixelRatio: 2 })).rejects.toThrow("画布尺寸非法");
  });

  it("画布尺寸非法时也先同步终结 active text", async () => {
    const finish = vi.fn(() => ({ pendingPatch: { id: "text-1", text: "Committed" } }));
    const exporter = createExporterHarness({
      worldSize: { width: 0, height: 1080 },
      textEditOverlay: {
        isActive: () => true,
        finish,
      } as unknown as import("../stage/textEditOverlay").TextEditOverlayHandle,
    });

    const exported = exporter.exportPng({ pixelRatio: 2 });
    expect(finish).toHaveBeenCalledWith({ commit: true });
    await expect(exported).rejects.toThrow("画布尺寸非法");
  });

  it("导出尺寸过大时返回 canvasTooLarge", async () => {
    const exporter = createExporterHarness({
      worldSize: { width: 8000, height: 8000 },
    });
    await expect(exporter.exportPng({ pixelRatio: 3 })).rejects.toThrow("画布过大或倍率过高");
  });

  it("SecurityError 映射为 corsRequired", async () => {
    const exporter = createExporterHarness({
      worldSize: { width: 1200, height: 900 },
      toCanvas: () => {
        throw new DOMException("Canvas has been tainted by cross-origin data", "SecurityError");
      },
    });
    await expect(exporter.exportPng({ pixelRatio: 1 })).rejects.toThrow(
      "图片包含跨域资源，需配置 CORS",
    );
  });

  it("toBlob 返回 null 时保留 blobFailed 消息", async () => {
    const exporter = createExporterHarness({
      worldSize: { width: 1200, height: 900 },
      toCanvas: () => {
        const canvas = document.createElement("canvas");
        canvas.toBlob = (callback) => callback(null);
        return canvas;
      },
    });

    await expect(exporter.exportPng({ pixelRatio: 1 })).rejects.toThrow(
      "无法生成图片（可能跨域资源导致画布被污染）",
    );
  });

  it("普通导出错误保留原始消息", async () => {
    const exporter = createExporterHarness({
      worldSize: { width: 1200, height: 900 },
      toCanvas: () => {
        throw new Error("renderer unavailable");
      },
    });

    await expect(exporter.exportPng({ pixelRatio: 1 })).rejects.toThrow("renderer unavailable");
  });

  it("成功导出返回 PNG Blob", async () => {
    const exporter = createExporterHarness({
      worldSize: { width: 1200, height: 900 },
    });

    await expect(exporter.exportPng({ pixelRatio: 1 })).resolves.toMatchObject({
      type: "image/png",
    });
  });
});
